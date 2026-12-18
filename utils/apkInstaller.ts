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

export interface ApkInstallerPlugin {
  downloadAndInstall(options: { url: string }): Promise<ApkDownloadInstallResult>;
  shareAudioFile(options: { base64Data: string; fileName: string }): Promise<ShareAudioResult>;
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
