import {
  ApkInstaller,
  isAndroidNativeAudioShareAvailable,
  isAndroidNativeFileSaveAvailable,
} from './apkInstaller';

const pad2 = (n: number): string => String(n).padStart(2, '0');

export interface SavedFileResult {
  savedNative: boolean;
  fileName: string;
  relativePath: string;
  uri?: string;
  mimeType: string;
}

export function formatAudioFileName(timestamp: number = Date.now()): string {
  const date = new Date(Number.isFinite(timestamp) ? timestamp : Date.now());
  const year = date.getFullYear();
  const month = pad2(date.getMonth() + 1);
  const day = pad2(date.getDate());
  const hours = pad2(date.getHours());
  const minutes = pad2(date.getMinutes());
  return `GNV_${year}${month}${day}_${hours}${minutes}.wav`;
}

export function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error('Không thể đọc dữ liệu âm thanh.'));
    reader.readAsDataURL(blob);
  });
}

export async function downloadWavBlob(blob: Blob, fileName: string): Promise<SavedFileResult> {
  const mimeType = 'audio/wav';

  if (isAndroidNativeFileSaveAvailable()) {
    const base64Data = await blobToBase64(blob);
    const saved = await ApkInstaller.saveFileToDownloads({
      base64Data,
      fileName,
      mimeType,
    });
    return {
      savedNative: true,
      fileName: saved.fileName || fileName,
      relativePath: saved.relativePath || `Download/GNV/${fileName}`,
      uri: saved.uri,
      mimeType: saved.mimeType || mimeType,
    };
  }

  const downloadHref = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = downloadHref;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);

  window.setTimeout(() => URL.revokeObjectURL(downloadHref), 1500);

  return {
    savedNative: false,
    fileName,
    relativePath: fileName,
    mimeType,
  };
}

export async function openSavedNativeFile(info: {
  uri?: string;
  mimeType?: string;
  fileName?: string;
}): Promise<void> {
  if (!isAndroidNativeFileSaveAvailable()) return;
  await ApkInstaller.openSavedFile({
    uri: info.uri,
    mimeType: info.mimeType,
    fileName: info.fileName,
  });
}

export type ShareAudioOutcome = 'native' | 'web-share' | 'download' | 'cancelled';

export async function shareWavBlob(blob: Blob, fileName: string): Promise<ShareAudioOutcome> {
  if (isAndroidNativeAudioShareAvailable()) {
    const base64Data = await blobToBase64(blob);
    await ApkInstaller.shareAudioFile({ base64Data, fileName });
    return 'native';
  }

  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      const wavFile = new File([blob], fileName, { type: 'audio/wav' });
      const canShareFiles =
        typeof navigator.canShare === 'function'
          ? navigator.canShare({ files: [wavFile] })
          : true;

      if (canShareFiles) {
        await navigator.share({
          files: [wavFile],
          title: fileName,
        });
        return 'web-share';
      }
    } catch (err: unknown) {
      if ((err as { name?: string } | undefined)?.name === 'AbortError') {
        return 'cancelled';
      }
      // Fall through to browser download fallback
    }
  }

  await downloadWavBlob(blob, fileName);
  return 'download';
}
