package com.giongnoiviet.app;

import android.Manifest;
import android.app.DownloadManager;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.database.Cursor;
import android.media.MediaScannerConnection;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;
import android.provider.Settings;
import android.util.Base64;
import androidx.activity.result.ActivityResult;
import androidx.appcompat.app.AppCompatActivity;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.io.BufferedInputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;

@CapacitorPlugin(
    name = "ApkInstaller",
    permissions = {
        @Permission(
            alias = "storage",
            strings = { Manifest.permission.WRITE_EXTERNAL_STORAGE }
        )
    }
)
public class ApkInstallerPlugin extends Plugin {

    private static final String EVENT_DOWNLOAD_PROGRESS = "downloadProgress";
    private static final String APK_FILE_NAME = "update.apk";
    private static final String APK_PART_FILE_NAME = "update.apk.part";
    private static final String PUBLIC_SUBDIR = "GNV";
    private static final int MAX_REDIRECTS = 8;
    private static final int CONNECT_TIMEOUT_MS = 20000;
    private static final int READ_TIMEOUT_MS = 30000;

    private final ExecutorService executor = Executors.newSingleThreadExecutor();
    private final AtomicBoolean isDownloading = new AtomicBoolean(false);
    private volatile File pendingApkFile = null;
    private volatile String lastDownloadedUrl = null;

    @PluginMethod
    public void downloadAndInstall(PluginCall call) {
        String rawUrl = call.getString("url");
        if (rawUrl == null || rawUrl.trim().isEmpty()) {
            call.reject("Thiếu đường dẫn tải tệp APK.");
            return;
        }

        final String urlString = rawUrl.trim();
        if (!urlString.startsWith("https://")) {
            call.reject("Đường dẫn tải APK không hợp lệ (yêu cầu HTTPS).");
            return;
        }

        if (!isDownloading.compareAndSet(false, true)) {
            call.reject("Đang tải bản cập nhật, vui lòng đợi.");
            return;
        }

        File existingApk = pendingApkFile;
        if (
            urlString.equals(lastDownloadedUrl) &&
            existingApk != null &&
            existingApk.exists() &&
            existingApk.length() > 100_000L
        ) {
            emitProgress(100, existingApk.length(), existingApk.length(), false);
            isDownloading.set(false);
            proceedToInstall(existingApk, call);
            return;
        }

        executor.execute(() -> {
            HttpURLConnection connection = null;
            Context context = getContext();
            File partFile = new File(context.getCacheDir(), APK_PART_FILE_NAME);
            File targetFile = new File(context.getCacheDir(), APK_FILE_NAME);

            try {
                if (partFile.exists() && !partFile.delete()) {
                    throw new IOException("Không thể dọn tệp tạm trước khi tải.");
                }

                connection = openConnectionWithRedirects(urlString, MAX_REDIRECTS);
                int statusCode = connection.getResponseCode();
                if (statusCode < 200 || statusCode >= 300) {
                    throw new IOException("Máy chủ trả về mã lỗi HTTP " + statusCode);
                }

                long totalBytes = parseContentLength(connection.getHeaderField("Content-Length"));
                emitProgress(0, 0L, totalBytes, totalBytes <= 0L);

                long downloadedBytes = 0L;
                int lastPercent = 0;
                long lastEmitMs = System.currentTimeMillis();

                try (
                    InputStream input = new BufferedInputStream(connection.getInputStream());
                    FileOutputStream output = new FileOutputStream(partFile)
                ) {
                    byte[] buffer = new byte[16384];
                    int bytesRead;
                    while ((bytesRead = input.read(buffer)) != -1) {
                        output.write(buffer, 0, bytesRead);
                        downloadedBytes += bytesRead;

                        long now = System.currentTimeMillis();
                        if (totalBytes > 0L) {
                            int percent = (int) Math.min(99L, (downloadedBytes * 100L) / totalBytes);
                            if (percent > lastPercent || (now - lastEmitMs) >= 150L) {
                                lastPercent = percent;
                                lastEmitMs = now;
                                emitProgress(percent, downloadedBytes, totalBytes, false);
                            }
                        } else if ((now - lastEmitMs) >= 200L) {
                            lastEmitMs = now;
                            emitProgress(-1, downloadedBytes, -1L, true);
                        }
                    }
                    output.flush();
                }

                if (downloadedBytes <= 0L || !partFile.exists()) {
                    throw new IOException("Tệp APK tải về bị trống.");
                }

                if (targetFile.exists() && !targetFile.delete()) {
                    throw new IOException("Không thể thay thế tệp APK cũ trong bộ nhớ đệm.");
                }
                if (!partFile.renameTo(targetFile)) {
                    throw new IOException("Không thể lưu tệp APK đã tải.");
                }

                pendingApkFile = targetFile;
                lastDownloadedUrl = urlString;
                emitProgress(100, downloadedBytes, totalBytes > 0L ? totalBytes : downloadedBytes, false);
                proceedToInstall(targetFile, call);
            } catch (Exception e) {
                if (partFile.exists()) {
                    //noinspection ResultOfMethodCallIgnored
                    partFile.delete();
                }
                call.reject("Tải bản cập nhật thất bại: " + e.getMessage(), e);
            } finally {
                if (connection != null) {
                    connection.disconnect();
                }
                isDownloading.set(false);
            }
        });
    }

