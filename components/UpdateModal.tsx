import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { PluginListenerHandle } from '@capacitor/core';
import type { AppTheme } from '../utils/theme';
import { formatApkSize, type ReleaseUpdateInfo } from '../utils/appUpdater';
import { ApkInstaller, isAndroidNativeUpdaterAvailable } from '../utils/apkInstaller';

interface UpdateModalProps {
  open: boolean;
  update: ReleaseUpdateInfo | null;
  currentVersion: string;
  onClose: () => void;
  theme?: AppTheme;
}

type InstallStage = 'idle' | 'downloading' | 'installing' | 'permission-required' | 'error';

const formatPublishedDate = (isoString: string | null): string | null => {
  if (!isoString) return null;
  try {
    return new Intl.DateTimeFormat('vi-VN', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(isoString));
  } catch {
    return null;
  }
};

export const UpdateModal: React.FC<UpdateModalProps> = ({
  open,
  update,
  currentVersion,
  onClose,
  theme = 'dark',
}) => {
  const isNeu = theme === 'light-neu';
  const isNavyOrange = theme === 'navy-neumorphism-orange';
  const isCement = theme === 'cement-neumorphism';
  const isEarth = theme === 'earth-grey-high-relief';
  const isCosmicOrange = theme === 'cosmic-orange-neumorphism';
  const isGlass = theme === 'dark';

  const isNativeAndroidUpdater = isAndroidNativeUpdaterAvailable();

  const [installStage, setInstallStage] = useState<InstallStage>('idle');
  const [downloadPercent, setDownloadPercent] = useState<number>(0);
  const [downloadedBytes, setDownloadedBytes] = useState<number>(0);
  const [totalBytes, setTotalBytes] = useState<number>(-1);
  const [indeterminate, setIndeterminate] = useState<boolean>(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const listenerRef = useRef<PluginListenerHandle | null>(null);
  const isMountedRef = useRef(true);

  const cleanupListener = useCallback(async () => {
    const handle = listenerRef.current;
    listenerRef.current = null;
    if (handle) {
      try {
        await handle.remove();
      } catch {
        // Ignore cleanup failures
      }
    }
  }, []);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      void cleanupListener();
    };
  }, [cleanupListener]);

  useEffect(() => {
    if (!open) {
      setInstallStage('idle');
      setDownloadPercent(0);
      setDownloadedBytes(0);
      setTotalBytes(-1);
      setIndeterminate(false);
      setStatusMessage(null);
      void cleanupListener();
    }
  }, [open, cleanupListener]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && installStage !== 'downloading') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, installStage, onClose]);

  const handleNativeUpdateClick = useCallback(async () => {
    if (!update || installStage === 'downloading') return;

    await cleanupListener();
    setInstallStage('downloading');
    setDownloadPercent(0);
    setDownloadedBytes(0);
    setTotalBytes(update.apkSizeBytes ?? -1);
    setIndeterminate(false);
    setStatusMessage(null);

    try {
      const handle = await ApkInstaller.addListener('downloadProgress', (event) => {
        if (!isMountedRef.current) return;
        const pct = typeof event.progress === 'number' ? event.progress : 0;
        if (event.indeterminate || pct < 0) {
          setIndeterminate(true);
        } else {
          setIndeterminate(false);
          setDownloadPercent(Math.max(0, Math.min(100, Math.round(pct))));
        }
        if (typeof event.downloadedBytes === 'number' && event.downloadedBytes >= 0) {
          setDownloadedBytes(event.downloadedBytes);
        }
        if (typeof event.totalBytes === 'number' && event.totalBytes > 0) {
          setTotalBytes(event.totalBytes);
        }
      });
      listenerRef.current = handle;

      const result = await ApkInstaller.downloadAndInstall({ url: update.apkDownloadUrl });
      if (!isMountedRef.current) return;

      if (result?.status === 'permission-required') {
        setInstallStage('permission-required');
        setStatusMessage(
          result.message ||
            'Vui lòng bật quyền "Cho phép từ nguồn này" cho Giọng Nói Việt rồi nhấn "Cập nhật ngay" để hoàn tất cài đặt.'
        );
      } else {
        setDownloadPercent(100);
        setIndeterminate(false);
        setInstallStage('installing');
        setStatusMessage('Đã tải xong — đang mở trình cài đặt Android...');
      }
    } catch (err: unknown) {
      if (!isMountedRef.current) return;
      const msg =
        err instanceof Error && err.message.trim()
          ? err.message
          : 'Không thể tải hoặc mở tệp cài đặt APK. Vui lòng thử lại.';
      setInstallStage('error');
      setStatusMessage(msg);
    } finally {
      await cleanupListener();
    }
  }, [update, installStage, cleanupListener]);

  if (!open || !update) return null;

  const sizeLabel = formatApkSize(update.apkSizeBytes);
  const dateLabel = formatPublishedDate(update.publishedAt);
  const downloadedLabel = formatApkSize(downloadedBytes > 0 ? downloadedBytes : null);
  const totalLabel = formatApkSize(totalBytes > 0 ? totalBytes : update.apkSizeBytes);
  const isDownloading = installStage === 'downloading';

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 sm:p-6">
      {/* Backdrop */}
      <div
        className={
          isNeu
            ? 'fixed inset-0 bg-[#1E293B]/35 backdrop-blur-sm transition-opacity'
            : isNavyOrange
              ? 'fixed inset-0 bg-[#050814]/80 backdrop-blur-sm transition-opacity'
              : isCement
                ? 'fixed inset-0 bg-[#1E293B]/40 backdrop-blur-sm transition-opacity'
                : isEarth
                  ? 'fixed inset-0 bg-[#24211E]/75 backdrop-blur-sm transition-opacity'
                  : isCosmicOrange
                    ? 'fixed inset-0 bg-[#2E1105]/75 backdrop-blur-sm transition-opacity'
                    : 'fixed inset-0 bg-black/75 backdrop-blur-md transition-opacity'
        }
        onClick={isDownloading ? undefined : onClose}
        aria-hidden="true"
      />

      {/* Modal Window */}
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Đã có phiên bản mới"
        className={
          isNeu
            ? 'relative z-10 flex max-h-[88vh] w-full max-w-lg flex-col overflow-hidden rounded-[24px] border border-white/70 bg-[#E6ECF5] text-[#1E293B] shadow-[12px_12px_28px_#b8c2d4,-12px_-12px_28px_#ffffff]'
            : isNavyOrange
              ? 'relative z-10 flex max-h-[88vh] w-full max-w-lg flex-col overflow-hidden rounded-[24px] border border-[rgba(249,115,22,0.65)] bg-[#162447] text-[#F8FAFC] shadow-[7px_7px_14px_#091022,-5px_-5px_12px_#1f3363,0_0_14px_rgba(249,115,22,0.16)]'
              : isCement
                ? 'relative z-10 flex max-h-[88vh] w-full max-w-lg flex-col overflow-hidden rounded-[24px] border border-[rgba(234,88,12,0.65)] bg-[#B0B7C0] text-[#7C2D12] shadow-[10px_10px_22px_#8d939a,-8px_-8px_20px_#dce4ee]'
                : isEarth
                  ? 'relative z-10 flex max-h-[88vh] w-full max-w-lg flex-col overflow-hidden rounded-[24px] border border-[rgba(249,115,22,0.75)] bg-[#635E57] text-[#FFFBEB] font-semibold shadow-[10px_10px_20px_#383531,-6px_-6px_14px_#7e7870,0_0_12px_rgba(249,115,22,0.2)]'
                  : isCosmicOrange
                    ? 'relative z-10 flex max-h-[88vh] w-full max-w-lg flex-col overflow-hidden rounded-[26px] border border-[rgba(254,215,170,0.45)] bg-[#A6471E] text-[#FFFDF9] font-semibold shadow-[9px_9px_18px_#66250b,-6px_-6px_14px_#cf6233]'
                    : 'relative z-10 flex max-h-[88vh] w-full max-w-lg flex-col overflow-hidden rounded-[28px] border border-t-white/40 border-l-white/25 border-r-white/15 border-b-white/10 bg-[#091229]/95 backdrop-blur-3xl backdrop-saturate-150 shadow-[inset_0_1.5px_1px_rgba(255,255,255,0.34),0_28px_70px_-15px_rgba(0,0,0,0.85)]'
        }
      >
        {isGlass && (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-10 top-0 h-px bg-gradient-to-r from-transparent via-white/70 to-transparent"
          />
        )}

        {/* Header */}
        <div
          className={
            'flex items-center justify-between gap-4 border-b px-5 py-4 sm:px-6 ' +
            (isNeu
              ? 'border-[#cbd5e1]/80'
              : isNavyOrange
                ? 'border-[rgba(249,115,22,0.3)]'
                : isCement
                  ? 'border-[rgba(234,88,12,0.35)]'
                  : isEarth
                    ? 'border-[rgba(249,115,22,0.4)]'
                    : isCosmicOrange
                      ? 'border-[rgba(254,215,170,0.28)]'
                      : 'border-white/12')
          }
        >
          <div className="flex items-center gap-3 min-w-0">
            <div
              className={
                isNeu
                  ? 'flex h-10 w-10 shrink-0 items-center justify-center rounded-[14px] border border-white/70 bg-[#E6ECF5] text-[#2456D3] shadow-[4px_4px_8px_#c8d0e0,-4px_-4px_8px_#ffffff]'
                  : isNavyOrange
                    ? 'flex h-10 w-10 shrink-0 items-center justify-center rounded-[14px] border border-[rgba(249,115,22,0.65)] bg-[#162447] text-[#FB923C] shadow-[5px_5px_10px_#091022,-4px_-4px_9px_#1f3363,0_0_12px_rgba(249,115,22,0.15)]'
                    : isCement
                      ? 'flex h-10 w-10 shrink-0 items-center justify-center rounded-[14px] border border-[rgba(234,88,12,0.65)] bg-[#B0B7C0] text-[#EA580C] shadow-[4px_4px_8px_#8d939a,-4px_-4px_8px_#dce4ee]'
                      : isEarth
                        ? 'flex h-10 w-10 shrink-0 items-center justify-center rounded-[14px] border border-[rgba(249,115,22,0.75)] bg-[#635E57] text-[#FDBA74] shadow-[5px_5px_10px_#383531,-4px_-4px_8px_#7e7870,0_0_8px_rgba(249,115,22,0.18)]'
                        : isCosmicOrange
                          ? 'flex h-10 w-10 shrink-0 items-center justify-center rounded-[14px] border border-[rgba(254,215,170,0.45)] bg-[#A6471E] text-[#FDE68A] shadow-[4px_4px_9px_#66250b,-3px_-3px_7px_#cf6233]'
                          : 'flex h-10 w-10 shrink-0 items-center justify-center rounded-[14px] border border-t-white/40 border-white/20 bg-gradient-to-b from-sky-400/25 to-indigo-500/20 text-sky-200 shadow-[inset_0_1px_0_rgba(255,255,255,0.3)]'
              }
            >
              <svg className="h-5 w-5" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
                <path
                  fillRule="evenodd"
                  d="M10 17a.75.75 0 01-.75-.75V5.612L5.29 9.77a.75.75 0 01-1.08-1.04l5.25-5.5a.75.75 0 011.08 0l5.25 5.5a.75.75 0 11-1.08 1.04l-3.96-4.158V16.25A.75.75 0 0110 17z"
                  clipRule="evenodd"
                />
              </svg>
            </div>
            <div className="min-w-0">
              <h2
                className={
                  'text-base sm:text-lg font-bold tracking-tight truncate ' +
                  (isNeu
                    ? 'text-[#1E293B]'
                    : isNavyOrange
                      ? 'text-[#F8FAFC]'
                      : isCement
                        ? 'text-[#EA580C]'
                        : isEarth
                          ? 'font-extrabold text-[#FFFBEB]'
                          : isCosmicOrange
                            ? 'font-extrabold text-[#FFFDF9]'
                            : 'text-white')
                }
              >
                Đã có phiên bản mới!
              </h2>
              <p
                className={
                  'text-xs font-medium truncate ' +
                  (isNeu
                    ? 'text-[#64748B]'
                    : isNavyOrange
                      ? 'text-[#CBD5E1]'
                      : isCement
                        ? 'text-[#7C2D12]'
                        : isEarth
                          ? 'font-semibold text-[#FDBA74]'
                          : isCosmicOrange
                            ? 'font-semibold text-[#FDE68A]'
                            : 'text-sky-200/80')
                }
              >
                {update.releaseName}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={isDownloading}
            aria-label="Đóng thông báo cập nhật"
            className={
              (isNeu
                ? 'rounded-full border border-white/70 bg-[#E6ECF5] p-2 text-[#1E293B] shadow-[4px_4px_8px_#c8d0e0,-4px_-4px_8px_#ffffff] hover:shadow-[2px_2px_4px_#c8d0e0,-2px_-2px_4px_#ffffff] transition-all shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2456D3]/50'
                : isNavyOrange
                  ? 'rounded-full border border-[rgba(249,115,22,0.65)] bg-[#162447] p-2 text-[#F8FAFC] shadow-[4px_4px_8px_#091022,-3px_-3px_7px_#1f3363,0_0_10px_rgba(249,115,22,0.14)] hover:text-[#FB923C] transition-all shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F97316]/60'
                  : isCement
                    ? 'rounded-full border border-[rgba(234,88,12,0.65)] bg-[#B0B7C0] p-2 text-[#EA580C] shadow-[4px_4px_8px_#8d939a,-4px_-4px_8px_#dce4ee] hover:bg-[#EA580C]/10 active:shadow-[inset_2px_2px_4px_#8d939a,inset_-2px_-2px_4px_#dce4ee] transition-all shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EA580C]/55'
                    : isEarth
                      ? 'rounded-full border border-[rgba(249,115,22,0.75)] bg-[#635E57] p-2 text-[#FFFBEB] shadow-[5px_5px_10px_#383531,-4px_-4px_8px_#7e7870,0_0_8px_rgba(249,115,22,0.18)] hover:text-[#FDBA74] transition-all shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F97316]/60'
                      : isCosmicOrange
                        ? 'rounded-full border border-[rgba(254,215,170,0.45)] bg-[#A6471E] p-2 text-[#FFFDF9] shadow-[4px_4px_9px_#66250b,-3px_-3px_7px_#cf6233] hover:text-[#FDE68A] transition-all shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FDBA74]/60'
                        : 'rounded-full border border-white/25 bg-white/10 hover:bg-white/20 p-2 text-slate-200 hover:text-white transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300/70') +
              ' disabled:opacity-40 disabled:pointer-events-none'
            }
          >
            <svg className="h-5 w-5" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
              <path d="M6.28 5.22a.75.75 0 00-1.06 1.06L8.94 10l-3.72 3.72a.75.75 0 101.06 1.06L10 11.06l3.72 3.72a.75.75 0 101.06-1.06L11.06 10l3.72-3.72a.75.75 0 00-1.06-1.06L10 8.94 6.28 5.22z" />
            </svg>
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-5 py-4 sm:px-6 space-y-4">
          {/* Version Summary Strip */}
          <div
            className={
              isNeu
                ? 'rounded-[18px] border border-white/60 bg-[#E6ECF5] p-3.5 shadow-[inset_4px_4px_8px_#c8d0e0,inset_-4px_-4px_8px_#ffffff] flex flex-wrap items-center justify-between gap-2'
                : isNavyOrange
                  ? 'rounded-[18px] border border-[rgba(249,115,22,0.65)] bg-[#111C35] p-3.5 shadow-[inset_4px_4px_8px_#091022,inset_-3px_-3px_7px_#1f3363] flex flex-wrap items-center justify-between gap-2'
                  : isCement
                    ? 'rounded-[18px] border border-[rgba(234,88,12,0.65)] bg-[#B0B7C0] p-3.5 shadow-[inset_4px_4px_8px_#8d939a,inset_-4px_-4px_8px_#dce4ee] flex flex-wrap items-center justify-between gap-2'
                    : isEarth
                      ? 'rounded-[18px] border border-[rgba(249,115,22,0.75)] bg-[#4E4A44] p-3.5 shadow-[inset_5px_5px_10px_#383531,inset_-4px_-4px_9px_#7e7870,0_0_10px_rgba(249,115,22,0.18)] flex flex-wrap items-center justify-between gap-2'
                      : isCosmicOrange
                        ? 'rounded-[18px] border border-[rgba(254,215,170,0.45)] bg-[#873512] p-3.5 shadow-[inset_5px_5px_10px_#66250b,inset_-4px_-4px_9px_#cf6233] flex flex-wrap items-center justify-between gap-2'
                        : 'rounded-[18px] border border-white/15 bg-white/[0.06] p-3.5 flex flex-wrap items-center justify-between gap-2'
            }
          >
            <div className="flex items-center gap-2 text-xs font-mono">
              <span
                className={
                  'rounded-[8px] px-2 py-1 font-semibold ' +
                  (isNeu
                    ? 'bg-[#dce4f0] text-[#64748B]'
                    : isNavyOrange
                      ? 'bg-[#162447] border border-[rgba(249,115,22,0.4)] text-[#CBD5E1]'
                      : isCement
                        ? 'bg-[#B0B7C0] border border-[rgba(234,88,12,0.55)] text-[#7C2D12]'
                        : isEarth
                          ? 'bg-[#635E57] border border-[rgba(249,115,22,0.6)] text-[#FDBA74] font-bold'
                          : isCosmicOrange
                            ? 'bg-[#A6471E] border border-[rgba(254,215,170,0.45)] text-[#FDE68A] font-bold'
                            : 'bg-white/10 text-slate-300')
                }
              >
                v{currentVersion}
              </span>
              <span
                aria-hidden="true"
                className={
                  isNeu
                    ? 'text-[#64748B]'
                    : isNavyOrange
                      ? 'text-[#FB923C] font-bold'
                      : isCement
                        ? 'text-[#EA580C] font-bold'
                        : isEarth
                          ? 'text-[#FDBA74] font-bold'
                          : isCosmicOrange
                            ? 'text-[#FDE68A] font-bold'
                            : 'text-slate-400'
                }
              >
                →
              </span>
              <span
                className={
                  'rounded-[8px] px-2.5 py-1 font-bold ' +
                  (isNeu
                    ? 'bg-[#2456D3] text-white'
                    : isNavyOrange
                      ? 'bg-[linear-gradient(135deg,#F97316,#EA580C)] text-white border border-[#FDBA74]/60'
                      : isCement
                        ? 'bg-[linear-gradient(135deg,#F97316,#EA580C)] text-white border border-[#FDBA74]/75'
                        : isEarth
                          ? 'bg-[linear-gradient(135deg,#F97316,#EA580C)] text-white border border-[#FDBA74]/80'
                          : isCosmicOrange
                            ? 'bg-[#18181B] text-[#FDBA74] border border-[rgba(254,215,170,0.5)]'
                            : 'bg-emerald-500/25 border border-emerald-400/40 text-emerald-200')
                }
              >
                v{update.latestVersion}
              </span>
            </div>

            <div
              className={
                'text-[11px] font-medium flex items-center gap-2 ' +
                (isNeu
                  ? 'text-[#64748B]'
                  : isNavyOrange
                    ? 'text-[#CBD5E1]'
                    : isCement
                      ? 'text-[#7C2D12]'
                      : isEarth
                        ? 'font-semibold text-[#FDBA74]'
                        : isCosmicOrange
                          ? 'font-semibold text-[#FDE68A]'
                          : 'text-slate-300/80')
              }
            >
              {sizeLabel && <span className="font-mono">{sizeLabel}</span>}
              {sizeLabel && dateLabel && <span aria-hidden="true">·</span>}
              {dateLabel && <span>{dateLabel}</span>}
            </div>
          </div>

          {/* Release Notes */}
          <div className="space-y-2">
            <h3
              className={
                'text-xs font-bold uppercase tracking-wider ' +
                (isNeu
                  ? 'text-[#2456D3]'
                  : isNavyOrange
                    ? 'text-[#FB923C]'
                    : isCement
                      ? 'text-[#EA580C]'
                      : isEarth
                        ? 'text-[#FDBA74] font-extrabold'
                        : isCosmicOrange
                          ? 'text-[#FDE68A] font-extrabold'
                          : 'text-sky-200/85')
              }
            >
              Nội dung cập nhật
            </h3>
            <div
              className={
                isNeu
                  ? 'max-h-56 overflow-y-auto rounded-[16px] border border-white/50 bg-[#E6ECF5] p-3.5 text-xs sm:text-sm leading-relaxed text-[#1E293B] whitespace-pre-wrap break-words shadow-[inset_3px_3px_6px_#c8d0e0,inset_-3px_-3px_6px_#ffffff]'
                  : isNavyOrange
                    ? 'max-h-56 overflow-y-auto rounded-[16px] border border-[rgba(249,115,22,0.65)] bg-[#111C35] p-3.5 text-xs sm:text-sm leading-relaxed text-[#F8FAFC] whitespace-pre-wrap break-words shadow-[inset_4px_4px_8px_#091022,inset_-3px_-3px_7px_#1f3363]'
                    : isCement
                      ? 'max-h-56 overflow-y-auto rounded-[16px] border border-[rgba(234,88,12,0.65)] bg-[#B0B7C0] p-3.5 text-xs sm:text-sm leading-relaxed text-[#7C2D12] whitespace-pre-wrap break-words shadow-[inset_4px_4px_8px_#8d939a,inset_-4px_-4px_8px_#dce4ee]'
                      : isEarth
                        ? 'max-h-56 overflow-y-auto rounded-[16px] border border-[rgba(249,115,22,0.75)] bg-[#4E4A44] p-3.5 text-xs sm:text-sm leading-relaxed font-semibold text-[#FFFBEB] whitespace-pre-wrap break-words shadow-[inset_5px_5px_10px_#383531,inset_-4px_-4px_9px_#7e7870,0_0_10px_rgba(249,115,22,0.18)]'
                        : isCosmicOrange
                          ? 'max-h-56 overflow-y-auto rounded-[16px] border border-[rgba(254,215,170,0.45)] bg-[#873512] p-3.5 text-xs sm:text-sm leading-relaxed font-semibold text-[#FFFDF9] whitespace-pre-wrap break-words shadow-[inset_5px_5px_10px_#66250b,inset_-4px_-4px_9px_#cf6233]'
                          : 'max-h-56 overflow-y-auto rounded-[16px] border border-white/12 bg-slate-950/55 p-3.5 text-xs sm:text-sm leading-relaxed text-slate-100/95 whitespace-pre-wrap break-words'
              }
            >
              {update.body}
            </div>
          </div>

          {/* Native In-App Download Progress & Status */}
          {isNativeAndroidUpdater && installStage !== 'idle' && (
            <div
              role="status"
              aria-live="polite"
              className={
                isNeu
                  ? 'rounded-[18px] border border-white/60 bg-[#E6ECF5] p-3.5 shadow-[inset_4px_4px_8px_#c8d0e0,inset_-4px_-4px_8px_#ffffff] space-y-2.5'
                  : isNavyOrange
                    ? 'rounded-[18px] border border-[rgba(249,115,22,0.65)] bg-[#111C35] p-3.5 shadow-[inset_4px_4px_8px_#091022,inset_-3px_-3px_7px_#1f3363] space-y-2.5'
                    : isCement
                      ? 'rounded-[18px] border border-[rgba(234,88,12,0.65)] bg-[#B0B7C0] p-3.5 shadow-[inset_4px_4px_8px_#8d939a,inset_-4px_-4px_8px_#dce4ee] space-y-2.5'
                      : isEarth
                        ? 'rounded-[18px] border border-[rgba(249,115,22,0.75)] bg-[#4E4A44] p-3.5 shadow-[inset_5px_5px_10px_#383531,inset_-4px_-4px_9px_#7e7870,0_0_10px_rgba(249,115,22,0.18)] space-y-2.5'
                        : isCosmicOrange
                          ? 'rounded-[18px] border border-[rgba(254,215,170,0.45)] bg-[#873512] p-3.5 shadow-[inset_5px_5px_10px_#66250b,inset_-4px_-4px_9px_#cf6233] space-y-2.5'
                          : 'rounded-[18px] border border-white/15 bg-white/[0.06] p-3.5 space-y-2.5'
              }
            >
              {(installStage === 'downloading' || installStage === 'installing') && (
                <>
                  <div className="flex items-center justify-between gap-2 text-xs font-semibold">
                    <span
                      className={
                        isNeu
                          ? 'text-[#1E293B]'
                          : isNavyOrange
                            ? 'text-[#F8FAFC]'
                            : isCement
                              ? 'text-[#EA580C]'
                              : isEarth
                                ? 'text-[#FFFBEB] font-bold'
                                : isCosmicOrange
                                  ? 'text-[#FFFDF9] font-bold'
                                  : 'text-white'
                      }
                    >
                      {installStage === 'installing'
                        ? 'Đã tải xong — đang mở trình cài đặt...'
                        : indeterminate
                          ? 'Đang tải bản cập nhật...'
                          : `Đang tải bản cập nhật... ${downloadPercent}%`}
                    </span>
                    <span
                      className={
                        'font-mono tabular-nums text-[11px] ' +
                        (isNeu
                          ? 'text-[#2456D3]'
                          : isNavyOrange
                            ? 'text-[#FB923C]'
                            : isCement
                              ? 'text-[#EA580C] font-bold'
                              : isEarth
                                ? 'text-[#FDBA74] font-bold'
                                : isCosmicOrange
                                  ? 'text-[#FDE68A] font-bold'
                                  : 'text-sky-300')
                      }
                    >
                      {downloadedLabel && totalLabel
                        ? `${downloadedLabel} / ${totalLabel}`
                        : downloadedLabel
                          ? downloadedLabel
                          : `${downloadPercent}%`}
                    </span>
                  </div>

                  <div
                    role="progressbar"
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={indeterminate ? undefined : downloadPercent}
                    className={
                      'h-2.5 w-full overflow-hidden rounded-full ' +
                      (isNeu
                        ? 'bg-[#cfd8e6] shadow-[inset_2px_2px_4px_#b8c2d4,inset_-2px_-2px_4px_#ffffff]'
                        : isNavyOrange
                          ? 'bg-[#091022] border border-[rgba(249,115,22,0.4)]'
                          : isCement
                            ? 'bg-[#B0B7C0] border border-[rgba(234,88,12,0.55)] shadow-[inset_2px_2px_4px_#8d939a,inset_-2px_-2px_4px_#dce4ee]'
                            : isEarth
                              ? 'bg-[#383531] border border-[rgba(249,115,22,0.55)]'
                              : isCosmicOrange
                                ? 'bg-[#66250b] border border-[rgba(254,215,170,0.45)]'
                                : 'bg-slate-900/75 border border-white/10')
                    }
                  >
                    <div
                      className={
                        'h-full rounded-full transition-all duration-200 ' +
                        (indeterminate ? 'w-2/3 animate-pulse ' : '') +
                        (isNeu
                          ? 'bg-[#2456D3]'
                          : isNavyOrange
                            ? 'bg-[linear-gradient(90deg,#F97316,#FB923C)]'
                            : isCement || isEarth
                              ? 'bg-[linear-gradient(90deg,#F97316,#EA580C)]'
                              : isCosmicOrange
                                ? 'bg-[linear-gradient(90deg,#FDBA74,#FFFDF9)]'
                                : 'bg-gradient-to-r from-sky-400 to-cyan-300')
                      }
                      style={indeterminate ? undefined : { width: `${downloadPercent}%` }}
                    />
                  </div>
                </>
              )}

              {statusMessage && installStage !== 'downloading' && (
                <div className="space-y-2">
                  <p
                    className={
                      'text-xs leading-relaxed font-medium ' +
                      (installStage === 'error'
                        ? isNeu
                          ? 'text-[#B91C1C]'
                          : isCement
                            ? 'text-[#7C2D12] font-semibold'
                            : isEarth
                              ? 'text-[#FDBA74] font-semibold'
                              : isCosmicOrange
                                ? 'text-[#FDE68A] font-semibold'
                                : 'text-red-300'
                        : installStage === 'permission-required'
                          ? isNeu
                            ? 'text-[#B45309]'
                            : isNavyOrange
                              ? 'text-[#FDBA74]'
                              : isCement
                                ? 'text-[#EA580C] font-semibold'
                                : isEarth
                                  ? 'text-[#FDBA74] font-semibold'
                                  : isCosmicOrange
                                    ? 'text-[#FDE68A] font-semibold'
                                    : 'text-amber-200'
                          : isNeu
                            ? 'text-[#2456D3]'
                            : isNavyOrange
                              ? 'text-[#FB923C]'
                              : isCement
                                ? 'text-[#EA580C] font-semibold'
                                : isEarth
                                  ? 'text-[#FFFBEB] font-semibold'
                                  : isCosmicOrange
                                    ? 'text-[#FFFDF9] font-semibold'
                                    : 'text-emerald-200')
                    }
                  >
                    {statusMessage}
                  </p>

                  {installStage === 'error' && (
                    <a
                      href={update.apkDownloadUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      download={update.apkFileName}
                      className={
                        isNeu
                          ? 'inline-flex items-center gap-1 text-xs font-semibold underline underline-offset-2 text-[#2456D3]'
                          : isNavyOrange
                            ? 'inline-flex items-center gap-1 text-xs font-semibold underline underline-offset-2 text-[#FB923C]'
                            : isCement
                              ? 'inline-flex items-center gap-1 rounded-full bg-[linear-gradient(135deg,#F97316,#EA580C)] hover:brightness-110 border border-[#FDBA74]/75 px-3 py-1.5 text-xs font-semibold text-white transition-all shadow-[4px_4px_10px_#8d939a,-3px_-3px_8px_#dce4ee]'
                              : isEarth
                                ? 'inline-flex items-center gap-1 text-xs font-bold underline underline-offset-2 text-[#FDBA74]'
                                : isCosmicOrange
                                  ? 'inline-flex items-center gap-1 text-xs font-bold underline underline-offset-2 text-[#FDE68A]'
                                  : 'inline-flex items-center gap-1 text-xs font-semibold underline underline-offset-2 text-sky-300'
                      }
                    >
                      Tải thủ công qua trình duyệt
                    </a>
                  )}
                </div>
              )}
            </div>
          )}

          <p
            className={
              'text-[11px] leading-relaxed ' +
              (isNeu
                ? 'text-[#64748B]'
                : isNavyOrange
                  ? 'text-[#CBD5E1]'
                  : isCement
                    ? 'text-[#7C2D12]'
                    : isEarth
                      ? 'font-semibold text-[#FDBA74]'
                      : isCosmicOrange
                        ? 'font-semibold text-[#FDE68A]'
                        : 'text-slate-300/80')
            }
          >
            {isNativeAndroidUpdater ? (
              <>
                Tệp{' '}
                <span className={'font-mono font-semibold ' + (isCement ? 'text-[#EA580C]' : isNavyOrange ? 'text-[#FB923C]' : isEarth ? 'text-[#FFFBEB] font-bold' : isCosmicOrange ? 'text-[#FFFDF9] font-bold' : '')}>
                  {update.apkFileName}
                </span>{' '}
                sẽ được tải trực tiếp trong ứng dụng và tự động mở hộp thoại cài đặt cập nhật Android.
              </>
            ) : (
              <>
                Tệp{' '}
                <span className={'font-mono font-semibold ' + (isCement ? 'text-[#EA580C]' : isNavyOrange ? 'text-[#FB923C]' : isEarth ? 'text-[#FFFBEB] font-bold' : isCosmicOrange ? 'text-[#FFFDF9] font-bold' : '')}>
                  {update.apkFileName}
                </span>{' '}
                sẽ được tải trực tiếp từ GitHub Releases để cài đặt đè lên phiên bản hiện tại trên điện thoại.
              </>
            )}
          </p>
        </div>

        {/* Footer Actions */}
        <div
          className={
            'flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-2.5 border-t px-5 py-4 sm:px-6 ' +
            (isNeu
              ? 'border-[#cbd5e1]/80'
              : isNavyOrange
                ? 'border-[rgba(249,115,22,0.3)]'
                : isCement
                  ? 'border-[rgba(234,88,12,0.35)]'
                  : isEarth
                    ? 'border-[rgba(249,115,22,0.4)]'
                    : isCosmicOrange
                      ? 'border-[rgba(254,215,170,0.28)]'
                      : 'border-white/12')
          }
        >
          <button
            type="button"
            onClick={onClose}
            disabled={isDownloading}
            className={
              (isNeu
                ? 'rounded-full border border-white/70 bg-[#E6ECF5] px-5 py-2.5 text-xs sm:text-sm font-semibold text-[#1E293B] shadow-[4px_4px_8px_#c8d0e0,-4px_-4px_8px_#ffffff] hover:shadow-[2px_2px_4px_#c8d0e0,-2px_-2px_4px_#ffffff] active:shadow-[inset_3px_3px_6px_#c8d0e0,inset_-3px_-3px_6px_#ffffff] transition-all'
                : isNavyOrange
                  ? 'rounded-full border border-[rgba(249,115,22,0.65)] bg-[#162447] px-5 py-2.5 text-xs sm:text-sm font-semibold text-[#F8FAFC] shadow-[5px_5px_10px_#091022,-4px_-4px_9px_#1f3363,0_0_10px_rgba(249,115,22,0.14)] hover:text-[#FB923C] transition-all'
                  : isCement
                    ? 'rounded-full border border-[rgba(234,88,12,0.65)] bg-[#B0B7C0] px-5 py-2.5 text-xs sm:text-sm font-semibold text-[#EA580C] shadow-[5px_5px_10px_#8d939a,-5px_-5px_10px_#dce4ee] hover:bg-[#EA580C]/10 active:shadow-[inset_3px_3px_6px_#8d939a,inset_-3px_-3px_6px_#dce4ee] transition-all'
                    : isEarth
                      ? 'rounded-full border border-[rgba(249,115,22,0.75)] bg-[#635E57] px-5 py-2.5 text-xs sm:text-sm font-bold text-[#FFFBEB] shadow-[7px_7px_14px_#383531,-5px_-5px_11px_#7e7870,0_0_10px_rgba(249,115,22,0.18)] hover:text-[#FDBA74] transition-all'
                      : isCosmicOrange
                        ? 'rounded-full border border-[rgba(254,215,170,0.45)] bg-[#A6471E] px-5 py-2.5 text-xs sm:text-sm font-bold text-[#FFFDF9] shadow-[6px_6px_12px_#66250b,-4px_-4px_10px_#cf6233] hover:text-[#FDE68A] transition-all'
                        : 'rounded-full border border-t-white/40 border-white/20 bg-white/[0.1] hover:bg-white/[0.18] px-5 py-2.5 text-xs sm:text-sm font-semibold text-white/95 transition-colors') +
              ' disabled:opacity-45 disabled:pointer-events-none'
            }
          >
            Để sau
          </button>

          {isNativeAndroidUpdater ? (
            <button
              type="button"
              onClick={() => void handleNativeUpdateClick()}
              disabled={isDownloading}
              className={
                (isNeu
                  ? 'inline-flex items-center justify-center gap-2 rounded-full border border-[#3b6ae0] bg-[#2456D3] hover:bg-[#1e49b8] px-5 py-2.5 text-xs sm:text-sm font-semibold text-white shadow-[5px_5px_12px_#b8c2d4,-4px_-4px_10px_#ffffff] transition-all whitespace-nowrap'
                  : isNavyOrange
                    ? 'inline-flex items-center justify-center gap-2 rounded-full border border-[#FDBA74]/70 bg-[linear-gradient(135deg,#F97316,#EA580C)] hover:brightness-110 px-5 py-2.5 text-xs sm:text-sm font-semibold text-white shadow-[5px_5px_12px_#091022,-3px_-3px_8px_#1f3363,0_0_14px_rgba(249,115,22,0.28)] transition-all whitespace-nowrap'
                    : isCement
                      ? 'inline-flex items-center justify-center gap-2 rounded-full border border-[#FDBA74]/75 bg-[linear-gradient(135deg,#F97316,#EA580C)] hover:brightness-110 px-5 py-2.5 text-xs sm:text-sm font-semibold text-white shadow-[5px_5px_12px_#8d939a,-4px_-4px_10px_#dce4ee] transition-all whitespace-nowrap'
                      : isEarth
                        ? 'inline-flex items-center justify-center gap-2 rounded-full border border-[#FDBA74]/80 bg-[linear-gradient(135deg,#F97316,#EA580C)] hover:brightness-110 px-5 py-2.5 text-xs sm:text-sm font-bold text-white shadow-[8px_8px_16px_#383531,-4px_-4px_10px_#7e7870,0_0_12px_rgba(249,115,22,0.3)] transition-all whitespace-nowrap'
                        : isCosmicOrange
                          ? 'inline-flex items-center justify-center gap-2 rounded-full border border-[rgba(254,215,170,0.5)] bg-[#18181B] hover:bg-[#27272A] px-5 py-2.5 text-xs sm:text-sm font-bold text-[#FDBA74] shadow-[6px_6px_14px_#66250b,-4px_-4px_10px_#cf6233] transition-all whitespace-nowrap'
                          : 'inline-flex items-center justify-center gap-2 rounded-full border border-t-white/60 border-white/25 bg-gradient-to-b from-sky-400/85 via-cyan-500/80 to-indigo-600/90 hover:from-sky-300/95 hover:to-indigo-500/95 px-5 py-2.5 text-xs sm:text-sm font-semibold text-white shadow-[inset_0_1.5px_1px_rgba(255,255,255,0.5),0_12px_30px_rgba(56,189,248,0.35)] transition-all whitespace-nowrap') +
                ' disabled:opacity-65 disabled:pointer-events-none'
              }
            >
              {isDownloading ? (
                <>
                  <svg
                    className="animate-spin h-4 w-4 shrink-0 text-white"
                    xmlns="http://www.w3.org/2000/svg"
                    fill="none"
                    viewBox="0 0 24 24"
                    aria-hidden="true"
                  >
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                    <path
                      className="opacity-75"
                      fill="currentColor"
                      d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
                    />
                  </svg>
                  <span>
                    {indeterminate
                      ? 'Đang tải bản cập nhật...'
                      : `Đang tải... ${downloadPercent}%`}
                  </span>
                </>
              ) : (
                <>
                  <svg className="h-4 w-4 shrink-0" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
                    <path d="M10.75 2.75a.75.75 0 00-1.5 0v8.614L6.295 8.235a.75.75 0 10-1.09 1.03l4.25 4.5a.75.75 0 001.09 0l4.25-4.5a.75.75 0 00-1.09-1.03l-2.955 3.129V2.75z" />
                    <path d="M3.5 12.75a.75.75 0 00-1.5 0v2.5A2.75 2.75 0 004.75 18h10.5A2.75 2.75 0 0018 15.25v-2.5a.75.75 0 00-1.5 0v2.5c0 .69-.56 1.25-1.25 1.25H4.75c-.69 0-1.25-.56-1.25-1.25v-2.5z" />
                  </svg>
                  <span>
                    {installStage === 'installing'
                      ? 'Mở lại trình cài đặt'
                      : installStage === 'permission-required'
                        ? 'Cài đặt ngay'
                        : 'Cập nhật ngay'}
                  </span>
                </>
              )}
            </button>
          ) : (
            <a
              href={update.apkDownloadUrl}
              target="_blank"
              rel="noopener noreferrer"
              download={update.apkFileName}
              onClick={onClose}
              className={
                isNeu
                  ? 'inline-flex items-center justify-center gap-2 rounded-full border border-[#3b6ae0] bg-[#2456D3] hover:bg-[#1e49b8] px-5 py-2.5 text-xs sm:text-sm font-semibold text-white shadow-[5px_5px_12px_#b8c2d4,-4px_-4px_10px_#ffffff] transition-all whitespace-nowrap'
                  : isNavyOrange
                    ? 'inline-flex items-center justify-center gap-2 rounded-full border border-[#FDBA74]/70 bg-[linear-gradient(135deg,#F97316,#EA580C)] hover:brightness-110 px-5 py-2.5 text-xs sm:text-sm font-semibold text-white shadow-[5px_5px_12px_#091022,-3px_-3px_8px_#1f3363,0_0_14px_rgba(249,115,22,0.28)] transition-all whitespace-nowrap'
                    : isCement
                      ? 'inline-flex items-center justify-center gap-2 rounded-full border border-[#FDBA74]/75 bg-[linear-gradient(135deg,#F97316,#EA580C)] hover:brightness-110 px-5 py-2.5 text-xs sm:text-sm font-semibold text-white shadow-[5px_5px_12px_#8d939a,-4px_-4px_10px_#dce4ee] transition-all whitespace-nowrap'
                      : isEarth
                        ? 'inline-flex items-center justify-center gap-2 rounded-full border border-[#FDBA74]/80 bg-[linear-gradient(135deg,#F97316,#EA580C)] hover:brightness-110 px-5 py-2.5 text-xs sm:text-sm font-bold text-white shadow-[8px_8px_16px_#383531,-4px_-4px_10px_#7e7870,0_0_12px_rgba(249,115,22,0.3)] transition-all whitespace-nowrap'
                        : isCosmicOrange
                          ? 'inline-flex items-center justify-center gap-2 rounded-full border border-[rgba(254,215,170,0.5)] bg-[#18181B] hover:bg-[#27272A] px-5 py-2.5 text-xs sm:text-sm font-bold text-[#FDBA74] shadow-[6px_6px_14px_#66250b,-4px_-4px_10px_#cf6233] transition-all whitespace-nowrap'
                          : 'inline-flex items-center justify-center gap-2 rounded-full border border-t-white/60 border-white/25 bg-gradient-to-b from-sky-400/85 via-cyan-500/80 to-indigo-600/90 hover:from-sky-300/95 hover:to-indigo-500/95 px-5 py-2.5 text-xs sm:text-sm font-semibold text-white shadow-[inset_0_1.5px_1px_rgba(255,255,255,0.5),0_12px_30px_rgba(56,189,248,0.35)] transition-all whitespace-nowrap'
              }
            >
              <svg className="h-4 w-4 shrink-0" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
                <path d="M10.75 2.75a.75.75 0 00-1.5 0v8.614L6.295 8.235a.75.75 0 10-1.09 1.03l4.25 4.5a.75.75 0 001.09 0l4.25-4.5a.75.75 0 00-1.09-1.03l-2.955 3.129V2.75z" />
                <path d="M3.5 12.75a.75.75 0 00-1.5 0v2.5A2.75 2.75 0 004.75 18h10.5A2.75 2.75 0 0018 15.25v-2.5a.75.75 0 00-1.5 0v2.5c0 .69-.56 1.25-1.25 1.25H4.75c-.69 0-1.25-.56-1.25-1.25v-2.5z" />
              </svg>
              <span>Tải bản cập nhật (.apk)</span>
            </a>
          )}
        </div>
      </div>
    </div>
  );
};
