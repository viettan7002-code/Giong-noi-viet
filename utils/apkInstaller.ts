import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';

export interface ApkDownloadProgressEvent {
  progress: number;
  downloadedBytes?: number;
  totalBytes?: number;
  indeterminate?: boolean;
}

export interface ApkDownloadInstallResult {
  status: 'installing' | 'permission-required';
  message?: string;
}

export interface ShareAudioResult {
  status: 'shared';
  fileName?: string;
}

export interface SaveToDownloadsResult {
  status: 'saved';
  fileName: string;
  relativePath: string;
  uri: string;
  mimeType: string;
}

export interface OpenSavedFileResult {
  status: 'opened-file' | 'opened-downloads';
}

export interface ApkInstallerPlugin {
  downloadAndInstall(options: { url: string }): Promise<ApkDownloadInstallResult>;
  saveFileToDownloads(options: {
    base64Data?: string;
    textContent?: string;
    fileName: string;
    mimeType: string;
  }): Promise<SaveToDownloadsResult>;
  openSavedFile(options: {
    uri?: string;
    mimeType?: string;
    fileName?: string;
  }): Promise<OpenSavedFileResult>;
  shareAudioFile(options: { base64Data: string; fileName: string }): Promise<ShareAudioResult>;
  shareFile(options: {
    base64Data?: string;
    textContent?: string;
    fileName: string;
    mimeType: string;
  }): Promise<ShareAudioResult>;
  addListener(
    eventName: 'downloadProgress',
    listenerFunc: (event: ApkDownloadProgressEvent) => void
  ): Promise<PluginListenerHandle>;
}

export const ApkInstaller = registerPlugin<ApkInstallerPlugin>('ApkInstaller');

export function isAndroidNativeUpdaterAvailable(): boolean {
  try {
    return (
      Capacitor.isNativePlatform() &&
      Capacitor.getPlatform() === 'android' &&
      Capacitor.isPluginAvailable('ApkInstaller')
    );
  } catch {
    return false;
  }
}

export function isAndroidNativeAudioShareAvailable(): boolean {
  return isAndroidNativeUpdaterAvailable();
}

export function isAndroidNativeFileSaveAvailable(): boolean {
  return isAndroidNativeUpdaterAvailable();
}
