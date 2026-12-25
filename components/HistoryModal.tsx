import React, { useState, useRef, useEffect, useCallback } from 'react';
import {
  createHistoryAudioBlob,
  MAX_HISTORY_RECORDS,
  type VoiceHistoryRecord,
} from '../utils/historyDb';
import type { AppTheme } from '../utils/theme';
import {
  downloadWavBlob,
  formatAudioFileName,
  openSavedNativeFile,
  shareWavBlob,
} from '../utils/audioShare';
import {
  downloadSrtFile,
  formatSrtFileName,
  generateSrtContent,
  getWavDurationSeconds,
  shareSrtContent,
} from '../utils/srtUtils';
import type { SaveToastData } from './SaveToast';

interface HistoryModalProps {
  open: boolean;
  onClose: () => void;
  items: VoiceHistoryRecord[];
  onReuseText: (text: string) => void;
  onDeleteItem: (id: string) => Promise<void> | void;
  onClearAll: () => Promise<void> | void;
  onNotify?: (toast: Omit<SaveToastData, 'id'>) => void;
  theme?: AppTheme;
}

const formatCreatedAt = (timestamp: number): string => {
  try {
    return new Intl.DateTimeFormat('vi-VN', {
      hour: '2-digit',
      minute: '2-digit',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    }).format(new Date(timestamp));
  } catch {
    return new Date(timestamp).toLocaleString();
  }
};