    private void proceedToInstall(File apkFile, PluginCall call) {
        AppCompatActivity activity = getActivity();
        if (activity == null) {
            call.reject("Không thể truy cập màn hình ứng dụng để cài đặt.");
            return;
        }

        activity.runOnUiThread(() -> {
            Context context = getContext();
            if (
                Build.VERSION.SDK_INT >= Build.VERSION_CODES.O &&
                !context.getPackageManager().canRequestPackageInstalls()
            ) {
                pendingApkFile = apkFile;
                Intent settingsIntent = new Intent(
                    Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                    Uri.parse("package:" + context.getPackageName())
                );
                startActivityForResult(call, settingsIntent, "handleInstallPermissionResult");
                return;
            }

            launchApkInstaller(apkFile, call);
        });
    }

    @ActivityCallback
    private void handleInstallPermissionResult(PluginCall call, ActivityResult result) {
        if (call == null) {
            return;
        }

        Context context = getContext();
        boolean granted =
            Build.VERSION.SDK_INT < Build.VERSION_CODES.O ||
            context.getPackageManager().canRequestPackageInstalls();

        if (!granted) {
            JSObject ret = new JSObject();
            ret.put("status", "permission-required");
            ret.put(
                "message",
                "Vui lòng bật quyền 'Cho phép từ nguồn này' cho Giọng Nói Việt để tiến hành cài đặt."
            );
            call.resolve(ret);
            return;
        }

        File apkFile = pendingApkFile;
        if (apkFile == null || !apkFile.exists()) {
            apkFile = new File(context.getCacheDir(), APK_FILE_NAME);
        }

        if (!apkFile.exists()) {
            call.reject("Không tìm thấy tệp APK đã tải để cài đặt.");
            return;
        }

        launchApkInstaller(apkFile, call);
    }

