package com.giongnoiviet.app;

import android.content.ClipData;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import android.util.Base64;
import androidx.activity.result.ActivityResult;
import androidx.appcompat.app.AppCompatActivity;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.BufferedInputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;

@CapacitorPlugin(name = "ApkInstaller")
public class ApkInstallerPlugin extends Plugin {

    private static final String EVENT_DOWNLOAD_PROGRESS = "downloadProgress";
    private static final String APK_FILE_NAME = "update.apk";
    private static final String APK_PART_FILE_NAME = "update.apk.part";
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

    @PluginMethod
    public void shareAudioFile(PluginCall call) {
        String rawBase64 = call.getString("base64Data");
        if (rawBase64 == null || rawBase64.trim().isEmpty()) {
            call.reject("Thiếu dữ liệu âm thanh để chia sẻ.");
            return;
        }

        String rawFileName = call.getString("fileName");
        final String safeFileName = sanitizeWavFileName(rawFileName);

        executor.execute(() -> {
            try {
                String cleanBase64 = rawBase64.trim();
                if (cleanBase64.startsWith("data:")) {
                    int commaIdx = cleanBase64.indexOf(',');
                    if (commaIdx >= 0) {
                        cleanBase64 = cleanBase64.substring(commaIdx + 1);
                    }
                }

                byte[] audioBytes = Base64.decode(cleanBase64, Base64.DEFAULT);
                if (audioBytes == null || audioBytes.length == 0) {
                    throw new IOException("Dữ liệu file âm thanh bị trống.");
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

                File audioFile = new File(sharedDir, safeFileName);
                try (FileOutputStream fos = new FileOutputStream(audioFile, false)) {
                    fos.write(audioBytes);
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
                        Uri audioUri = FileProvider.getUriForFile(context, authority, audioFile);

                        Intent shareIntent = new Intent(Intent.ACTION_SEND);
                        shareIntent.setType("audio/wav");
                        shareIntent.putExtra(Intent.EXTRA_STREAM, audioUri);
                        shareIntent.putExtra(Intent.EXTRA_SUBJECT, safeFileName);
                        shareIntent.setClipData(ClipData.newRawUri(safeFileName, audioUri));
                        shareIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);

                        Intent chooserIntent = Intent.createChooser(shareIntent, "Chia sẻ file âm thanh");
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
                call.reject("Chia sẻ file âm thanh thất bại: " + e.getMessage(), e);
            }
        });
    }

    private static String sanitizeWavFileName(String rawName) {
        String name = rawName == null ? "" : rawName.trim();
        name = name.replaceAll("[^a-zA-Z0-9._-]", "_");
        if (name.isEmpty()) {
            name = "GiongNoiViet.wav";
        }
        if (!name.toLowerCase().endsWith(".wav")) {
            name = name + ".wav";
        }
        return name;
    }

    @Override
    protected void handleOnDestroy() {
        super.handleOnDestroy();
        executor.shutdownNow();
    }
}