export const HistoryModal: React.FC<HistoryModalProps> = ({
  open,
  onClose,
  items,
  onReuseText,
  onDeleteItem,
  onClearAll,
  onNotify,
  theme = 'dark',
}) => {
  const isNeu = theme === 'light-neu';
  const isNavyOrange = theme === 'navy-neumorphism-orange';
  const isCement = theme === 'cement-neumorphism';
  const isEarth = theme === 'earth-grey-high-relief';
  const isCosmicOrange = theme === 'cosmic-orange-neumorphism';
  const isGlass = theme === 'dark';
  const [playingId, setPlayingId] = useState<string | null>(null);
  const [sharingId, setSharingId] = useState<string | null>(null);
  const [shareError, setShareError] = useState<string | null>(null);
  const [confirmClearAll, setConfirmClearAll] = useState(false);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const activeObjectUrlRef = useRef<string | null>(null);

  const stopPlayback = useCallback(() => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.removeAttribute('src');
      audioRef.current.load();
    }
    if (activeObjectUrlRef.current) {
      URL.revokeObjectURL(activeObjectUrlRef.current);
      activeObjectUrlRef.current = null;
    }
    setPlayingId(null);
  }, []);

  useEffect(() => {
    if (!open) {
      stopPlayback();
      setConfirmClearAll(false);
      setShareError(null);
    }
  }, [open, stopPlayback]);

  useEffect(() => {
    return () => {
      stopPlayback();
    };
  }, [stopPlayback]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  const handleTogglePlay = useCallback(
    (record: VoiceHistoryRecord) => {
      const audioEl = audioRef.current;
      if (!audioEl) return;

      if (playingId === record.id) {
        if (!audioEl.paused) {
          audioEl.pause();
          setPlayingId(null);
        } else {
          audioEl.play().catch(() => setPlayingId(null));
        }
        return;
      }

      stopPlayback();

      const blob = createHistoryAudioBlob(record);
      const url = URL.createObjectURL(blob);
      activeObjectUrlRef.current = url;
      audioEl.src = url;
      setPlayingId(record.id);
      audioEl.play().catch(() => {
        stopPlayback();
      });
    },
    [playingId, stopPlayback]
  );

  const handleDownloadItem = useCallback(
    async (record: VoiceHistoryRecord) => {
      setShareError(null);
      try {
        const blob = createHistoryAudioBlob(record);
        const fileName = formatAudioFileName(record.createdAt);
        const result = await downloadWavBlob(blob, fileName);
        if (onNotify) {
          onNotify({
            message: result.savedNative
              ? 'Đã lưu thành công vào thư mục Download/GNV/'
              : `Đã tải file ${result.fileName}`,
            subMessage: result.savedNative ? result.fileName : undefined,
            onOpen: result.savedNative
              ? () => {
                  openSavedNativeFile(result).catch((err: unknown) => {
                    setShareError(
                      err instanceof Error ? err.message : 'Không thể mở tệp vừa lưu.'
                    );
                  });
                }
              : undefined,
            onShare: () => {
              shareWavBlob(blob, result.fileName).catch((err: unknown) => {
                setShareError(
                  err instanceof Error ? err.message : 'Không thể chia sẻ file âm thanh lúc này.'
                );
              });
            },
          });
        }
      } catch (err: unknown) {
        const errMsg =
          err instanceof Error ? err.message : 'Không thể lưu file WAV vào máy lúc này.';
        setShareError(errMsg);
        onNotify?.({ message: errMsg, isError: true });
      }
    },
    [onNotify]
  );

  const handleDownloadSrtItem = useCallback(
    async (record: VoiceHistoryRecord) => {
      setShareError(null);
      try {
        let srt = (record.srtContent || '').trim();
        if (!srt) {
          const blob = createHistoryAudioBlob(record);
          const durationSec = await getWavDurationSeconds(blob);
          srt = generateSrtContent(record.text, durationSec);
        } else {
          srt = `${srt}\n`;
        }

        if (!srt.trim()) {
          throw new Error('Bản thu này không có nội dung văn bản để xuất phụ đề.');
        }

        const fileName = formatSrtFileName(record.createdAt);
        const result = await downloadSrtFile(srt, fileName);
        if (onNotify) {
          onNotify({
            message: result.savedNative
              ? 'Đã lưu thành công vào thư mục Download/GNV/'
              : `Đã tải phụ đề ${result.fileName}`,
            subMessage: result.savedNative ? result.fileName : undefined,
            onOpen: result.savedNative
              ? () => {
                  openSavedNativeFile(result).catch((err: unknown) => {
                    setShareError(
                      err instanceof Error ? err.message : 'Không thể mở tệp phụ đề vừa lưu.'
                    );
                  });
                }
              : undefined,
            onShare: () => {
              shareSrtContent(srt, result.fileName).catch((err: unknown) => {
                setShareError(
                  err instanceof Error ? err.message : 'Không thể chia sẻ file phụ đề lúc này.'
                );
              });
            },
          });
        }
      } catch (err: unknown) {
        const errMsg =
          err instanceof Error ? err.message : 'Không thể lưu file phụ đề SRT vào máy.';
        setShareError(errMsg);
        onNotify?.({ message: errMsg, isError: true });
      }
    },
    [onNotify]
  );

  const handleShareItem = useCallback(
    async (record: VoiceHistoryRecord) => {
      if (sharingId) return;
      setShareError(null);
      setSharingId(record.id);
      try {
        const blob = createHistoryAudioBlob(record);
        const fileName = formatAudioFileName(record.createdAt);
        await shareWavBlob(blob, fileName);
      } catch (err: unknown) {
        const errMsg =
          err instanceof Error ? err.message : 'Không thể chia sẻ file âm thanh lúc này.';
        setShareError(errMsg);
      } finally {
        setSharingId(null);
      }
    },
    [sharingId]
  );

  const handleDeleteRecord = useCallback(
    async (id: string) => {
      if (playingId === id) {
        stopPlayback();
      }
      await onDeleteItem(id);
    },
    [playingId, stopPlayback, onDeleteItem]
  );

  const handleConfirmClearAll = useCallback(async () => {
    stopPlayback();
    setConfirmClearAll(false);
    await onClearAll();
  }, [stopPlayback, onClearAll]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6">
      {/* Backdrop */}
      <div
        className={
          isNeu
            ? 'fixed inset-0 bg-[#1E293B]/30 backdrop-blur-sm transition-opacity'
            : isNavyOrange
              ? 'fixed inset-0 bg-[#050814]/80 backdrop-blur-sm transition-opacity'
              : isCement
                ? 'fixed inset-0 bg-[#1E293B]/40 backdrop-blur-sm transition-opacity'
                : isEarth
                  ? 'fixed inset-0 bg-[#24211E]/75 backdrop-blur-sm transition-opacity'
                  : isCosmicOrange
                    ? 'fixed inset-0 bg-[#2E1105]/75 backdrop-blur-sm transition-opacity'
                    : 'fixed inset-0 bg-black/70 backdrop-blur-md transition-opacity'
        }
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Hidden Shared Audio Player for Instant Offline Preview */}
      <audio
        ref={audioRef}
        onEnded={stopPlayback}
        onError={stopPlayback}
        className="hidden"
      />

      {/* History Modal Window */}
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Lịch sử bản thu đã tạo"
        className={
          isNeu
            ? 'relative z-10 flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-[24px] border border-white/70 bg-[#E6ECF5] text-[#1E293B] shadow-[12px_12px_28px_#b8c2d4,-12px_-12px_28px_#ffffff]'
            : isNavyOrange
              ? 'relative z-10 flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-[24px] border border-[rgba(249,115,22,0.65)] bg-[#162447] text-[#F8FAFC] shadow-[7px_7px_14px_#091022,-5px_-5px_12px_#1f3363,0_0_14px_rgba(249,115,22,0.16)]'
              : isCement
                ? 'relative z-10 flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-[24px] border border-[rgba(234,88,12,0.65)] bg-[#B0B7C0] text-[#7C2D12] shadow-[10px_10px_22px_#8d939a,-8px_-8px_20px_#dce4ee]'
                : isEarth
                  ? 'relative z-10 flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-[24px] border border-[rgba(249,115,22,0.75)] bg-[#635E57] text-[#FFFBEB] font-semibold shadow-[10px_10px_20px_#383531,-6px_-6px_14px_#7e7870,0_0_12px_rgba(249,115,22,0.2)]'
                  : isCosmicOrange
                    ? 'relative z-10 flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-[26px] border border-[rgba(254,215,170,0.45)] bg-[#A6471E] text-[#FFFDF9] font-semibold shadow-[9px_9px_18px_#66250b,-6px_-6px_14px_#cf6233]'
                    : 'relative z-10 flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-[28px] border border-t-white/40 border-l-white/25 border-r-white/15 border-b-white/10 bg-[#091229]/95 backdrop-blur-3xl backdrop-saturate-150 shadow-[inset_0_1.5px_1px_rgba(255,255,255,0.34),0_28px_70px_-15px_rgba(0,0,0,0.85)]'
        }
      >
        {isGlass && (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-10 top-0 h-px bg-gradient-to-r from-transparent via-white/70 to-transparent"
          />
        )}

        {/* Modal Header */}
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
              <svg
                className="h-5 w-5"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth={2}
                aria-hidden="true"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z"
                />
              </svg>
            </div>
            <div className="min-w-0">
              <h2
                className={
                  'text-base sm:text-lg font-bold truncate ' +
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
                Lịch sử bản thu
              </h2>
              <p
                className={
                  'text-xs tabular-nums truncate ' +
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
                {items.length}/{MAX_HISTORY_RECORDS} bản thu gần nhất · Lưu trực tiếp trên thiết bị
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng lịch sử bản thu"
            className={
              isNeu
                ? 'rounded-full border border-white/70 bg-[#E6ECF5] p-2.5 text-[#1E293B] shadow-[4px_4px_8px_#c8d0e0,-4px_-4px_8px_#ffffff] hover:shadow-[2px_2px_4px_#c8d0e0,-2px_-2px_4px_#ffffff] active:shadow-[inset_2px_2px_4px_#c8d0e0,inset_-2px_-2px_4px_#ffffff] transition-all shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2456D3]/50'
                : isNavyOrange
                  ? 'rounded-full border border-[rgba(249,115,22,0.65)] bg-[#162447] p-2.5 text-[#F8FAFC] shadow-[4px_4px_8px_#091022,-3px_-3px_7px_#1f3363,0_0_10px_rgba(249,115,22,0.14)] hover:text-[#FB923C] transition-all shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F97316]/60'
                  : isCement
                    ? 'rounded-full border border-[rgba(234,88,12,0.65)] bg-[#B0B7C0] p-2.5 text-[#EA580C] shadow-[4px_4px_8px_#8d939a,-4px_-4px_8px_#dce4ee] hover:bg-[#EA580C]/10 active:shadow-[inset_2px_2px_4px_#8d939a,inset_-2px_-2px_4px_#dce4ee] transition-all shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EA580C]/55'
                    : isEarth
                      ? 'rounded-full border border-[rgba(249,115,22,0.75)] bg-[#635E57] p-2.5 text-[#FFFBEB] shadow-[5px_5px_10px_#383531,-4px_-4px_8px_#7e7870,0_0_8px_rgba(249,115,22,0.18)] hover:text-[#FDBA74] transition-all shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F97316]/60'
                      : isCosmicOrange
                        ? 'rounded-full border border-[rgba(254,215,170,0.45)] bg-[#A6471E] p-2.5 text-[#FFFDF9] shadow-[4px_4px_9px_#66250b,-3px_-3px_7px_#cf6233] hover:text-[#FDE68A] transition-all shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FDBA74]/60'
                        : 'rounded-full border border-white/25 bg-white/10 hover:bg-white/20 p-2.5 text-slate-200 hover:text-white transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300/70'
            }
          >
            <svg className="h-5 w-5" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
              <path d="M6.28 5.22a.75.75 0 00-1.06 1.06L8.94 10l-3.72 3.72a.75.75 0 101.06 1.06L10 11.06l3.72 3.72a.75.75 0 101.06-1.06L11.06 10l3.72-3.72a.75.75 0 00-1.06-1.06L10 8.94 6.28 5.22z" />
            </svg>
          </button>
        </div>

        {/* Scrollable History List */}
        <div className="flex-1 overflow-y-auto px-5 py-4 sm:px-6 space-y-3">
          {shareError && (
            <div
              role="alert"
              className={
                'rounded-[16px] border px-4 py-2.5 text-xs leading-relaxed ' +
                (isNeu
                  ? 'border-red-200 bg-red-50 text-red-700 font-medium'
                  : isNavyOrange
                    ? 'border-red-500/60 bg-[#111C35] text-red-200 font-medium'
                    : isCement
                      ? 'border-[rgba(234,88,12,0.8)] bg-[#B0B7C0] text-[#7C2D12] font-semibold'
                      : isEarth
                        ? 'border-[rgba(249,115,22,0.85)] bg-[#4E4A44] text-[#FFFBEB] font-bold'
                        : isCosmicOrange
                          ? 'border-[rgba(254,215,170,0.65)] bg-[#873512] text-[#FFFDF9] font-bold'
                          : 'border-red-400/35 bg-red-500/20 text-red-100 font-medium')
              }
            >
              {shareError}
            </div>
          )}
          {items.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-12 text-center space-y-3">
              <div
                className={
                  isNeu
                    ? 'flex h-14 w-14 items-center justify-center rounded-full border border-white/60 bg-[#E6ECF5] text-[#64748B] shadow-[inset_4px_4px_8px_#c8d0e0,inset_-4px_-4px_8px_#ffffff]'
                    : isNavyOrange
                      ? 'flex h-14 w-14 items-center justify-center rounded-full border border-[rgba(249,115,22,0.65)] bg-[#111C35] text-[#FB923C] shadow-[inset_4px_4px_8px_#091022,inset_-3px_-3px_7px_#1f3363]'
                      : isCement
                        ? 'flex h-14 w-14 items-center justify-center rounded-full border border-[rgba(234,88,12,0.65)] bg-[#B0B7C0] text-[#EA580C] shadow-[inset_4px_4px_8px_#8d939a,inset_-4px_-4px_8px_#dce4ee]'
                        : isEarth
                          ? 'flex h-14 w-14 items-center justify-center rounded-full border border-[rgba(249,115,22,0.75)] bg-[#4E4A44] text-[#FDBA74] shadow-[inset_5px_5px_10px_#383531,inset_-4px_-4px_9px_#7e7870,0_0_10px_rgba(249,115,22,0.18)]'
                          : isCosmicOrange
                            ? 'flex h-14 w-14 items-center justify-center rounded-full border border-[rgba(254,215,170,0.45)] bg-[#873512] text-[#FDE68A] shadow-[inset_5px_5px_10px_#66250b,inset_-4px_-4px_9px_#cf6233]'
                            : 'flex h-14 w-14 items-center justify-center rounded-full border border-white/15 bg-white/[0.05] text-slate-400'
                }
              >
                <svg
                  className="h-7 w-7"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                  strokeWidth={1.8}
                  aria-hidden="true"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z"
                  />
                </svg>
              </div>
              <div className="space-y-1 max-w-sm">
                <p
                  className={
                    'text-sm font-semibold ' +
                    (isNeu
                      ? 'text-[#1E293B]'
                      : isNavyOrange
                        ? 'text-[#F8FAFC]'
                        : isCement
                          ? 'text-[#EA580C]'
                          : isEarth
                            ? 'font-bold text-[#FFFBEB]'
                            : isCosmicOrange
                              ? 'font-bold text-[#FFFDF9]'
                              : 'text-white')
                  }
                >
                  Chưa có bản thu nào
                </p>
                <p
                  className={
                    'text-xs leading-relaxed ' +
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
                  Mỗi khi bạn tạo giọng nói thành công, file âm thanh WAV và văn bản sẽ tự động được lưu tại đây để nghe lại hoặc tải về bất cứ lúc nào.
                </p>
              </div>
            </div>
          ) : (
            items.map((record) => {
              const isPlaying = playingId === record.id;
              return (
                <article
                  key={record.id}
                  className={
                    isNeu
                      ? 'rounded-[20px] border border-white/60 bg-[#E6ECF5] p-4 shadow-[6px_6px_12px_#c8d0e0,-6px_-6px_12px_#ffffff] space-y-3'
                      : isNavyOrange
                        ? 'rounded-[24px] border border-[rgba(249,115,22,0.65)] bg-[#162447] p-4 shadow-[7px_7px_14px_#091022,-5px_-5px_12px_#1f3363,0_0_12px_rgba(249,115,22,0.15)] space-y-3'
                        : isCement
                          ? 'rounded-[24px] border border-[rgba(234,88,12,0.65)] bg-[#B0B7C0] p-4 shadow-[7px_7px_14px_#8d939a,-7px_-7px_14px_#dce4ee] space-y-3'
                          : isEarth
                            ? 'rounded-[24px] border border-[rgba(249,115,22,0.75)] bg-[#635E57] p-4 shadow-[10px_10px_20px_#383531,-6px_-6px_14px_#7e7870,0_0_10px_rgba(249,115,22,0.18)] space-y-3'
                            : isCosmicOrange
                              ? 'rounded-[24px] border border-[rgba(254,215,170,0.45)] bg-[#A6471E] p-4 shadow-[9px_9px_18px_#66250b,-6px_-6px_14px_#cf6233] space-y-3'
                              : 'rounded-[20px] border border-t-white/25 border-white/12 bg-white/[0.05] p-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.16)] transition-colors hover:bg-white/[0.08] space-y-3'
                  }
                >
                  {/* Unboxed Metadata Row */}
                  <div
                    className={
                      'flex flex-wrap items-center gap-x-2 gap-y-1 text-xs ' +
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
                                : 'text-slate-300/85')
                    }
                  >
                    <span
                      className={
                        'font-mono tabular-nums ' +
                        (isNeu
                          ? 'text-[#2456D3]'
                          : isNavyOrange
                            ? 'text-[#FB923C]'
                            : isCement
                              ? 'text-[#EA580C] font-semibold'
                              : isEarth
                                ? 'text-[#FDBA74] font-bold'
                                : isCosmicOrange
                                  ? 'text-[#FDE68A] font-bold'
                                  : 'text-sky-200/90')
                      }
                    >
                      {formatCreatedAt(record.createdAt)}
                    </span>
                    <span
                      aria-hidden="true"
                      className={
                        isNeu || isNavyOrange
                          ? 'text-[#CBD5E1]/70'
                          : isCement
                            ? 'text-[#EA580C]/70'
                            : isEarth
                              ? 'text-[#FDBA74]/70'
                              : isCosmicOrange
                                ? 'text-[#FDE68A]/70'
                                : 'text-white/30'
                      }
                    >
                      ·
                    </span>
                    <span
                      className={
                        'font-semibold ' +
                        (isNeu
                          ? 'text-[#1E293B]'
                          : isNavyOrange
                            ? 'text-[#F8FAFC]'
                            : isCement
                              ? 'text-[#EA580C]'
                              : isEarth
                                ? 'font-bold text-[#FFFBEB]'
                                : isCosmicOrange
                                  ? 'font-bold text-[#FFFDF9]'
                                  : 'text-white/95')
                      }
                    >
                      {record.modeLabel}
                    </span>
                    <span
                      aria-hidden="true"
                      className={
                        isNeu || isNavyOrange
                          ? 'text-[#CBD5E1]/70'
                          : isCement
                            ? 'text-[#EA580C]/70'
                            : isEarth
                              ? 'text-[#FDBA74]/70'
                              : isCosmicOrange
                                ? 'text-[#FDE68A]/70'
                                : 'text-white/30'
                      }
                    >
                      ·
                    </span>
                    <span
                      className={
                        'truncate max-w-[220px] ' +
                        (isNeu
                          ? 'text-[#64748B]'
                          : isNavyOrange
                            ? 'text-[#CBD5E1]'
                            : isCement
                              ? 'text-[#7C2D12] font-medium'
                              : isEarth
                                ? 'text-[#FDBA74] font-semibold'
                                : isCosmicOrange
                                  ? 'text-[#FDE68A] font-semibold'
                                  : 'text-slate-200/90')
                      }
                    >
                      {record.voiceName}
                    </span>
                  </div>

                  {/* 2-Line Text Preview */}
                  <p
                    className={
                      'text-sm leading-relaxed line-clamp-2 break-words [overflow-wrap:anywhere] ' +
                      (isNeu
                        ? 'text-[#1E293B]'
                        : isNavyOrange
                          ? 'text-[#F8FAFC]'
                          : isCement
                            ? 'text-[#7C2D12]'
                            : isEarth
                              ? 'font-semibold text-[#FFFBEB]'
                              : isCosmicOrange
                                ? 'font-semibold text-[#FFFDF9]'
                                : 'text-slate-100/95')
                    }
                  >
                    {record.text}
                  </p>

                  {/* Action Controls Row */}
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => handleTogglePlay(record)}
                      className={
                        'inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-semibold transition-all active:scale-95 whitespace-nowrap shrink-0 ' +
                        (isNeu
                          ? isPlaying
                            ? 'bg-[#2456D3] text-white border border-[#3b6ae0] shadow-[4px_4px_10px_#b8c2d4,-2px_-2px_6px_#ffffff]'
                            : 'border border-white/70 bg-[#E6ECF5] text-[#1E293B] shadow-[4px_4px_8px_#c8d0e0,-4px_-4px_8px_#ffffff] hover:shadow-[2px_2px_4px_#c8d0e0,-2px_-2px_4px_#ffffff]'
                          : isNavyOrange
                            ? isPlaying
                              ? 'bg-[linear-gradient(135deg,#F97316,#EA580C)] text-white border border-[#FDBA74]/70 shadow-[5px_5px_10px_#091022,-3px_-3px_7px_#1f3363,0_0_12px_rgba(249,115,22,0.28)]'
                              : 'border border-[rgba(249,115,22,0.65)] bg-[#162447] text-[#F8FAFC] shadow-[4px_4px_8px_#091022,-3px_-3px_7px_#1f3363,0_0_10px_rgba(249,115,22,0.12)] hover:text-[#FB923C]'
                            : isCement
                              ? isPlaying
                                ? 'bg-[linear-gradient(135deg,#F97316,#EA580C)] text-white border border-[#FDBA74]/75 shadow-[4px_4px_10px_#8d939a,-2px_-2px_6px_#dce4ee]'
                                : 'border border-[rgba(234,88,12,0.65)] bg-[#B0B7C0] text-[#EA580C] shadow-[4px_4px_8px_#8d939a,-4px_-4px_8px_#dce4ee] hover:bg-[#EA580C]/10 active:shadow-[inset_2px_2px_4px_#8d939a,inset_-2px_-2px_4px_#dce4ee]'
                              : isEarth
                                ? isPlaying
                                  ? 'bg-[linear-gradient(135deg,#F97316,#EA580C)] text-white font-bold border border-[#FDBA74]/80 shadow-[7px_7px_14px_#383531,-4px_-4px_10px_#7e7870,0_0_12px_rgba(249,115,22,0.3)]'
                                  : 'border border-[rgba(249,115,22,0.75)] bg-[#635E57] text-[#FFFBEB] font-bold shadow-[5px_5px_10px_#383531,-4px_-4px_8px_#7e7870,0_0_8px_rgba(249,115,22,0.18)] hover:text-[#FDBA74]'
                                : isCosmicOrange
                                  ? isPlaying
                                    ? 'bg-[#18181B] hover:bg-[#27272A] text-[#FDBA74] font-bold border border-[rgba(254,215,170,0.5)] shadow-[6px_6px_14px_#66250b,-4px_-4px_10px_#cf6233]'
                                    : 'border border-[rgba(254,215,170,0.45)] bg-[#A6471E] text-[#FFFDF9] font-bold shadow-[6px_6px_12px_#66250b,-4px_-4px_10px_#cf6233] hover:text-[#FDE68A]'
                                  : isPlaying
                                    ? 'bg-gradient-to-b from-sky-400/85 to-indigo-600/85 text-white border border-t-white/55 border-white/25 shadow-[0_8px_20px_rgba(56,189,248,0.35)]'
                                    : 'border border-t-white/35 border-white/20 bg-white/[0.1] hover:bg-white/[0.18] text-white')
                      }
                    >
                      {isPlaying ? (
                        <>
                          <svg className="h-3.5 w-3.5 shrink-0" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
                            <path d="M5.75 3a.75.75 0 00-.75.75v12.5c0 .414.336.75.75.75h1.5a.75.75 0 00.75-.75V3.75A.75.75 0 007.25 3h-1.5zM12.75 3a.75.75 0 00-.75.75v12.5c0 .414.336.75.75.75h1.5a.75.75 0 00.75-.75V3.75a.75.75 0 00-.75-.75h-1.5z" />
                          </svg>
                          <span>Tạm dừng</span>
                        </>
                      ) : (
                        <>
                          <svg className="h-3.5 w-3.5 shrink-0" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
                            <path d="M6.3 2.841A1.5 1.5 0 004 4.11V15.89a1.5 1.5 0 002.3 1.269l9.344-5.89a1.5 1.5 0 000-2.538L6.3 2.84z" />
                          </svg>
                          <span>Nghe thử</span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => handleDownloadItem(record)}
                      className={
                        isNeu
                          ? 'inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-full border border-white/70 bg-[#E6ECF5] px-3.5 py-2 text-xs font-semibold text-[#1E293B] shadow-[4px_4px_8px_#c8d0e0,-4px_-4px_8px_#ffffff] hover:shadow-[2px_2px_4px_#c8d0e0,-2px_-2px_4px_#ffffff] transition-all active:scale-95 whitespace-nowrap shrink-0'
                          : isNavyOrange
                            ? 'inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-full border border-[rgba(249,115,22,0.65)] bg-[#162447] px-3.5 py-2 text-xs font-semibold text-[#F8FAFC] shadow-[4px_4px_8px_#091022,-3px_-3px_7px_#1f3363,0_0_10px_rgba(249,115,22,0.12)] hover:text-[#FB923C] transition-all active:scale-95 whitespace-nowrap shrink-0'
                            : isCement
                              ? 'inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-full border border-[rgba(234,88,12,0.65)] bg-[#B0B7C0] px-3.5 py-2 text-xs font-semibold text-[#EA580C] shadow-[4px_4px_8px_#8d939a,-4px_-4px_8px_#dce4ee] hover:bg-[#EA580C]/10 active:shadow-[inset_2px_2px_4px_#8d939a,inset_-2px_-2px_4px_#dce4ee] transition-all whitespace-nowrap shrink-0'
                              : isEarth
                                ? 'inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-full border border-[rgba(249,115,22,0.75)] bg-[#635E57] px-3.5 py-2 text-xs font-bold text-[#FFFBEB] shadow-[5px_5px_10px_#383531,-4px_-4px_8px_#7e7870,0_0_8px_rgba(249,115,22,0.18)] hover:text-[#FDBA74] transition-all active:scale-95 whitespace-nowrap shrink-0'
                                : isCosmicOrange
                                  ? 'inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-full border border-[rgba(254,215,170,0.45)] bg-[#A6471E] px-3.5 py-2 text-xs font-bold text-[#FFFDF9] shadow-[6px_6px_12px_#66250b,-4px_-4px_10px_#cf6233] hover:text-[#FDE68A] transition-all active:scale-95 whitespace-nowrap shrink-0'
                                  : 'inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-full border border-t-white/35 border-white/20 bg-white/[0.08] hover:bg-white/[0.16] px-3.5 py-2 text-xs font-semibold text-slate-100 transition-colors active:scale-95 whitespace-nowrap shrink-0'
                      }
                    >
                      <svg className="h-3.5 w-3.5 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden="true">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                      </svg>
                      <span>Tải WAV</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleDownloadSrtItem(record)}
                      aria-label="Tải file phụ đề SRT chuẩn CapCut"
                      className={
                        isNeu
                          ? 'inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-full border border-white/70 bg-[#E6ECF5] px-3.5 py-2 text-xs font-semibold text-[#1E293B] shadow-[4px_4px_8px_#c8d0e0,-4px_-4px_8px_#ffffff] hover:shadow-[2px_2px_4px_#c8d0e0,-2px_-2px_4px_#ffffff] transition-all active:scale-95 whitespace-nowrap shrink-0'
                          : isNavyOrange
                            ? 'inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-full border border-[rgba(249,115,22,0.65)] bg-[#162447] px-3.5 py-2 text-xs font-semibold text-[#F8FAFC] shadow-[4px_4px_8px_#091022,-3px_-3px_7px_#1f3363,0_0_10px_rgba(249,115,22,0.12)] hover:text-[#FB923C] transition-all active:scale-95 whitespace-nowrap shrink-0'
                            : isCement
                              ? 'inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-full border border-[rgba(234,88,12,0.65)] bg-[#B0B7C0] px-3.5 py-2 text-xs font-semibold text-[#EA580C] shadow-[4px_4px_8px_#8d939a,-4px_-4px_8px_#dce4ee] hover:bg-[#EA580C]/10 active:shadow-[inset_2px_2px_4px_#8d939a,inset_-2px_-2px_4px_#dce4ee] transition-all whitespace-nowrap shrink-0'
                              : isEarth
                                ? 'inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-full border border-[rgba(249,115,22,0.75)] bg-[#635E57] px-3.5 py-2 text-xs font-bold text-[#FFFBEB] shadow-[5px_5px_10px_#383531,-4px_-4px_8px_#7e7870,0_0_8px_rgba(249,115,22,0.18)] hover:text-[#FDBA74] transition-all active:scale-95 whitespace-nowrap shrink-0'
                                : isCosmicOrange
                                  ? 'inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-full border border-[rgba(254,215,170,0.45)] bg-[#A6471E] px-3.5 py-2 text-xs font-bold text-[#FFFDF9] shadow-[6px_6px_12px_#66250b,-4px_-4px_10px_#cf6233] hover:text-[#FDE68A] transition-all active:scale-95 whitespace-nowrap shrink-0'
                                  : 'inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-full border border-t-white/35 border-white/20 bg-white/[0.08] hover:bg-white/[0.16] px-3.5 py-2 text-xs font-semibold text-slate-100 transition-colors active:scale-95 whitespace-nowrap shrink-0'
                      }
                    >
                      <svg className="h-3.5 w-3.5 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden="true">
                        <rect x="2.5" y="5" width="19" height="14" rx="2.5" strokeLinecap="round" strokeLinejoin="round" />
                        <path strokeLinecap="round" strokeLinejoin="round" d="M10.5 10.25a2 2 0 100 3.5m5.75-3.5a2 2 0 100 3.5" />
                      </svg>
                      <span>Tải SRT</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleShareItem(record)}
                      disabled={sharingId === record.id}
                      aria-label="Chia sẻ file âm thanh WAV"
                      className={
                        isNeu
                          ? 'inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-full border border-white/70 bg-[#E6ECF5] px-3.5 py-2 text-xs font-semibold text-[#2456D3] shadow-[4px_4px_8px_#c8d0e0,-4px_-4px_8px_#ffffff] hover:shadow-[2px_2px_4px_#c8d0e0,-2px_-2px_4px_#ffffff] transition-all active:scale-95 disabled:opacity-50 whitespace-nowrap shrink-0'
                          : isNavyOrange
                            ? 'inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-full border border-[rgba(249,115,22,0.65)] bg-[#162447] px-3.5 py-2 text-xs font-semibold text-[#FB923C] shadow-[4px_4px_8px_#091022,-3px_-3px_7px_#1f3363,0_0_10px_rgba(249,115,22,0.12)] hover:text-[#FDBA74] transition-all active:scale-95 disabled:opacity-50 whitespace-nowrap shrink-0'
                            : isCement
                              ? 'inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-full border border-[rgba(234,88,12,0.65)] bg-[#B0B7C0] px-3.5 py-2 text-xs font-semibold text-[#EA580C] shadow-[4px_4px_8px_#8d939a,-4px_-4px_8px_#dce4ee] hover:bg-[#EA580C]/10 active:shadow-[inset_2px_2px_4px_#8d939a,inset_-2px_-2px_4px_#dce4ee] transition-all disabled:opacity-50 whitespace-nowrap shrink-0'
                              : isEarth
                                ? 'inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-full border border-[rgba(249,115,22,0.75)] bg-[#635E57] px-3.5 py-2 text-xs font-bold text-[#FDBA74] shadow-[5px_5px_10px_#383531,-4px_-4px_8px_#7e7870,0_0_8px_rgba(249,115,22,0.18)] hover:text-[#FFFBEB] transition-all active:scale-95 disabled:opacity-50 whitespace-nowrap shrink-0'
                                : isCosmicOrange
                                  ? 'inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-full border border-[rgba(254,215,170,0.45)] bg-[#A6471E] px-3.5 py-2 text-xs font-bold text-[#FDE68A] shadow-[6px_6px_12px_#66250b,-4px_-4px_10px_#cf6233] hover:text-[#FFFDF9] transition-all active:scale-95 disabled:opacity-50 whitespace-nowrap shrink-0'
                                  : 'inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-full border border-sky-300/35 bg-sky-500/15 hover:bg-sky-500/25 px-3.5 py-2 text-xs font-semibold text-sky-100 transition-colors active:scale-95 disabled:opacity-50 whitespace-nowrap shrink-0'
                      }
                    >
                      <svg className="h-3.5 w-3.5 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden="true">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M8.684 13.342C8.886 12.938 9 12.482 9 12c0-.482-.114-.938-.316-1.342m0 2.684a3 3 0 110-2.684m0 2.684l6.632 3.316m-6.632-6l6.632-3.316m0 0a3 3 0 105.367-2.684 3 3 0 00-5.367 2.684zm0 9.316a3 3 0 105.368 2.684 3 3 0 00-5.368-2.684z" />
                      </svg>
                      <span>Chia sẻ</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        onReuseText(record.text);
                        onClose();
                      }}
                      className={
                        isNeu
                          ? 'inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-full border border-white/70 bg-[#E6ECF5] px-3.5 py-2 text-xs font-semibold text-[#2456D3] shadow-[4px_4px_8px_#c8d0e0,-4px_-4px_8px_#ffffff] hover:shadow-[2px_2px_4px_#c8d0e0,-2px_-2px_4px_#ffffff] transition-all active:scale-95 whitespace-nowrap shrink-0'
                          : isNavyOrange
                            ? 'inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-full border border-[rgba(249,115,22,0.65)] bg-[#162447] px-3.5 py-2 text-xs font-semibold text-[#FB923C] shadow-[4px_4px_8px_#091022,-3px_-3px_7px_#1f3363,0_0_10px_rgba(249,115,22,0.12)] hover:text-[#FDBA74] transition-all active:scale-95 whitespace-nowrap shrink-0'
                            : isCement
                              ? 'inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-full border border-[rgba(234,88,12,0.65)] bg-[#B0B7C0] px-3.5 py-2 text-xs font-semibold text-[#EA580C] shadow-[4px_4px_8px_#8d939a,-4px_-4px_8px_#dce4ee] hover:bg-[#EA580C]/10 active:shadow-[inset_2px_2px_4px_#8d939a,inset_-2px_-2px_4px_#dce4ee] transition-all whitespace-nowrap shrink-0'
                              : isEarth
                                ? 'inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-full border border-[rgba(249,115,22,0.75)] bg-[#635E57] px-3.5 py-2 text-xs font-bold text-[#FDBA74] shadow-[5px_5px_10px_#383531,-4px_-4px_8px_#7e7870,0_0_8px_rgba(249,115,22,0.18)] hover:text-[#FFFBEB] transition-all active:scale-95 whitespace-nowrap shrink-0'
                                : isCosmicOrange
                                  ? 'inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-full border border-[rgba(254,215,170,0.45)] bg-[#A6471E] px-3.5 py-2 text-xs font-bold text-[#FDE68A] shadow-[6px_6px_12px_#66250b,-4px_-4px_10px_#cf6233] hover:text-[#FFFDF9] transition-all active:scale-95 whitespace-nowrap shrink-0'
                                  : 'inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-full border border-sky-300/35 bg-sky-500/15 hover:bg-sky-500/25 px-3.5 py-2 text-xs font-semibold text-sky-100 transition-colors active:scale-95 whitespace-nowrap shrink-0'
                      }
                    >
                      <svg className="h-3.5 w-3.5 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden="true">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                      </svg>
                      <span>Dùng lại chữ</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleDeleteRecord(record.id)}
                      className={
                        isNeu
                          ? 'ml-auto inline-flex min-h-[40px] items-center justify-center rounded-full border border-white/70 bg-[#E6ECF5] px-3.5 py-2 text-xs font-semibold text-rose-600 shadow-[4px_4px_8px_#c8d0e0,-4px_-4px_8px_#ffffff] hover:shadow-[2px_2px_4px_#c8d0e0,-2px_-2px_4px_#ffffff] transition-all active:scale-95 whitespace-nowrap shrink-0'
                          : isNavyOrange
                            ? 'ml-auto inline-flex min-h-[40px] items-center justify-center rounded-full border border-rose-500/45 bg-[#162447] px-3.5 py-2 text-xs font-semibold text-rose-300 shadow-[4px_4px_8px_#091022,-3px_-3px_7px_#1f3363] hover:text-rose-200 transition-all active:scale-95 whitespace-nowrap shrink-0'
                            : isCement
                              ? 'ml-auto inline-flex min-h-[40px] items-center justify-center rounded-full border border-[rgba(234,88,12,0.65)] bg-[#B0B7C0] px-3.5 py-2 text-xs font-semibold text-[#EA580C] shadow-[4px_4px_8px_#8d939a,-4px_-4px_8px_#dce4ee] hover:bg-[linear-gradient(135deg,#F97316,#EA580C)] hover:text-white hover:border-[#FDBA74]/75 transition-all active:scale-95 whitespace-nowrap shrink-0'
                              : isEarth
                                ? 'ml-auto inline-flex min-h-[40px] items-center justify-center rounded-full border border-[rgba(249,115,22,0.75)] bg-[#635E57] px-3.5 py-2 text-xs font-bold text-[#FDBA74] shadow-[5px_5px_10px_#383531,-4px_-4px_8px_#7e7870,0_0_8px_rgba(249,115,22,0.18)] hover:bg-[linear-gradient(135deg,#F97316,#EA580C)] hover:text-white transition-all active:scale-95 whitespace-nowrap shrink-0'
                                : isCosmicOrange
                                  ? 'ml-auto inline-flex min-h-[40px] items-center justify-center rounded-full border border-[rgba(254,215,170,0.45)] bg-[#A6471E] px-3.5 py-2 text-xs font-bold text-[#FDE68A] shadow-[6px_6px_12px_#66250b,-4px_-4px_10px_#cf6233] hover:bg-[#18181B] hover:text-[#FDBA74] transition-all active:scale-95 whitespace-nowrap shrink-0'
                                  : 'ml-auto inline-flex min-h-[40px] items-center justify-center rounded-full border border-rose-300/30 bg-rose-500/15 hover:bg-rose-500/25 px-3.5 py-2 text-xs font-semibold text-rose-200 transition-colors active:scale-95 whitespace-nowrap shrink-0'
                      }
                    >
                      Xóa
                    </button>
                  </div>
                </article>
              );
            })
          )}
        </div>

        {/* Modal Footer */}
        {items.length > 0 && (
          <div
            className={
              'flex flex-wrap items-center justify-between gap-3 border-t px-5 py-3.5 sm:px-6 ' +
              (isNeu
                ? 'border-[#cbd5e1]/80 bg-[#dce4f0]/60'
                : isNavyOrange
                  ? 'border-[rgba(249,115,22,0.3)] bg-[#111C35]'
                  : isCement
                    ? 'border-[rgba(234,88,12,0.35)] bg-[#B0B7C0]'
                    : isEarth
                      ? 'border-[rgba(249,115,22,0.4)] bg-[#4E4A44]'
                      : isCosmicOrange
                        ? 'border-[rgba(254,215,170,0.28)] bg-[#873512]'
                        : 'border-white/12 bg-black/20')
            }
          >
            {confirmClearAll ? (
              <div className="flex flex-wrap items-center gap-2 w-full justify-between">
                <span
                  className={
                    'text-xs font-medium ' +
                    (isNeu
                      ? 'text-rose-600'
                      : isNavyOrange
                        ? 'text-rose-300'
                        : isCement
                          ? 'text-[#EA580C] font-semibold'
                          : isEarth || isCosmicOrange
                            ? 'text-[#FDE68A] font-bold'
                            : 'text-rose-200')
                  }
                >
                  Xóa toàn bộ {items.length} bản thu khỏi thiết bị?
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setConfirmClearAll(false)}
                    className={
                      isNeu
                        ? 'min-h-[40px] rounded-full border border-white/70 bg-[#E6ECF5] px-4 py-2 text-xs font-semibold text-[#1E293B] shadow-[4px_4px_8px_#c8d0e0,-4px_-4px_8px_#ffffff] transition-all whitespace-nowrap'
                        : isNavyOrange
                          ? 'min-h-[40px] rounded-full border border-[rgba(249,115,22,0.65)] bg-[#162447] px-4 py-2 text-xs font-semibold text-[#F8FAFC] shadow-[4px_4px_8px_#091022,-3px_-3px_7px_#1f3363] transition-all whitespace-nowrap'
                          : isCement
                            ? 'min-h-[40px] rounded-full border border-[rgba(234,88,12,0.65)] bg-[#B0B7C0] px-4 py-2 text-xs font-semibold text-[#EA580C] shadow-[4px_4px_8px_#8d939a,-4px_-4px_8px_#dce4ee] hover:bg-[#EA580C]/10 transition-all whitespace-nowrap'
                            : isEarth
                              ? 'min-h-[40px] rounded-full border border-[rgba(249,115,22,0.75)] bg-[#635E57] px-4 py-2 text-xs font-bold text-[#FFFBEB] shadow-[5px_5px_10px_#383531,-4px_-4px_8px_#7e7870,0_0_8px_rgba(249,115,22,0.18)] hover:text-[#FDBA74] transition-all whitespace-nowrap'
                              : isCosmicOrange
                                ? 'min-h-[40px] rounded-full border border-[rgba(254,215,170,0.45)] bg-[#A6471E] px-4 py-2 text-xs font-bold text-[#FFFDF9] shadow-[6px_6px_12px_#66250b,-4px_-4px_10px_#cf6233] hover:text-[#FDE68A] transition-all whitespace-nowrap'
                                : 'min-h-[40px] rounded-full border border-white/20 bg-white/10 hover:bg-white/20 px-4 py-2 text-xs font-semibold text-slate-200 transition-colors whitespace-nowrap'
                    }
                  >
                    Hủy
                  </button>
                  <button
                    type="button"
                    onClick={handleConfirmClearAll}
                    className={
                      isCement
                        ? 'min-h-[40px] rounded-full border border-[#FDBA74]/75 bg-[linear-gradient(135deg,#F97316,#EA580C)] hover:brightness-110 px-4 py-2 text-xs font-semibold text-white shadow-[4px_4px_10px_#8d939a,-3px_-3px_8px_#dce4ee] transition-all whitespace-nowrap'
                        : isEarth
                          ? 'min-h-[40px] rounded-full border border-[#FDBA74]/80 bg-[linear-gradient(135deg,#F97316,#EA580C)] hover:brightness-110 px-4 py-2 text-xs font-bold text-white shadow-[7px_7px_14px_#383531,-4px_-4px_10px_#7e7870,0_0_12px_rgba(249,115,22,0.3)] transition-all whitespace-nowrap'
                          : isCosmicOrange
                            ? 'min-h-[40px] rounded-full border border-[rgba(254,215,170,0.5)] bg-[#18181B] hover:bg-[#27272A] px-4 py-2 text-xs font-bold text-[#FDBA74] shadow-[6px_6px_14px_#66250b,-4px_-4px_10px_#cf6233] transition-all whitespace-nowrap'
                            : 'min-h-[40px] rounded-full border border-rose-300/45 bg-rose-500/80 hover:bg-rose-500 px-4 py-2 text-xs font-semibold text-white transition-colors whitespace-nowrap'
                    }
                  >
                    Xác nhận xóa
                  </button>
                </div>
              </div>
            ) : (
              <>
                <span
                  className={
                    'text-xs ' +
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
                              : 'text-slate-300/75')
                  }
                >
                  Tự động giữ tối đa {MAX_HISTORY_RECORDS} bản thu mới nhất
                </span>
                <button
                  type="button"
                  onClick={() => setConfirmClearAll(true)}
                  className={
                    isNeu
                      ? 'min-h-[40px] rounded-full border border-white/70 bg-[#E6ECF5] px-4 py-2 text-xs font-semibold text-rose-600 shadow-[4px_4px_8px_#c8d0e0,-4px_-4px_8px_#ffffff] hover:shadow-[2px_2px_4px_#c8d0e0,-2px_-2px_4px_#ffffff] transition-all whitespace-nowrap shrink-0'
                      : isNavyOrange
                        ? 'min-h-[40px] rounded-full border border-rose-500/45 bg-[#162447] px-4 py-2 text-xs font-semibold text-rose-300 shadow-[4px_4px_8px_#091022,-3px_-3px_7px_#1f3363] hover:text-rose-200 transition-all whitespace-nowrap shrink-0'
                        : isCement
                          ? 'min-h-[40px] rounded-full border border-[rgba(234,88,12,0.65)] bg-[#B0B7C0] px-4 py-2 text-xs font-semibold text-[#EA580C] shadow-[4px_4px_8px_#8d939a,-4px_-4px_8px_#dce4ee] hover:bg-[linear-gradient(135deg,#F97316,#EA580C)] hover:text-white hover:border-[#FDBA74]/75 transition-all whitespace-nowrap shrink-0'
                          : isEarth
                            ? 'min-h-[40px] rounded-full border border-[rgba(249,115,22,0.75)] bg-[#635E57] px-4 py-2 text-xs font-bold text-[#FDBA74] shadow-[5px_5px_10px_#383531,-4px_-4px_8px_#7e7870,0_0_8px_rgba(249,115,22,0.18)] hover:bg-[linear-gradient(135deg,#F97316,#EA580C)] hover:text-white transition-all whitespace-nowrap shrink-0'
                            : isCosmicOrange
                              ? 'min-h-[40px] rounded-full border border-[rgba(254,215,170,0.45)] bg-[#A6471E] px-4 py-2 text-xs font-bold text-[#FDE68A] shadow-[6px_6px_12px_#66250b,-4px_-4px_10px_#cf6233] hover:bg-[#18181B] hover:text-[#FDBA74] transition-all whitespace-nowrap shrink-0'
                              : 'min-h-[40px] rounded-full border border-rose-300/35 bg-rose-500/15 hover:bg-rose-500/25 px-4 py-2 text-xs font-semibold text-rose-200 transition-colors whitespace-nowrap shrink-0'
                  }
                >
                  Xóa tất cả lịch sử
                </button>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