    private void launchApkInstaller(File apkFile, PluginCall call) {
        try {
            Context context = getContext();
            String authority = context.getPackageName() + ".fileprovider";
            Uri apkUri = FileProvider.getUriForFile(context, authority, apkFile);

            Intent installIntent = new Intent(Intent.ACTION_VIEW);
            installIntent.setDataAndType(apkUri, "application/vnd.android.package-archive");
            installIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);

            context.startActivity(installIntent);

            JSObject ret = new JSObject();
            ret.put("status", "installing");
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("Không thể mở trình cài đặt APK: " + e.getMessage(), e);
        }
    }

    /**
     * Saves a .wav or .srt file directly into the public Download/GNV/ directory.
     * Uses MediaStore.Downloads on Android 10+ (API 29+) for Scoped Storage compatibility
     * without requiring runtime storage permissions, and legacy public Downloads with
     * WRITE_EXTERNAL_STORAGE + MediaScannerConnection on Android 9 and below.
     */
    @PluginMethod
    public void saveFileToDownloads(PluginCall call) {
        if (
            Build.VERSION.SDK_INT < Build.VERSION_CODES.Q &&
            Build.VERSION.SDK_INT >= Build.VERSION_CODES.M &&
            getPermissionState("storage") != PermissionState.GRANTED
        ) {
            requestPermissionForAlias("storage", call, "handleStoragePermissionResult");
            return;
        }

        performSaveToDownloads(call);
    }

    @PermissionCallback
    private void handleStoragePermissionResult(PluginCall call) {
        if (call == null) return;
        if (getPermissionState("storage") != PermissionState.GRANTED) {
            call.reject("Vui lòng cấp quyền lưu trữ để lưu file vào thư mục Download/GNV.");
            return;
        }
        performSaveToDownloads(call);
    }

    private void performSaveToDownloads(PluginCall call) {
        final String rawBase64 = call.getString("base64Data");
        final String rawTextContent = call.getString("textContent");
        final String rawFileName = call.getString("fileName");
        final String rawMimeType = call.getString("mimeType");

        if (
            (rawBase64 == null || rawBase64.trim().isEmpty()) &&
            (rawTextContent == null || rawTextContent.isEmpty())
        ) {
            call.reject("Thiếu dữ liệu tệp cần lưu.");
            return;
        }

        final String effectiveMime = (rawMimeType != null && !rawMimeType.trim().isEmpty())
            ? rawMimeType.trim()
            : (rawTextContent != null ? "application/x-subrip" : "audio/wav");
        final String defaultExt = effectiveMime.toLowerCase().contains("audio") ||
            effectiveMime.toLowerCase().contains("wav")
            ? ".wav"
            : ".srt";
        final String safeFileName = sanitizeFileName(rawFileName, defaultExt);

        executor.execute(() -> {
            try {
                byte[] fileBytes;
                if (rawBase64 != null && !rawBase64.trim().isEmpty()) {
                    fileBytes = decodeBase64Payload(rawBase64);
                } else {
                    fileBytes = rawTextContent.getBytes(StandardCharsets.UTF_8);
                }

                if (fileBytes == null || fileBytes.length == 0) {
                    throw new IOException("Nội dung tệp bị trống.");
                }

                Context context = getContext();
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    saveViaMediaStore(context, fileBytes, safeFileName, effectiveMime, call);
                } else {
                    saveViaLegacyDownloads(context, fileBytes, safeFileName, effectiveMime, call);
                }
            } catch (Exception e) {
                call.reject("Không thể lưu tệp vào Download/GNV: " + e.getMessage(), e);
            }
        });
    }

    private void saveViaMediaStore(
        Context context,
        byte[] fileBytes,
        String safeFileName,
        String mimeType,
        PluginCall call
    ) throws IOException {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) {
            throw new IOException("MediaStore.Downloads yêu cầu Android 10 trở lên.");
        }

        ContentResolver resolver = context.getContentResolver();
        String relativeFolder = Environment.DIRECTORY_DOWNLOADS + "/" + PUBLIC_SUBDIR;

        Uri itemUri = insertDownloadEntry(resolver, safeFileName, mimeType, relativeFolder);
        if (itemUri == null && !"application/octet-stream".equals(mimeType)) {
            // Some OEM Android builds reject non-standard MIME types such as application/x-subrip.
            itemUri = insertDownloadEntry(resolver, safeFileName, "application/octet-stream", relativeFolder);
        }

        if (itemUri == null) {
            throw new IOException("Hệ thống không thể tạo tệp mới trong Download/GNV.");
        }

        try {
            try (OutputStream out = resolver.openOutputStream(itemUri, "w")) {
                if (out == null) {
                    throw new IOException("Không thể mở luồng ghi tệp.");
                }
                out.write(fileBytes);
                out.flush();
            }

            ContentValues doneValues = new ContentValues();
            doneValues.put(MediaStore.Downloads.IS_PENDING, 0);
            resolver.update(itemUri, doneValues, null, null);

            String actualName = queryDisplayName(resolver, itemUri, safeFileName);
            JSObject ret = new JSObject();
            ret.put("status", "saved");
            ret.put("fileName", actualName);
            ret.put("relativePath", "Download/" + PUBLIC_SUBDIR + "/" + actualName);
            ret.put("uri", itemUri.toString());
            ret.put("mimeType", mimeType);
            call.resolve(ret);
        } catch (Exception writeErr) {
            try {
                resolver.delete(itemUri, null, null);
            } catch (Exception ignored) {
                // Ignore cleanup errors
            }
            if (writeErr instanceof IOException) {
                throw (IOException) writeErr;
            }
            throw new IOException(writeErr.getMessage(), writeErr);
        }
    }

    private Uri insertDownloadEntry(
        ContentResolver resolver,
        String displayName,
        String mimeType,
        String relativeFolder
    ) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) {
            return null;
        }
        ContentValues values = new ContentValues();
        values.put(MediaStore.Downloads.DISPLAY_NAME, displayName);
        values.put(MediaStore.Downloads.MIME_TYPE, mimeType);
        values.put(MediaStore.Downloads.RELATIVE_PATH, relativeFolder);
        values.put(MediaStore.Downloads.IS_PENDING, 1);
        return resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
    }

    private String queryDisplayName(ContentResolver resolver, Uri uri, String fallback) {
        try (Cursor cursor = resolver.query(uri, new String[] { MediaStore.Downloads.DISPLAY_NAME }, null, null, null)) {
            if (cursor != null && cursor.moveToFirst()) {
                String queried = cursor.getString(0);
                if (queried != null && !queried.trim().isEmpty()) {
                    return queried.trim();
                }
            }
        } catch (Exception ignored) {
            // Fall back to requested file name
        }
        return fallback;
    }

    @SuppressWarnings("deprecation")
    private void saveViaLegacyDownloads(
        Context context,
        byte[] fileBytes,
        String safeFileName,
        String mimeType,
        PluginCall call
    ) throws IOException {
        File downloadsDir = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS);
        File targetDir = new File(downloadsDir, PUBLIC_SUBDIR);
        if (!targetDir.exists() && !targetDir.mkdirs()) {
            throw new IOException("Không thể tạo thư mục Download/" + PUBLIC_SUBDIR + ".");
        }

        File targetFile = resolveUniqueFile(targetDir, safeFileName);
        try (FileOutputStream fos = new FileOutputStream(targetFile, false)) {
            fos.write(fileBytes);
            fos.flush();
        }

        MediaScannerConnection.scanFile(
            context,
            new String[] { targetFile.getAbsolutePath() },
            new String[] { mimeType },
            null
        );

        String actualName = targetFile.getName();
        String uriString;
        try {
            String authority = context.getPackageName() + ".fileprovider";
            uriString = FileProvider.getUriForFile(context, authority, targetFile).toString();
        } catch (Exception ignored) {
            uriString = Uri.fromFile(targetFile).toString();
        }

        JSObject ret = new JSObject();
        ret.put("status", "saved");
        ret.put("fileName", actualName);
        ret.put("relativePath", "Download/" + PUBLIC_SUBDIR + "/" + actualName);
        ret.put("uri", uriString);
        ret.put("mimeType", mimeType);
        call.resolve(ret);
    }

    private static File resolveUniqueFile(File dir, String fileName) {
        File candidate = new File(dir, fileName);
        if (!candidate.exists()) {
            return candidate;
        }
        int dotIdx = fileName.lastIndexOf('.');
        String base = dotIdx > 0 ? fileName.substring(0, dotIdx) : fileName;
        String ext = dotIdx > 0 ? fileName.substring(dotIdx) : "";
        for (int i = 1; i <= 999; i++) {
            File next = new File(dir, base + " (" + i + ")" + ext);
            if (!next.exists()) {
                return next;
            }
        }
        return new File(dir, base + "_" + System.currentTimeMillis() + ext);
    }

    @PluginMethod
    public void openSavedFile(PluginCall call) {
        final String rawUri = call.getString("uri");
        final String rawMimeType = call.getString("mimeType");
        final String effectiveMime = (rawMimeType != null && !rawMimeType.trim().isEmpty())
            ? rawMimeType.trim()
            : "*/*";

        AppCompatActivity activity = getActivity();
        if (activity == null) {
            call.reject("Không thể mở tệp trên màn hình hiện tại.");
            return;
        }

        activity.runOnUiThread(() -> {
            if (rawUri != null && !rawUri.trim().isEmpty()) {
                try {
                    Intent viewIntent = new Intent(Intent.ACTION_VIEW);
                    viewIntent.setDataAndType(Uri.parse(rawUri.trim()), effectiveMime);
                    viewIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
                    activity.startActivity(viewIntent);

                    JSObject ret = new JSObject();
                    ret.put("status", "opened-file");
                    call.resolve(ret);
                    return;
                } catch (ActivityNotFoundException ignored) {
                    // Fall through to opening the Downloads app (common for .srt files)
                } catch (Exception ignored) {
                    // Fall through to opening the Downloads app
                }
            }

            try {
                Intent downloadsIntent = new Intent(DownloadManager.ACTION_VIEW_DOWNLOADS);
                downloadsIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                activity.startActivity(downloadsIntent);

                JSObject ret = new JSObject();
                ret.put("status", "opened-downloads");
                call.resolve(ret);
            } catch (Exception e) {
                call.reject("Hãy mở ứng dụng Quản lý tập tin → Download → GNV để xem tệp.", e);
            }
        });
    }

    @PluginMethod
    public void shareAudioFile(PluginCall call) {
        shareFileInternal(call, "audio/wav", ".wav", "Chia sẻ file âm thanh");
    }

    @PluginMethod
    public void shareFile(PluginCall call) {
        String rawMime = call.getString("mimeType");
        String effectiveMime = (rawMime != null && !rawMime.trim().isEmpty()) ? rawMime.trim() : "audio/wav";
        boolean isAudio = effectiveMime.toLowerCase().contains("audio") || effectiveMime.toLowerCase().contains("wav");
        shareFileInternal(
            call,
            effectiveMime,
            isAudio ? ".wav" : ".srt",
            isAudio ? "Chia sẻ file âm thanh" : "Chia sẻ file phụ đề"
        );
    }

    private void shareFileInternal(PluginCall call, String mimeType, String defaultExt, String chooserTitle) {
        final String rawBase64 = call.getString("base64Data");
        final String rawTextContent = call.getString("textContent");
        if (
            (rawBase64 == null || rawBase64.trim().isEmpty()) &&
            (rawTextContent == null || rawTextContent.isEmpty())
        ) {
            call.reject("Thiếu dữ liệu tệp để chia sẻ.");
            return;
        }

        final String safeFileName = sanitizeFileName(call.getString("fileName"), defaultExt);

        executor.execute(() -> {
            try {
                byte[] fileBytes;
                if (rawBase64 != null && !rawBase64.trim().isEmpty()) {
                    fileBytes = decodeBase64Payload(rawBase64);
                } else {
                    fileBytes = rawTextContent.getBytes(StandardCharsets.UTF_8);
                }

                if (fileBytes == null || fileBytes.length == 0) {
                    throw new IOException("Dữ liệu tệp bị trống.");
                }

                Context context = getContext();
                File sharedDir = new File(context.getCacheDir(), "shared_audio");
                if (!sharedDir.exists() && !sharedDir.mkdirs()) {
                    throw new IOException("Không thể tạo thư mục tạm để chia sẻ.");
                }

                long now = System.currentTimeMillis();
                File[] existingFiles = sharedDir.listFiles();
                if (existingFiles != null) {
                    for (File existing : existingFiles) {
                        if (existing.isFile() && (now - existing.lastModified()) > 3_600_000L) {
                            //noinspection ResultOfMethodCallIgnored
                            existing.delete();
                        }
                    }
                }

                File outFile = new File(sharedDir, safeFileName);
                try (FileOutputStream fos = new FileOutputStream(outFile, false)) {
                    fos.write(fileBytes);
                    fos.flush();
                }

                AppCompatActivity activity = getActivity();
                if (activity == null) {
                    call.reject("Không thể mở hộp thoại chia sẻ trên màn hình hiện tại.");
                    return;
                }

                activity.runOnUiThread(() -> {
                    try {
                        String authority = context.getPackageName() + ".fileprovider";
                        Uri fileUri = FileProvider.getUriForFile(context, authority, outFile);

                        Intent shareIntent = new Intent(Intent.ACTION_SEND);
                        shareIntent.setType(mimeType);
                        shareIntent.putExtra(Intent.EXTRA_STREAM, fileUri);
                        shareIntent.putExtra(Intent.EXTRA_SUBJECT, safeFileName);
                        shareIntent.setClipData(ClipData.newRawUri(safeFileName, fileUri));
                        shareIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);

                        Intent chooserIntent = Intent.createChooser(shareIntent, chooserTitle);
                        chooserIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);

                        activity.startActivity(chooserIntent);

                        JSObject ret = new JSObject();
                        ret.put("status", "shared");
                        ret.put("fileName", safeFileName);
                        call.resolve(ret);
                    } catch (Exception uiErr) {
                        call.reject("Không thể mở bảng chia sẻ Android: " + uiErr.getMessage(), uiErr);
                    }
                });
            } catch (Exception e) {
                call.reject("Chia sẻ tệp thất bại: " + e.getMessage(), e);
            }
        });
    }

    private static byte[] decodeBase64Payload(String rawBase64) {
        String cleanBase64 = rawBase64.trim();
        if (cleanBase64.startsWith("data:")) {
            int commaIdx = cleanBase64.indexOf(',');
            if (commaIdx >= 0) {
                cleanBase64 = cleanBase64.substring(commaIdx + 1);
            }
        }
        return Base64.decode(cleanBase64, Base64.DEFAULT);
    }

    private static String sanitizeFileName(String rawName, String defaultExt) {
        String name = rawName == null ? "" : rawName.trim();
        name = name.replaceAll("[^a-zA-Z0-9._-]", "_");
        if (name.isEmpty()) {
            name = "GNV" + defaultExt;
        }
        if (!name.toLowerCase().endsWith(defaultExt.toLowerCase())) {
            name = name + defaultExt;
        }
        return name;
    }

    private HttpURLConnection openConnectionWithRedirects(String urlString, int remainingRedirects)
        throws IOException {
        URL currentUrl = new URL(urlString);
        for (int i = 0; i <= remainingRedirects; i++) {
            HttpURLConnection conn = (HttpURLConnection) currentUrl.openConnection();
            conn.setInstanceFollowRedirects(false);
            conn.setConnectTimeout(CONNECT_TIMEOUT_MS);
            conn.setReadTimeout(READ_TIMEOUT_MS);
            conn.setRequestProperty("User-Agent", "GiongNoiViet-Android-Updater");
            conn.setRequestProperty("Accept", "application/octet-stream, */*");

            int code = conn.getResponseCode();
            if (
                code == HttpURLConnection.HTTP_MOVED_PERM ||
                code == HttpURLConnection.HTTP_MOVED_TEMP ||
                code == HttpURLConnection.HTTP_SEE_OTHER ||
                code == 307 ||
                code == 308
            ) {
                String location = conn.getHeaderField("Location");
                conn.disconnect();
                if (location == null || location.trim().isEmpty()) {
                    throw new IOException("Chuyển hướng tải APK thiếu địa chỉ đích.");
                }
                URL nextUrl = new URL(currentUrl, location.trim());
                if (!"https".equalsIgnoreCase(nextUrl.getProtocol())) {
                    throw new IOException("Liên kết chuyển hướng không sử dụng HTTPS an toàn.");
                }
                currentUrl = nextUrl;
                continue;
            }

            return conn;
        }

        throw new IOException("Quá nhiều lần chuyển hướng khi tải APK.");
    }

    private static long parseContentLength(String headerValue) {
        if (headerValue == null || headerValue.trim().isEmpty()) {
            return -1L;
        }
        try {
            long parsed = Long.parseLong(headerValue.trim());
            return parsed > 0L ? parsed : -1L;
        } catch (NumberFormatException ignored) {
            return -1L;
        }
    }

    private void emitProgress(int progress, long downloadedBytes, long totalBytes, boolean indeterminate) {
        JSObject data = new JSObject();
        data.put("progress", progress);
        data.put("downloadedBytes", downloadedBytes);
        data.put("totalBytes", totalBytes);
        data.put("indeterminate", indeterminate);
        notifyListeners(EVENT_DOWNLOAD_PROGRESS, data);
    }

    @Override
    protected void handleOnDestroy() {
        super.handleOnDestroy();
        executor.shutdownNow();
    }
}
