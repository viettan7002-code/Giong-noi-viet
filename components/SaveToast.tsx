import React from 'react';
import type { AppTheme } from '../utils/theme';

export interface SaveToastData {
  id: number;
  message: string;
  subMessage?: string;
  isError?: boolean;
  onOpen?: () => void;
  onShare?: () => void;
}

interface SaveToastProps {
  toast: SaveToastData | null;
  onDismiss: () => void;
  theme?: AppTheme;
}

export const SaveToast: React.FC<SaveToastProps> = ({
  toast,
  onDismiss,
  theme = 'dark',
}) => {
  if (!toast) return null;

  const isNeu = theme === 'light-neu';
  const isNavyOrange = theme === 'navy-neumorphism-orange';
  const isCement = theme === 'cement-neumorphism';
  const isEarth = theme === 'earth-grey-high-relief';
  const isCosmicOrange = theme === 'cosmic-orange-neumorphism';

  const containerClass = isNeu
    ? toast.isError
      ? 'border-red-200 bg-red-50/95 text-red-700 shadow-[8px_8px_20px_#b8c2d4,-8px_-8px_20px_#ffffff]'
      : 'border-white/75 bg-[#E6ECF5]/95 text-[#1E293B] shadow-[8px_8px_20px_#b8c2d4,-8px_-8px_20px_#ffffff]'
    : isNavyOrange
      ? toast.isError
        ? 'border-red-500/70 bg-[#162447]/95 text-red-200 shadow-[7px_7px_16px_#091022,-4px_-4px_12px_#1f3363]'
        : 'border-[rgba(249,115,22,0.75)] bg-[#162447]/95 text-[#F8FAFC] shadow-[7px_7px_16px_#091022,-4px_-4px_12px_#1f3363,0_0_16px_rgba(249,115,22,0.22)]'
      : isCement
        ? 'border-[rgba(234,88,12,0.75)] bg-[#B0B7C0]/95 text-[#7C2D12] shadow-[8px_8px_18px_#8d939a,-6px_-6px_14px_#dce4ee]'
        : isEarth
          ? 'border-[rgba(249,115,22,0.85)] bg-[#635E57]/95 text-[#FFFBEB] shadow-[10px_10px_22px_#383531,-6px_-6px_14px_#7e7870,0_0_14px_rgba(249,115,22,0.25)]'
          : isCosmicOrange
            ? 'border-[rgba(254,215,170,0.55)] bg-[#18181B]/95 text-[#FFFDF9] shadow-[9px_9px_20px_#4a1b08,-4px_-4px_12px_#cf6233]'
            : toast.isError
              ? 'border-red-400/45 bg-[#200c12]/95 text-red-100 backdrop-blur-2xl shadow-[0_18px_45px_rgba(0,0,0,0.65)]'
              : 'border-t-white/40 border-emerald-300/35 bg-[#091229]/95 text-white backdrop-blur-2xl shadow-[inset_0_1px_0_rgba(255,255,255,0.28),0_18px_45px_rgba(0,0,0,0.7)]';

  const iconWrapClass = isNeu
    ? toast.isError
      ? 'bg-red-100 text-red-600'
      : 'bg-emerald-100 text-emerald-700'
    : isNavyOrange
      ? toast.isError
        ? 'bg-red-500/20 text-red-300'
        : 'bg-[#F97316]/20 text-[#FB923C]'
      : isCement
        ? 'bg-[#EA580C]/15 text-[#EA580C]'
        : isEarth
          ? 'bg-[#F97316]/25 text-[#FDBA74]'
          : isCosmicOrange
            ? 'bg-[#A6471E] text-[#FDE68A]'
            : toast.isError
              ? 'bg-red-500/20 text-red-300'
              : 'bg-emerald-500/20 text-emerald-300';

  const subTextClass = isNeu
    ? 'text-[#475569]'
    : isNavyOrange
      ? 'text-[#CBD5E1]'
      : isCement
        ? 'text-[#7C2D12]/90'
        : isEarth
          ? 'text-[#FDBA74]'
          : isCosmicOrange
            ? 'text-[#FDE68A]'
            : 'text-slate-300/90';

  const actionBtnClass = isNeu
    ? 'rounded-full border border-white/70 bg-[#E6ECF5] px-3 py-1.5 text-xs font-semibold text-[#2456D3] shadow-[3px_3px_6px_#c8d0e0,-3px_-3px_6px_#ffffff] active:scale-95 transition-all'
    : isNavyOrange
      ? 'rounded-full border border-[#FDBA74]/70 bg-[linear-gradient(135deg,#F97316,#EA580C)] px-3 py-1.5 text-xs font-semibold text-white active:scale-95 transition-all'
      : isCement
        ? 'rounded-full border border-[#FDBA74]/75 bg-[linear-gradient(135deg,#F97316,#EA580C)] px-3 py-1.5 text-xs font-semibold text-white active:scale-95 transition-all'
        : isEarth
          ? 'rounded-full border border-[#FDBA74]/80 bg-[linear-gradient(135deg,#F97316,#EA580C)] px-3 py-1.5 text-xs font-bold text-white active:scale-95 transition-all'
          : isCosmicOrange
            ? 'rounded-full border border-[rgba(254,215,170,0.5)] bg-[#A6471E] px-3 py-1.5 text-xs font-bold text-[#FFFDF9] hover:text-[#FDE68A] active:scale-95 transition-all'
            : 'rounded-full border border-sky-300/40 bg-sky-500/20 hover:bg-sky-500/35 px-3 py-1.5 text-xs font-semibold text-sky-100 active:scale-95 transition-all';

  return (
    <div
      role={toast.isError ? 'alert' : 'status'}
      aria-live={toast.isError ? 'assertive' : 'polite'}
      className="fixed bottom-4 left-4 right-4 sm:left-auto sm:right-5 sm:bottom-5 z-[70] flex justify-center sm:justify-end pointer-events-none"
    >
      <div
        className={
          'pointer-events-auto w-full max-w-md rounded-[20px] border p-3.5 transition-all duration-200 ' +
          containerClass
        }
      >
        <div className="flex items-start gap-3">
          <div
            className={
              'flex h-8 w-8 shrink-0 items-center justify-center rounded-full mt-0.5 ' +
              iconWrapClass
            }
          >
            {toast.isError ? (
              <svg className="h-4 w-4" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
                <path
                  fillRule="evenodd"
                  d="M8.485 2.495c.673-1.167 2.357-1.167 3.03 0l6.28 10.875c.673 1.167-.17 2.625-1.516 2.625H3.72c-1.347 0-2.189-1.458-1.515-2.625L8.485 2.495zM10 6a.75.75 0 01.75.75v3.5a.75.75 0 01-1.5 0v-3.5A.75.75 0 0110 6zm0 9a1 1 0 100-2 1 1 0 000 2z"
                  clipRule="evenodd"
                />
              </svg>
            ) : (
              <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5} aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
              </svg>
            )}
          </div>

          <div className="flex-1 min-w-0 space-y-1">
            <p className="text-xs sm:text-sm font-bold leading-snug break-words [overflow-wrap:anywhere]">
              {toast.message}
            </p>
            {toast.subMessage && (
              <p className={'text-[11px] font-mono leading-snug break-words [overflow-wrap:anywhere] ' + subTextClass}>
                {toast.subMessage}
              </p>
            )}
            {(toast.onOpen || toast.onShare) && (
              <div className="flex flex-wrap items-center gap-2 pt-1.5">
                {toast.onOpen && (
                  <button
                    type="button"
                    onClick={toast.onOpen}
                    className={actionBtnClass}
                  >
                    Mở nhanh
                  </button>
                )}
                {toast.onShare && (
                  <button
                    type="button"
                    onClick={toast.onShare}
                    className={actionBtnClass}
                  >
                    Chia sẻ
                  </button>
                )}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={onDismiss}
            aria-label="Đóng thông báo"
            className="rounded-full p-1 opacity-70 hover:opacity-100 transition-opacity shrink-0"
          >
            <svg className="h-4 w-4" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
              <path d="M6.28 5.22a.75.75 0 00-1.06 1.06L8.94 10l-3.72 3.72a.75.75 0 101.06 1.06L10 11.06l3.72 3.72a.75.75 0 101.06-1.06L11.06 10l3.72-3.72a.75.75 0 00-1.06-1.06L10 8.94 6.28 5.22z" />
            </svg>
          </button>
        </div>
      </div>
    </div>
  );
};
