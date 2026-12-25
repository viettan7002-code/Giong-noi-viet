import React, { useState, useMemo, useRef, useCallback, useEffect, createContext, useContext } from 'react';
import {
  generateSpeech,
  hasConfiguredApiKeys,
  startDirectLiveSession,
  transcribeSpeech,
  type DirectLiveSessionHandle,
} from './services/geminiService';
import {
  createWavBlob,
  decodePcm24kToFloat32,
  float32To16kPcmBase64,
} from './utils/audioUtils';
import { MenuDrawer, type ClonedVoiceProfile } from './components/MenuDrawer';
import { HistoryModal } from './components/HistoryModal';
import {
  clearHistoryRecordings,
  deleteHistoryRecording,
  listHistoryRecordings,
  saveHistoryRecording,
  type VoiceHistoryRecord,
} from './utils/historyDb';
import { mixSpeechWithBackgroundMusic } from './utils/bgmMixer';
import {
  applyDocumentTheme,
  loadSavedTheme,
  saveThemePreference,
  type AppTheme,
} from './utils/theme';
import { UpdateModal } from './components/UpdateModal';
import {
  APP_VERSION,
  DISMISSED_UPDATE_TAG_STORAGE_KEY,
  checkForAppUpdate,
  type ReleaseUpdateInfo,
} from './utils/appUpdater';
import {
  downloadWavBlob,
  formatAudioFileName,
  openSavedNativeFile,
  shareWavBlob,
} from './utils/audioShare';
import {
  downloadSrtFile,
  formatSrtFileName,
  generateSrtContent,
  getWavDurationSeconds,
  shareSrtContent,
} from './utils/srtUtils';
import { SaveToast, type SaveToastData } from './components/SaveToast';

const ThemeContext = createContext<AppTheme>('dark');

// --- Liquid Glass / Light Neumorphism UI Atom Components ---

const Label: React.FC<{ children: React.ReactNode; htmlFor?: string }> = ({ children, htmlFor }) => {
  const theme = useContext(ThemeContext);
  const isNeu = theme === 'light-neu';
  const isNavyOrange = theme === 'navy-neumorphism-orange';
  const isCement = theme === 'cement-neumorphism';
  const isEarth = theme === 'earth-grey-high-relief';
  const isCosmicOrange = theme === 'cosmic-orange-neumorphism';
  return (
    <label
      htmlFor={htmlFor}
      className={
        'block text-xs font-semibold tracking-wide mb-2 ' +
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
                  : 'text-slate-200/90')
      }
    >
      {children}
    </label>
  );
};

const Field: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div className="mb-4 last:mb-0">{children}</div>
);

const Select: React.FC<React.SelectHTMLAttributes<HTMLSelectElement>> = (props) => {
  const theme = useContext(ThemeContext);
  const isNeu = theme === 'light-neu';
  const isNavyOrange = theme === 'navy-neumorphism-orange';
  const isCement = theme === 'cement-neumorphism';
  const isEarth = theme === 'earth-grey-high-relief';
  const isCosmicOrange = theme === 'cosmic-orange-neumorphism';
  return (
    <select
      {...props}
      className={
        (isNeu
          ? "w-full rounded-[16px] border border-white/50 bg-[#E6ECF5] px-4 py-2.5 text-sm text-[#1E293B] " +
            "shadow-[inset_4px_4px_8px_#c8d0e0,inset_-4px_-4px_8px_#ffffff] " +
            "transition-all duration-150 focus:outline-none focus:ring-2 focus:ring-[#2456D3]/45 " +
            "[&>option]:bg-[#E6ECF5] [&>option]:text-[#1E293B] [&>optgroup]:bg-[#dce4f0] [&>optgroup]:text-[#475569] "
          : isNavyOrange
            ? "w-full rounded-[16px] border border-[rgba(249,115,22,0.65)] bg-[#111C35] px-4 py-2.5 text-sm text-[#F8FAFC] " +
              "shadow-[inset_4px_4px_8px_#091022,inset_-3px_-3px_7px_#1f3363] " +
              "transition-all duration-150 focus:outline-none focus:border-[#F97316] focus:ring-2 focus:ring-[#F97316]/40 " +
              "[&>option]:bg-[#162447] [&>option]:text-[#F8FAFC] [&>optgroup]:bg-[#0F172A] [&>optgroup]:text-[#FB923C] "
            : isCement
              ? "w-full rounded-[16px] border border-[rgba(234,88,12,0.65)] bg-[#B0B7C0] px-4 py-2.5 text-sm font-medium text-[#7C2D12] " +
                "shadow-[inset_4px_4px_8px_#8d939a,inset_-4px_-4px_8px_#dce4ee] " +
                "transition-all duration-150 focus:outline-none focus:ring-2 focus:ring-[#EA580C]/45 " +
                "[&>option]:bg-[#B0B7C0] [&>option]:text-[#7C2D12] [&>optgroup]:bg-[#A6AEB8] [&>optgroup]:text-[#EA580C] "
              : isEarth
                ? "w-full rounded-[16px] border border-[rgba(249,115,22,0.75)] bg-[#4E4A44] px-4 py-2.5 text-sm font-semibold text-[#FFFBEB] " +
                  "shadow-[inset_5px_5px_10px_#383531,inset_-4px_-4px_9px_#7e7870,0_0_10px_rgba(249,115,22,0.18)] " +
                  "transition-all duration-150 focus:outline-none focus:border-[#F97316] focus:ring-2 focus:ring-[#F97316]/45 " +
                  "[&>option]:bg-[#635E57] [&>option]:text-[#FFFBEB] [&>optgroup]:bg-[#4E4A44] [&>optgroup]:text-[#FDBA74] "
                : isCosmicOrange
                  ? "w-full rounded-[16px] border border-[rgba(254,215,170,0.45)] bg-[#873512] px-4 py-2.5 text-sm font-semibold text-[#FFFDF9] " +
                    "shadow-[inset_5px_5px_10px_#66250b,inset_-4px_-4px_9px_#cf6233] " +
                    "transition-all duration-150 focus:outline-none focus:border-[#FED7AA]/80 focus:ring-2 focus:ring-[#FDBA74]/45 " +
                    "[&>option]:bg-[#8F3814] [&>option]:text-[#FFFDF9] [&>optgroup]:bg-[#66250b] [&>optgroup]:text-[#FDE68A] "
                  : "w-full rounded-[16px] border border-t-white/35 border-l-white/20 border-r-white/15 border-b-white/10 " +
                    "bg-gradient-to-b from-white/[0.12] to-white/[0.05] backdrop-blur-xl backdrop-saturate-150 " +
                    "px-4 py-2.5 text-sm text-white " +
                    "shadow-[inset_0_1px_0_rgba(255,255,255,0.28),0_8px_24px_rgba(0,0,0,0.25)] " +
                    "transition-all duration-150 focus:outline-none focus:ring-2 focus:ring-sky-300/60 focus:border-sky-200/60 " +
                    "[&>option]:bg-slate-900 [&>option]:text-slate-100 [&>optgroup]:bg-slate-950 [&>optgroup]:text-slate-400 ") +
        (props.className ?? "")
      }
    />
  );
};

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  loading?: boolean;
  variant?: 'primary' | 'liquid';
}

const Button: React.FC<ButtonProps> = ({ loading, variant = 'primary', className, children, ...rest }) => {
  const theme = useContext(ThemeContext);
  const isNeu = theme === 'light-neu';
  const isNavyOrange = theme === 'navy-neumorphism-orange';
  const isCement = theme === 'cement-neumorphism';
  const isEarth = theme === 'earth-grey-high-relief';
  const isCosmicOrange = theme === 'cosmic-orange-neumorphism';
  const isGlass = !isNeu && !isNavyOrange && !isCement && !isEarth && !isCosmicOrange;
  const variantStyles = isNeu
    ? variant === 'primary'
      ? "bg-[#2456D3] hover:bg-[#1e49b8] text-white border border-[#3b6ae0] " +
        "shadow-[6px_6px_14px_#b8c2d4,-4px_-4px_10px_#ffffff]"
      : "bg-[#E6ECF5] hover:bg-[#edf2f9] text-[#1E293B] border border-white/70 " +
        "shadow-[5px_5px_10px_#c8d0e0,-5px_-5px_10px_#ffffff] active:shadow-[inset_3px_3px_6px_#c8d0e0,inset_-3px_-3px_6px_#ffffff]"
    : isNavyOrange
      ? variant === 'primary'
        ? "bg-[linear-gradient(135deg,#F97316,#EA580C)] hover:brightness-110 text-white border border-[#FDBA74]/70 " +
          "shadow-[5px_5px_12px_#091022,-3px_-3px_8px_#1f3363,0_0_14px_rgba(249,115,22,0.28)]"
        : "bg-[#162447] hover:text-[#FB923C] text-[#F8FAFC] border border-[rgba(249,115,22,0.65)] " +
          "shadow-[5px_5px_10px_#091022,-4px_-4px_9px_#1f3363,0_0_12px_rgba(249,115,22,0.14)] active:shadow-[inset_3px_3px_6px_#091022,inset_-2px_-2px_6px_#1f3363]"
      : isCement
        ? variant === 'primary'
          ? "bg-[linear-gradient(135deg,#F97316,#EA580C)] hover:brightness-110 text-white border border-[#FDBA74]/75 " +
            "shadow-[5px_5px_12px_#8d939a,-4px_-4px_10px_#dce4ee]"
          : "bg-[#B0B7C0] hover:bg-[#EA580C]/10 text-[#EA580C] border border-[rgba(234,88,12,0.65)] " +
            "shadow-[5px_5px_10px_#8d939a,-5px_-5px_10px_#dce4ee] active:shadow-[inset_3px_3px_6px_#8d939a,inset_-3px_-3px_6px_#dce4ee]"
        : isEarth
          ? variant === 'primary'
            ? "bg-[linear-gradient(135deg,#F97316,#EA580C)] hover:brightness-110 text-white font-bold border border-[#FDBA74]/80 " +
              "shadow-[8px_8px_16px_#383531,-4px_-4px_10px_#7e7870,0_0_12px_rgba(249,115,22,0.3)]"
            : "bg-[#635E57] hover:text-[#FDBA74] text-[#FFFBEB] font-bold border border-[rgba(249,115,22,0.75)] " +
              "shadow-[7px_7px_14px_#383531,-5px_-5px_11px_#7e7870,0_0_10px_rgba(249,115,22,0.18)] active:shadow-[inset_4px_4px_8px_#383531,inset_-3px_-3px_7px_#7e7870]"
          : isCosmicOrange
            ? variant === 'primary'
              ? "bg-[#18181B] hover:bg-[#27272A] text-[#FDBA74] font-bold border border-[rgba(254,215,170,0.5)] " +
                "shadow-[6px_6px_14px_#66250b,-4px_-4px_10px_#cf6233]"
              : "bg-[#A6471E] hover:text-[#FDE68A] text-[#FFFDF9] font-bold border border-[rgba(254,215,170,0.45)] " +
                "shadow-[6px_6px_12px_#66250b,-4px_-4px_10px_#cf6233] active:shadow-[inset_4px_4px_8px_#66250b,inset_-3px_-3px_7px_#cf6233]"
            : variant === 'primary'
              ? "bg-gradient-to-b from-sky-400/80 via-cyan-500/75 to-indigo-600/85 " +
                "hover:from-sky-300/90 hover:via-cyan-400/85 hover:to-indigo-500/90 " +
                "text-white border border-t-white/60 border-l-white/30 border-r-white/25 border-b-white/15 " +
                "shadow-[inset_0_1.5px_1px_rgba(255,255,255,0.55),inset_0_-2px_6px_rgba(8,51,68,0.4),0_16px_36px_-6px_rgba(56,189,248,0.4)]"
              : "bg-gradient-to-b from-white/[0.16] to-white/[0.06] hover:from-white/[0.24] hover:to-white/[0.1] " +
                "text-white/95 border border-t-white/40 border-l-white/25 border-r-white/15 border-b-white/10 " +
                "shadow-[inset_0_1px_0_rgba(255,255,255,0.35),0_10px_28px_rgba(0,0,0,0.3)]";

  return (
    <button
      {...rest}
      className={
        "relative inline-flex items-center justify-center rounded-full px-6 py-3 text-sm font-semibold " +
        (isGlass ? "backdrop-blur-2xl backdrop-saturate-150 " : "") +
        "transition-all duration-150 ease-out " +
        "hover:scale-[1.015] active:scale-[0.98] disabled:opacity-40 disabled:pointer-events-none " +
        (isNeu
          ? "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2456D3]/60 whitespace-nowrap shrink-0 "
          : isNavyOrange || isEarth
            ? "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F97316]/60 whitespace-nowrap shrink-0 "
            : isCement
              ? "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EA580C]/55 whitespace-nowrap shrink-0 "
              : isCosmicOrange
                ? "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FDBA74]/60 whitespace-nowrap shrink-0 "
                : "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300/70 whitespace-nowrap shrink-0 ") +
        variantStyles +
        " " +
        (className ?? "")
      }
    >
      {loading ? (
        <>
          <svg
            className="animate-spin -ml-1 mr-2.5 h-4 w-4 text-white"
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
          Đang xử lý...
        </>
      ) : (
        children
      )}
    </button>
  );
};

const LiquidCard: React.FC<{
  children: React.ReactNode;
  title?: string;
  desc?: string;
  action?: React.ReactNode;
  className?: string;
}> = ({ children, title, desc, action, className }) => {
  const theme = useContext(ThemeContext);
  const isNeu = theme === 'light-neu';
  const isNavyOrange = theme === 'navy-neumorphism-orange';
  const isCement = theme === 'cement-neumorphism';
  const isEarth = theme === 'earth-grey-high-relief';
  const isCosmicOrange = theme === 'cosmic-orange-neumorphism';
  const isGlass = !isNeu && !isNavyOrange && !isCement && !isEarth && !isCosmicOrange;
  return (
    <section
      className={
        (isNeu
          ? "relative overflow-hidden rounded-[24px] border border-white/60 bg-[#E6ECF5] p-6 " +
            "shadow-[8px_8px_16px_#c8d0e0,-8px_-8px_16px_#ffffff] flex flex-col "
          : isNavyOrange
            ? "relative overflow-hidden rounded-[24px] border border-[rgba(249,115,22,0.65)] bg-[#162447] p-6 " +
              "shadow-[7px_7px_14px_#091022,-5px_-5px_12px_#1f3363,0_0_12px_rgba(249,115,22,0.15)] flex flex-col "
            : isCement
              ? "relative overflow-hidden rounded-[24px] border border-[rgba(234,88,12,0.65)] bg-[#B0B7C0] p-6 " +
                "shadow-[7px_7px_14px_#8d939a,-7px_-7px_14px_#dce4ee] flex flex-col "
              : isEarth
                ? "relative overflow-hidden rounded-[24px] border border-[rgba(249,115,22,0.75)] bg-[#635E57] p-6 " +
                  "shadow-[10px_10px_20px_#383531,-6px_-6px_14px_#7e7870,0_0_10px_rgba(249,115,22,0.18)] flex flex-col "
                : isCosmicOrange
                  ? "relative overflow-hidden rounded-[26px] border border-[rgba(254,215,170,0.45)] bg-[#A6471E] p-6 " +
                    "shadow-[9px_9px_18px_#66250b,-6px_-6px_14px_#cf6233] flex flex-col "
                  : "relative overflow-hidden rounded-[28px] " +
                    "border border-t-white/40 border-l-white/25 border-r-white/15 border-b-white/10 " +
                    "bg-gradient-to-br from-white/[0.13] via-white/[0.06] to-white/[0.025] " +
                    "backdrop-blur-3xl backdrop-saturate-150 p-6 " +
                    "shadow-[inset_0_1.5px_1px_rgba(255,255,255,0.36),inset_0_-1px_2px_rgba(255,255,255,0.08),0_28px_70px_-15px_rgba(0,0,0,0.65)] " +
                    "flex flex-col ") +
        (className ?? "")
      }
    >
      {/* Specular glass rim highlight */}
      {isGlass && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-8 top-0 h-px bg-gradient-to-r from-transparent via-white/65 to-transparent"
        />
      )}
      {title && (
        <div
          className={
            "mb-4 flex items-center justify-between gap-4 border-b pb-3.5 " +
            (isNeu
              ? "border-[#cbd5e1]/80"
              : isNavyOrange
                ? "border-[rgba(249,115,22,0.3)]"
                : isCement
                  ? "border-[rgba(234,88,12,0.35)]"
                  : isEarth
                    ? "border-[rgba(249,115,22,0.4)]"
                    : isCosmicOrange
                      ? "border-[rgba(254,215,170,0.28)]"
                      : "border-white/12")
          }
        >
          <h2
            className={
              "text-base font-semibold tracking-tight " +
              (isNeu
                ? "text-[#1E293B]"
                : isNavyOrange
                  ? "text-[#F8FAFC]"
                  : isCement
                    ? "text-[#EA580C]"
                    : isEarth
                      ? "font-extrabold text-[#FFFBEB]"
                      : isCosmicOrange
                        ? "font-extrabold text-[#FFFDF9]"
                        : "text-white")
            }
          >
            {title}
          </h2>
          <div className="flex items-center gap-3 shrink-0">
            {desc && (
              <p
                className={
                  "text-xs font-mono tabular-nums " +
                  (isNeu
                    ? "text-[#64748B]"
                    : isNavyOrange
                      ? "text-[#CBD5E1]"
                      : isCement
                        ? "text-[#7C2D12]"
                        : isEarth
                          ? "font-bold text-[#FDBA74]"
                          : isCosmicOrange
                            ? "font-bold text-[#FDE68A]"
                            : "text-sky-100/75")
                }
              >
                {desc}
              </p>
            )}
            {action}
          </div>
        </div>
      )}
      <div className="flex-grow flex flex-col">{children}</div>
    </section>
  );
};

// --- Constants & Types ---

type VoiceFilter = 'all' | 'female' | 'male' | 'child';

interface Voice {
  id: string;
  apiId: string;
  name: string;
  description: string;
  type: 'male' | 'female' | 'child' | 'special';
  pitchAdjust?: number;
}

const VOICE_FILTERS: { id: VoiceFilter; label: string }[] = [
  { id: 'all', label: 'Tất cả' },
  { id: 'female', label: 'Nữ' },
  { id: 'male', label: 'Nam' },
  { id: 'child', label: 'Trẻ em' },
];

const LANGUAGES = [
  { code: 'vi', name: 'Tiếng Việt' },
  { code: 'en', name: 'English (US)' },
  { code: 'ja', name: '日本語 (Japanese)' },
  { code: 'ko', name: '한국어 (Korean)' },
  { code: 'zh', name: '中文 (Chinese)' },
  { code: 'fr', name: 'Français (French)' },
  { code: 'de', name: 'Deutsch (German)' },
  { code: 'es', name: 'Español (Spanish)' },
  { code: 'th', name: 'ไทย (Thai)' },
  { code: 'it', name: 'Italiano (Italian)' },
  { code: 'pt', name: 'Português (Portuguese)' },
  { code: 'ru', name: 'Русский (Russian)' },
  { code: 'id', name: 'Bahasa Indonesia' },
  { code: 'hi', name: 'हिन्दी (Hindi)' },
  { code: 'ar', name: 'العربية (Arabic)' },
  { code: 'tr', name: 'Türkçe (Turkish)' },
  { code: 'nl', name: 'Nederlands (Dutch)' },
  { code: 'pl', name: 'Polski (Polish)' },
  { code: 'sv', name: 'Svenska (Swedish)' },
  { code: 'da', name: 'Dansk (Danish)' },
  { code: 'fi', name: 'Suomi (Finnish)' },
  { code: 'no', name: 'Norsk (Norwegian)' },
  { code: 'el', name: 'Ελληνικά (Greek)' },
  { code: 'cs', name: 'Čeština (Czech)' },
  { code: 'hu', name: 'Magyar (Hungarian)' },
  { code: 'ro', name: 'Română (Romanian)' },
  { code: 'uk', name: 'Українська (Ukrainian)' },
  { code: 'he', name: 'עברית (Hebrew)' },
  { code: 'ms', name: 'Bahasa Melayu (Malay)' },
  { code: 'tl', name: 'Tagalog (Filipino)' },
];

const VI_VOICES: Voice[] = [
  // GIỌNG NỮ (15 giọng)
  { id: 'vi-f1', apiId: 'Kore', name: 'Mai Linh (Hà Nội)', description: 'Giọng nữ chuẩn miền Bắc, truyền cảm.', type: 'female' },
  { id: 'vi-f2', apiId: 'Zephyr', name: 'Ngọc Lan (Sài Gòn)', description: 'Giọng nữ Review Phim chuyên nghiệp.', type: 'female' },
  { id: 'vi-f3', apiId: 'Kore', name: 'Thanh Trúc (Đà Nẵng)', description: 'Giọng nữ miền Trung nhẹ nhàng.', type: 'female' },
  { id: 'vi-f4', apiId: 'Zephyr', name: 'Tú Anh (Thuyết Minh)', description: 'Giọng nữ ấm áp cho phim bộ.', type: 'female' },
  { id: 'vi-f5', apiId: 'Kore', name: 'Bích Phương (Podcast)', description: 'Giọng nữ tâm tình, sâu lắng.', type: 'female' },
  { id: 'vi-f6', apiId: 'Zephyr', name: 'Minh Thư (Bản Tin)', description: 'Giọng nữ thời sự chính luận.', type: 'female' },
  { id: 'vi-f7', apiId: 'Kore', name: 'Hồng Ngọc (Quảng Cáo)', description: 'Giọng nữ năng động, lôi cuốn.', type: 'female' },
  { id: 'vi-f8', apiId: 'Zephyr', name: 'Khánh Ly (Kể Chuyện)', description: 'Giọng đọc truyện đêm khuya.', type: 'female' },
  { id: 'vi-f9', apiId: 'Kore', name: 'Thanh Vân (Giảng Dạy)', description: 'Giọng nữ sư phạm, rõ chữ.', type: 'female' },
  { id: 'vi-f10', apiId: 'Zephyr', name: 'Kim Ngân (Hội Thoại)', description: 'Giọng nữ tự nhiên đời thường.', type: 'female' },
  { id: 'vi-f11', apiId: 'Kore', name: 'Thu Hà (Bắc Ninh)', description: 'Giọng nữ quan họ nhẹ nhàng.', type: 'female' },
  { id: 'vi-f12', apiId: 'Zephyr', name: 'Diệu Nhi (Hài Hước)', description: 'Giọng nữ vui vẻ, tốc độ nhanh.', type: 'female' },
  { id: 'vi-f13', apiId: 'Kore', name: 'Thùy Chi (Trong Trẻo)', description: 'Giọng nữ cao, thanh thoát.', type: 'female' },
  { id: 'vi-f14', apiId: 'Zephyr', name: 'Lan Hương (Báo Chí)', description: 'Giọng nữ đọc báo, tốc độ vừa.', type: 'female' },
  { id: 'vi-f15', apiId: 'Kore', name: 'Phương Thảo (Y tế)', description: 'Giọng nữ điềm tĩnh, an tâm.', type: 'female' },

  // GIỌNG NAM (15 giọng)
  { id: 'vi-m1', apiId: 'Charon', name: 'Hùng Cường (Lực Lưỡng)', description: 'Giọng nam mạnh mẽ, uy lực, trầm dày.', type: 'male' },
  { id: 'vi-m2', apiId: 'Puck', name: 'Minh Quang (Review)', description: 'Giọng nam Review Phim triệu view.', type: 'male' },
  { id: 'vi-m3', apiId: 'Fenrir', name: 'Hoàng Dũng (Trầm Ấm)', description: 'Giọng nam kể chuyện, tâm sự.', type: 'male' },
  { id: 'vi-m4', apiId: 'Puck', name: 'Quốc Anh (Thuyết Minh)', description: 'Giọng nam kể chuyện phim hành động.', type: 'male' },
  { id: 'vi-m5', apiId: 'Charon', name: 'Đức Thành (Thời Sự)', description: 'Giọng nam biên tập viên đài truyền hình.', type: 'male' },
  { id: 'vi-m6', apiId: 'Fenrir', name: 'Văn Nam (Hào Sảng)', description: 'Giọng nam quảng cáo, năng lượng.', type: 'male' },
  { id: 'vi-m7', apiId: 'Puck', name: 'Thanh Sơn (Giảng Viên)', description: 'Giọng nam đĩnh đạc, dễ hiểu.', type: 'male' },
  { id: 'vi-m8', apiId: 'Charon', name: 'Hữu Phước (Thể Thao)', description: 'Giọng bình luận viên bóng đá.', type: 'male' },
  { id: 'vi-m9', apiId: 'Fenrir', name: 'Mạnh Tùng (Podcast)', description: 'Giọng nam sâu sắc cho podcast.', type: 'male' },
  { id: 'vi-m10', apiId: 'Puck', name: 'Gia Huy (Thanh Niên)', description: 'Giọng nam trẻ trung, hiện đại.', type: 'male' },
  { id: 'vi-m11', apiId: 'Charon', name: 'Trọng Hiếu (Kinh Doanh)', description: 'Giọng nam chuyên nghiệp, uy tín.', type: 'male' },
  { id: 'vi-m12', apiId: 'Fenrir', name: 'Quang Thắng (Hài Hước)', description: 'Giọng nam dí dỏm, nhấn nhá.', type: 'male' },
  { id: 'vi-m13', apiId: 'Puck', name: 'Duy Mạnh (Mạnh Mẽ)', description: 'Giọng nam cá tính, quyết liệt.', type: 'male' },
  { id: 'vi-m14', apiId: 'Charon', name: 'Tiến Dũng (Khoa Học)', description: 'Giọng nam đọc tài liệu, chậm rãi.', type: 'male' },
  { id: 'vi-m15', apiId: 'Fenrir', name: 'Bảo Long (Du Lịch)', description: 'Giọng nam cảm hứng, tự do.', type: 'male' },

  // GIỌNG TRẺ EM (10 giọng - Tối ưu Pitch cực chuẩn)
  { id: 'vi-c1', apiId: 'Zephyr', name: 'Bé Bún (Gái Bắc)', description: 'Giọng bé gái miền Bắc hồn nhiên.', type: 'child', pitchAdjust: 8 },
  { id: 'vi-c2', apiId: 'Puck', name: 'Bé Bo (Trai Bắc)', description: 'Giọng bé trai miền Bắc lém lỉnh.', type: 'child', pitchAdjust: 7 },
  { id: 'vi-c3', apiId: 'Kore', name: 'Bé Na (Gái Nam)', description: 'Giọng bé gái miền Nam ngọt ngào.', type: 'child', pitchAdjust: 8 },
  { id: 'vi-c4', apiId: 'Puck', name: 'Bé Tèo (Trai Nam)', description: 'Giọng bé trai miền Nam ngây ngô.', type: 'child', pitchAdjust: 7 },
  { id: 'vi-c5', apiId: 'Zephyr', name: 'Bé Mầm (Gái Trung)', description: 'Giọng bé gái miền Trung đáng yêu.', type: 'child', pitchAdjust: 9 },
  { id: 'vi-c6', apiId: 'Puck', name: 'Bé Sóc (Trai Trung)', description: 'Giọng bé trai miền Trung hoạt bát.', type: 'child', pitchAdjust: 8 },
  { id: 'vi-c7', apiId: 'Kore', name: 'Bé Dâu (Gái Nhỏ)', description: 'Giọng bé gái 4-5 tuổi.', type: 'child', pitchAdjust: 10 },
  { id: 'vi-c8', apiId: 'Puck', name: 'Bé Gấu (Trai Nhỏ)', description: 'Giọng bé trai 4-5 tuổi.', type: 'child', pitchAdjust: 9 },
  { id: 'vi-c9', apiId: 'Zephyr', name: 'Bé Su (Hoạt Hình)', description: 'Giọng nhân vật hoạt hình nhí.', type: 'child', pitchAdjust: 11 },
  { id: 'vi-c10', apiId: 'Puck', name: 'Bé Bi (Kể Chuyện)', description: 'Giọng bé kể chuyện cổ tích.', type: 'child', pitchAdjust: 7.5 },
];

const getVoicesForLanguage = (lang: string): Voice[] => {
  if (lang === 'vi') return VI_VOICES;

  const prefix = `(${lang.toUpperCase()}) `;
  return [
    { id: `${lang}-f1`, apiId: 'Kore', name: `${prefix}Female 1`, description: 'Professional female voice.', type: 'female' },
    { id: `${lang}-f2`, apiId: 'Zephyr', name: `${prefix}Female 2`, description: 'Friendly female voice.', type: 'female' },
    { id: `${lang}-m1`, apiId: 'Charon', name: `${prefix}Male 1`, description: 'Deep male voice.', type: 'male' },
    { id: `${lang}-m2`, apiId: 'Puck', name: `${prefix}Male 2`, description: 'Energetic male voice.', type: 'male' },
    { id: `${lang}-c1`, apiId: 'Zephyr', name: `${prefix}Child 1`, description: 'Child voice.', type: 'child', pitchAdjust: 8 },
  ];
};

type ScenarioPreset = {
  name: string;
  text: string;
  autoEmotion?: boolean;
  autoDialogue?: boolean;
};

const SCENARIOS: ScenarioPreset[] = [
  {
    name: 'Hùng Cường (Mạnh mẽ)',
    text: 'CHÀO MỪNG QUÝ VỊ ĐÃ QUAY TRỞ LẠI! Đây là đấu trường rực lửa nhất năm 2024. Hãy chuẩn bị sẵn sàng cho những màn trình diễn đỉnh cao sắp tới!',
    autoEmotion: true,
    autoDialogue: false,
  },
  {
    name: 'Review Phim',
    text: 'Tập phim hôm nay bắt đầu với một khung cảnh đầy u ám. Nhân vật chính bước ra từ bóng tối, đôi mắt anh ta chứa đầy sự hận thù. Liệu bí mật nào đang chờ đón chúng ta phía trước?',
    autoEmotion: true,
    autoDialogue: false,
  },
  {
    name: 'Kể chuyện bé Bún',
    text: 'Ngày xửa ngày xưa, có một bé thỏ tên là Bún. Bún có bộ lông trắng muốt như bông tuyết và hai cái tai dài lúc nào cũng vểnh lên nghe ngóng...',
    autoEmotion: true,
    autoDialogue: false,
  },
  {
    name: 'Tin tức thể thao',
    text: 'Kết thúc hiệp thi đấu thứ nhất, đội tuyển Việt Nam đang tạm dẫn trước với tỉ số một không. Bàn thắng duy nhất được ghi do công của tiền đạo mang áo số chín.',
    autoEmotion: false,
    autoDialogue: false,
  },
  {
    name: 'Cảm xúc sâu (Miền Nam)',
    text: 'Trời ơi, đậu rồi mọi người ơi, vui muốn xỉu luôn vậy đó! Vậy mà chạy về tới đầu ngõ định khoe với ngoại, nhìn thấy dải băng tang trắng xóa mà cổ họng mình nghẹn đắng lại... Ngoại ơi... Con làm được rồi nè ngoại ơi, sao ngoại hổng chờ con vậy ngoại?!...',
    autoEmotion: true,
    autoDialogue: false,
  },
  {
    name: 'Đối thoại Nam - Nữ',
    text: 'Linh: "Nay anh lãnh lương mà sao mặt buồn hiu vậy? Vui lên coi nào!"\nTuấn: "Linh à... Anh xin lỗi... Chắc tụi mình phải xa nhau thôi em ơi..."\nLinh: "Đồ ngốc này! Dù sướng hay khổ tụi mình cũng cùng nhau gánh vác, anh đừng có đẩy em ra xa nữa được hông..."',
    autoEmotion: true,
    autoDialogue: true,
  },
];

const getScenarioPresetModes = (
  scenario: ScenarioPreset,
): { autoEmotion: boolean; autoDialogue: boolean } => {
  if (typeof scenario.autoEmotion === 'boolean' && typeof scenario.autoDialogue === 'boolean') {
    return {
      autoEmotion: scenario.autoEmotion,
      autoDialogue: scenario.autoDialogue,
    };
  }

  const combined = `${scenario.name}\n${scenario.text}`;
  const speakerMatches = scenario.text.match(/(?:^|\n)\s*[A-ZÀ-Ỹa-zà-ỹ0-9 _-]{1,24}:/g) || [];
  const dashDialogueMatches = scenario.text.match(/(?:^|\n)\s*[-—–]\s+\S/g) || [];
  const isDialogue =
    /hội thoại|đối thoại|kịch bản/i.test(scenario.name) ||
    speakerMatches.length >= 2 ||
    dashDialogueMatches.length >= 2;

  if (isDialogue) {
    return { autoEmotion: true, autoDialogue: true };
  }

  const isNewsOrNotice =
    /tin tức|bản tin|thông báo|thời sự|dự báo/i.test(combined) &&
    !/kể chuyện|truyện|tâm sự|review|diễn cảm/i.test(scenario.name);

  if (isNewsOrNotice) {
    return { autoEmotion: false, autoDialogue: false };
  }

  return { autoEmotion: true, autoDialogue: false };
};

const blobToBase64 = (blob: Blob): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error('Không thể đọc dữ liệu ghi âm.'));
    reader.readAsDataURL(blob);
  });

const formatDuration = (totalSeconds: number): string => {
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
};

const getAudioContextClass = (): typeof AudioContext | undefined => {
  if (typeof window === 'undefined') return undefined;
  return (
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  );
};

const createAudioContext = (preferredSampleRate: number): AudioContext => {
  const AudioCtx = getAudioContextClass();
  if (!AudioCtx) {
    throw new Error('Thiết bị chưa hỗ trợ Web Audio API.');
  }
  try {
    return new AudioCtx({ sampleRate: preferredSampleRate });
  } catch {
    return new AudioCtx();
  }
};

interface BgmSuggestionGroup {
  category: string;
  items: string[];
}

const BGM_SUGGESTION_GROUPS: BgmSuggestionGroup[] = [
  {
    category: 'Tuyên truyền & Y tế',
    items: [
      'nhạc nền phát thanh thông báo nhẹ nhàng, đều nhịp, trang trọng',
      'nhạc sáo trúc quê hương miền Nam êm dịu, ấm áp, chậm rãi',
      'nhạc nền tuyên truyền tươi sáng, phấn khởi, nhịp điệu rộn ràng',
      'nhạc nền thời sự nghiêm túc, trầm ổn, rõ nhịp',
    ],
  },
  {
    category: 'Cảm xúc & Kể chuyện',
    items: [
      'nhạc piano buồn chậm rãi, sâu lắng, da diết',
      'nhạc đàn tranh và sáo trúc quê hương trầm ấm, nhẹ nhàng',
      'nhạc guitar mộc tươi sáng, ấm áp, nhịp nhàng',
      'nhạc ambient thư giãn êm dịu, tiếng mưa nhẹ',
    ],
  },
  {
    category: 'Tin tức & Giải trí',
    items: [
      'nhạc nền tin tức mạnh mẽ, sôi động, tiết tấu nhanh',
      'nhạc nền điện ảnh nhẹ nhàng, có chiều sâu, lôi cuốn',
      'nhạc chuông marimba vui tươi, hồn nhiên, trong trẻo',
    ],
  },
];

const normalizeSearchText = (value: string): string =>
  value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .trim();

export default function App() {
  const [theme, setTheme] = useState<AppTheme>(() => loadSavedTheme());
  const isNeu = theme === 'light-neu';
  const isNavyOrange = theme === 'navy-neumorphism-orange';
  const isCement = theme === 'cement-neumorphism';
  const isEarth = theme === 'earth-grey-high-relief';
  const isCosmicOrange = theme === 'cosmic-orange-neumorphism';
  const isGlass = !isNeu && !isNavyOrange && !isCement && !isEarth && !isCosmicOrange;

  useEffect(() => {
    saveThemePreference(theme);
    applyDocumentTheme(theme);
  }, [theme]);

  const [text, setText] = useState('');
  const [language, setLanguage] = useState('vi');
  const [voiceFilter, setVoiceFilter] = useState<VoiceFilter>('all');
  const [voiceId, setVoiceId] = useState<string>('vi-f1');
  const [speed, setSpeed] = useState(1.0);
  const [pitch, setPitch] = useState(0);
  const [isSSML] = useState(false);
  const [loading, setLoading] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [liveStatus, setLiveStatus] = useState<'idle' | 'connecting' | 'active'>('idle');
  const [liveMuted, setLiveMuted] = useState(false);
  const [liveSeconds, setLiveSeconds] = useState(0);
  const [liveSpeaking, setLiveSpeaking] = useState(false);
  const [liveUserText, setLiveUserText] = useState('');
  const [liveModelText, setLiveModelText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [sharingAudio, setSharingAudio] = useState(false);
  const [saveToast, setSaveToast] = useState<SaveToastData | null>(null);
  const saveToastTimerRef = useRef<number | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [menuInitialTab, setMenuInitialTab] = useState<'clone' | 'apikeys'>('clone');
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyItems, setHistoryItems] = useState<VoiceHistoryRecord[]>([]);

  const dismissSaveToast = useCallback(() => {
    if (saveToastTimerRef.current !== null) {
      window.clearTimeout(saveToastTimerRef.current);
      saveToastTimerRef.current = null;
    }
    setSaveToast(null);
  }, []);

  const showSaveToast = useCallback((toast: Omit<SaveToastData, 'id'>) => {
    if (saveToastTimerRef.current !== null) {
      window.clearTimeout(saveToastTimerRef.current);
      saveToastTimerRef.current = null;
    }
    setSaveToast({ ...toast, id: Date.now() });
    saveToastTimerRef.current = window.setTimeout(() => {
      saveToastTimerRef.current = null;
      setSaveToast(null);
    }, 6500);
  }, []);

  useEffect(() => {
    return () => {
      if (saveToastTimerRef.current !== null) {
        window.clearTimeout(saveToastTimerRef.current);
      }
    };
  }, []);
  const [clonedVoices, setClonedVoices] = useState<ClonedVoiceProfile[]>(() => {
    if (typeof window === 'undefined') return [];
    try {
      const raw = window.localStorage.getItem('giongnoiviet_cloned_voices_v1');
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? (parsed as ClonedVoiceProfile[]) : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      window.localStorage.setItem('giongnoiviet_cloned_voices_v1', JSON.stringify(clonedVoices));
    } catch {
      // Ignore storage quota errors
    }
  }, [clonedVoices]);

  useEffect(() => {
    let cancelled = false;
    listHistoryRecordings()
      .then((items) => {
        if (!cancelled) {
          setHistoryItems(items);
        }
      })
      .catch(console.error);
    return () => {
      cancelled = true;
    };
  }, []);

  const [autoEmotion, setAutoEmotion] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    try {
      return window.localStorage.getItem('giongnoiviet_auto_emotion_v1') === 'true';
    } catch {
      return false;
    }
  });
  const [autoDialogue, setAutoDialogue] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    try {
      return window.localStorage.getItem('giongnoiviet_auto_dialogue_v1') === 'true';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      window.localStorage.setItem('giongnoiviet_auto_emotion_v1', String(autoEmotion));
    } catch {
      // Ignore storage quota errors
    }
  }, [autoEmotion]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      window.localStorage.setItem('giongnoiviet_auto_dialogue_v1', String(autoDialogue));
    } catch {
      // Ignore storage quota errors
    }
  }, [autoDialogue]);

  const [bgmEnabled, setBgmEnabled] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    try {
      return window.localStorage.getItem('giongnoiviet_bgm_enabled_v1') === 'true';
    } catch {
      return false;
    }
  });
  const [bgmDescription, setBgmDescription] = useState<string>(() => {
    if (typeof window === 'undefined') return '';
    try {
      return window.localStorage.getItem('giongnoiviet_bgm_desc_v1') || '';
    } catch {
      return '';
    }
  });
  const [bgmVolume, setBgmVolume] = useState<number>(() => {
    if (typeof window === 'undefined') return 15;
    try {
      const saved = window.localStorage.getItem('giongnoiviet_bgm_volume_v1');
      if (saved === null) return 15;
      const parsed = Number.parseInt(saved, 10);
      return Number.isFinite(parsed) ? Math.max(0, Math.min(100, parsed)) : 15;
    } catch {
      return 15;
    }
  });

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      window.localStorage.setItem('giongnoiviet_bgm_enabled_v1', String(bgmEnabled));
    } catch {
      // Ignore storage quota errors
    }
  }, [bgmEnabled]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      window.localStorage.setItem('giongnoiviet_bgm_desc_v1', bgmDescription);
    } catch {
      // Ignore storage quota errors
    }
  }, [bgmDescription]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      window.localStorage.setItem('giongnoiviet_bgm_volume_v1', String(bgmVolume));
    } catch {
      // Ignore storage quota errors
    }
  }, [bgmVolume]);

  const [bgmDropdownOpen, setBgmDropdownOpen] = useState(false);
  const [bgmFilterActive, setBgmFilterActive] = useState(false);
  const bgmComboboxRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!bgmEnabled) {
      setBgmDropdownOpen(false);
    }
  }, [bgmEnabled]);

  useEffect(() => {
    if (!bgmDropdownOpen) return;

    const handlePointerDownOutside = (event: PointerEvent) => {
      if (bgmComboboxRef.current && !bgmComboboxRef.current.contains(event.target as Node)) {
        setBgmDropdownOpen(false);
      }
    };

    const handleFocusInOutside = (event: FocusEvent) => {
      if (bgmComboboxRef.current && !bgmComboboxRef.current.contains(event.target as Node)) {
        setBgmDropdownOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setBgmDropdownOpen(false);
      }
    };

    document.addEventListener('pointerdown', handlePointerDownOutside);
    document.addEventListener('focusin', handleFocusInOutside);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDownOutside);
      document.removeEventListener('focusin', handleFocusInOutside);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [bgmDropdownOpen]);

  const filteredBgmGroups = useMemo(() => {
    const query = normalizeSearchText(bgmDescription);
    if (!bgmFilterActive || !query) {
      return BGM_SUGGESTION_GROUPS;
    }
    return BGM_SUGGESTION_GROUPS.map((group) => {
      const groupMatched = normalizeSearchText(group.category).includes(query);
      const matchedItems = groupMatched
        ? group.items
        : group.items.filter((item) => normalizeSearchText(item).includes(query));
      return {
        category: group.category,
        items: matchedItems,
      };
    }).filter((group) => group.items.length > 0);
  }, [bgmDescription, bgmFilterActive]);

  const handleSelectScenario = useCallback((scenario: ScenarioPreset) => {
    const { autoEmotion: nextEmotion, autoDialogue: nextDialogue } = getScenarioPresetModes(scenario);
    setText(scenario.text);
    setAutoEmotion(nextEmotion);
    setAutoDialogue(nextDialogue);
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem('giongnoiviet_auto_emotion_v1', String(nextEmotion));
        window.localStorage.setItem('giongnoiviet_auto_dialogue_v1', String(nextDialogue));
      } catch {
        // Ignore storage quota errors
      }
    }
  }, []);

  const [updateInfo, setUpdateInfo] = useState<ReleaseUpdateInfo | null>(null);
  const [updateModalOpen, setUpdateModalOpen] = useState(false);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [updateCheckNotice, setUpdateCheckNotice] = useState<{ ok: boolean; text: string } | null>(
    null
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const controller = new AbortController();

    void (async () => {
      const result = await checkForAppUpdate({ signal: controller.signal });
      if (controller.signal.aborted) return;

      if (result.status === 'update-available') {
        let dismissedTag: string | null = null;
        try {
          dismissedTag = window.sessionStorage.getItem(DISMISSED_UPDATE_TAG_STORAGE_KEY);
        } catch {
          dismissedTag = null;
        }
        if (dismissedTag !== result.update.tagName) {
          setUpdateInfo(result.update);
          setUpdateModalOpen(true);
        }
      }
    })();

    return () => {
      controller.abort();
    };
  }, []);

  const handleCheckForUpdate = useCallback(async () => {
    if (checkingUpdate) return;
    setCheckingUpdate(true);
    setUpdateCheckNotice(null);

    try {
      const result = await checkForAppUpdate({ diagnose: true });
      if (result.status === 'update-available') {
        setUpdateInfo(result.update);
        setUpdateModalOpen(true);
        setUpdateCheckNotice({
          ok: true,
          text: `Đã tìm thấy bản cập nhật mới v${result.update.latestVersion}.`,
        });
      } else if (result.status === 'up-to-date') {
        setUpdateCheckNotice({
          ok: true,
          text: `Bạn đang dùng phiên bản mới nhất (v${APP_VERSION}).`,
        });
      } else if (result.status === 'no-release') {
        setUpdateCheckNotice({
          ok: false,
          text: result.message,
        });
      } else {
        setUpdateCheckNotice({
          ok: false,
          text: result.message,
        });
      }
    } finally {
      setCheckingUpdate(false);
    }
  }, [checkingUpdate]);

  const handleDismissUpdateModal = useCallback(() => {
    setUpdateModalOpen(false);
    if (updateInfo?.tagName && typeof window !== 'undefined') {
      try {
        window.sessionStorage.setItem(DISMISSED_UPDATE_TAG_STORAGE_KEY, updateInfo.tagName);
      } catch {
        // Ignore storage errors
      }
    }
  }, [updateInfo]);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioBlobRef = useRef<Blob | null>(null);
  const audioCreatedAtRef = useRef<number>(Date.now());
  const audioDurationRef = useRef<number | null>(null);
  const audioSourceTextRef = useRef<string>('');
  const audioIsSSMLRef = useRef<boolean>(false);
  const srtContentRef = useRef<string>('');
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);

  const liveSessionRef = useRef<DirectLiveSessionHandle | null>(null);
  const liveCancelledRef = useRef<boolean>(false);
  const liveStreamRef = useRef<MediaStream | null>(null);
  const liveInputCtxRef = useRef<AudioContext | null>(null);
  const liveOutputCtxRef = useRef<AudioContext | null>(null);
  const liveProcessorRef = useRef<ScriptProcessorNode | null>(null);
  const liveSourceRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const liveZeroGainRef = useRef<GainNode | null>(null);
  const liveNextStartTimeRef = useRef<number>(0);
  const liveActiveSourcesRef = useRef<AudioBufferSourceNode[]>([]);
  const liveTimerRef = useRef<number | null>(null);
  const liveMutedRef = useRef<boolean>(false);
  const liveTurnDoneRef = useRef<boolean>(false);

  useEffect(() => {
    liveMutedRef.current = liveMuted;
  }, [liveMuted]);

  useEffect(() => {
    return () => {
      if (audioUrl) {
        URL.revokeObjectURL(audioUrl);
      }
    };
  }, [audioUrl]);

  const stopQueuedLivePlayback = useCallback(() => {
    for (const src of liveActiveSourcesRef.current) {
      try {
        src.stop();
      } catch {
        // Ignore already stopped buffer source
      }
    }
    liveActiveSourcesRef.current = [];
    liveNextStartTimeRef.current = 0;
    setLiveSpeaking(false);
  }, []);

  const stopLiveSession = useCallback(() => {
    if (liveTimerRef.current !== null) {
      window.clearInterval(liveTimerRef.current);
      liveTimerRef.current = null;
    }

    stopQueuedLivePlayback();

    if (liveProcessorRef.current) {
      liveProcessorRef.current.onaudioprocess = null;
      try {
        liveProcessorRef.current.disconnect();
      } catch {
        // Ignore disconnect error
      }
      liveProcessorRef.current = null;
    }

    if (liveSourceRef.current) {
      try {
        liveSourceRef.current.disconnect();
      } catch {
        // Ignore disconnect error
      }
      liveSourceRef.current = null;
    }

    if (liveZeroGainRef.current) {
      try {
        liveZeroGainRef.current.disconnect();
      } catch {
        // Ignore disconnect error
      }
      liveZeroGainRef.current = null;
    }

    liveStreamRef.current?.getTracks().forEach((track) => track.stop());
    liveStreamRef.current = null;

    if (liveInputCtxRef.current) {
      liveInputCtxRef.current.close().catch(() => {});
      liveInputCtxRef.current = null;
    }

    if (liveOutputCtxRef.current) {
      liveOutputCtxRef.current.close().catch(() => {});
      liveOutputCtxRef.current = null;
    }

    liveCancelledRef.current = true;
    if (liveSessionRef.current) {
      const activeSession = liveSessionRef.current;
      liveSessionRef.current = null;
      activeSession.close();
    }

    setLiveStatus('idle');
    setLiveMuted(false);
    setLiveSeconds(0);
    setLiveSpeaking(false);
  }, [stopQueuedLivePlayback]);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearInterval(timerRef.current);
      }
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        mediaRecorderRef.current.stop();
      }
      mediaStreamRef.current?.getTracks().forEach((track) => track.stop());
      stopLiveSession();
    };
  }, [stopLiveSession]);

  const currentVoices = useMemo(() => getVoicesForLanguage(language), [language]);
  const filteredVoices = useMemo(
    () =>
      voiceFilter === 'all'
        ? currentVoices
        : currentVoices.filter((v) => v.type === voiceFilter),
    [currentVoices, voiceFilter]
  );

  const selectedClonedVoice = useMemo(
    () => clonedVoices.find((v) => v.id === voiceId) || null,
    [clonedVoices, voiceId]
  );

  const selectedVoice = useMemo(() => {
    if (selectedClonedVoice) {
      return {
        id: selectedClonedVoice.id,
        apiId: selectedClonedVoice.apiId,
        name: selectedClonedVoice.name,
        description: `Bản sao giọng nói của bạn · ${selectedClonedVoice.summaryVi}`,
        type: 'special' as const,
        pitchAdjust: selectedClonedVoice.pitchOffset,
      };
    }
    return (
      filteredVoices.find((v) => v.id === voiceId) ||
      currentVoices.find((v) => v.id === voiceId) ||
      filteredVoices[0] ||
      currentVoices[0]
    );
  }, [selectedClonedVoice, voiceId, filteredVoices, currentVoices]);

  const handleFilterChange = (nextFilter: VoiceFilter) => {
    setVoiceFilter(nextFilter);
    if (selectedClonedVoice && nextFilter === 'all') return;
    const nextList =
      nextFilter === 'all'
        ? currentVoices
        : currentVoices.filter((v) => v.type === nextFilter);
    if (nextList.length > 0 && !nextList.some((v) => v.id === voiceId)) {
      setVoiceId(nextList[0].id);
    }
  };

  const handleSaveClonedVoice = useCallback(
    (newVoice: ClonedVoiceProfile, sampleTranscript?: string) => {
      setClonedVoices((prev) => [newVoice, ...prev]);
      setVoiceFilter('all');
      setVoiceId(newVoice.id);
      setText((prev) => (prev.trim() ? prev : sampleTranscript || prev));
    },
    []
  );

  const handleSelectClonedVoice = useCallback((voice: ClonedVoiceProfile) => {
    setVoiceFilter('all');
    setVoiceId(voice.id);
  }, []);

  const handleDeleteClonedVoice = useCallback(
    (id: string) => {
      setClonedVoices((prev) => prev.filter((v) => v.id !== id));
      if (voiceId === id) {
        setVoiceId(currentVoices[0]?.id || 'vi-f1');
      }
    },
    [voiceId, currentVoices]
  );

  const handleReuseHistoryText = useCallback((savedText: string) => {
    setText(savedText);
    setError(null);
  }, []);

  const handleDeleteHistoryItem = useCallback(async (id: string) => {
    try {
      const updated = await deleteHistoryRecording(id);
      setHistoryItems(updated);
    } catch (err) {
      console.error(err);
    }
  }, []);

  const handleClearAllHistory = useCallback(async () => {
    try {
      await clearHistoryRecordings();
      setHistoryItems([]);
    } catch (err) {
      console.error(err);
    }
  }, []);

  const handleSynthesize = useCallback(async () => {
    if (!text.trim()) {
      setError('Vui lòng nhập văn bản cần chuyển đổi.');
      return;
    }

    setError(null);
    setLoading(true);
    audioBlobRef.current = null;
    audioDurationRef.current = null;
    audioSourceTextRef.current = '';
    audioIsSSMLRef.current = false;
    srtContentRef.current = '';
    setAudioUrl(null);

    try {
      let finalPitch = pitch;
      let finalSpeed = speed;

      if (selectedClonedVoice) {
        finalPitch = selectedClonedVoice.pitchOffset + pitch;
        finalSpeed = speed * selectedClonedVoice.speakingRate;
      } else if (selectedVoice.type === 'child') {
        finalPitch = (selectedVoice.pitchAdjust || 8) + pitch * 0.5;
        finalSpeed = speed * 1.08;
      }

      const base64Audio = await generateSpeech({
        text,
        voiceId: selectedVoice.apiId,
        speed: isSSML ? 1.0 : finalSpeed,
        pitch: isSSML ? 0 : finalPitch,
        isSSML,
        customStyle: selectedClonedVoice?.stylePrompt,
        useVoiceDesign: Boolean(selectedClonedVoice),
        voiceName: selectedVoice.name,
        voiceDescription: selectedVoice.description,
        voiceType: selectedVoice.type,
        voiceRegion: selectedClonedVoice?.region,
        language,
        autoEmotion,
        autoDialogue,
        rawSpeed: speed,
        rawPitch: pitch,
        availableVoices: autoDialogue ? currentVoices : undefined,
      });
      let wavBlob = createWavBlob(base64Audio);
      if (bgmEnabled) {
        wavBlob = await mixSpeechWithBackgroundMusic(wavBlob, {
          description: bgmDescription,
          speechText: text,
          volumePercent: bgmVolume,
        });
      }

      audioBlobRef.current = wavBlob;
      audioCreatedAtRef.current = Date.now();
      audioSourceTextRef.current = text;
      audioIsSSMLRef.current = isSSML;
      const durationSec = await getWavDurationSeconds(wavBlob);
      const generatedSrt =
        durationSec > 0 ? generateSrtContent(text, durationSec, { isSSML }) : '';
      if (durationSec > 0) {
        audioDurationRef.current = durationSec;
        srtContentRef.current = generatedSrt;
      }
      const url = URL.createObjectURL(wavBlob);
      setAudioUrl(url);

      const baseModeLabel = autoDialogue
        ? 'Đối thoại Nam - Nữ'
        : autoEmotion
          ? 'Cảm xúc sâu'
          : 'Nhanh';
      const modeLabel = bgmEnabled ? `${baseModeLabel} + Nhạc nền` : baseModeLabel;

      wavBlob
        .arrayBuffer()
        .then((audioBuffer) =>
          saveHistoryRecording({
            text,
            voiceName: selectedVoice.name,
            modeLabel,
            language,
            audioBuffer,
            mimeType: 'audio/wav',
            srtContent: generatedSrt || undefined,
          })
        )
        .then((updated) => {
          setHistoryItems(updated);
        })
        .catch(console.error);

      setTimeout(() => {
        audioRef.current?.play().catch(console.error);
      }, 100);
    } catch (e: unknown) {
      console.error(e);
      const errMsg = e instanceof Error ? e.message : 'Đã có lỗi xảy ra khi tạo giọng nói.';
      setError(errMsg);
    } finally {
      setLoading(false);
    }
  }, [
    text,
    selectedVoice,
    selectedClonedVoice,
    speed,
    pitch,
    isSSML,
    language,
    autoEmotion,
    autoDialogue,
    currentVoices,
    bgmEnabled,
    bgmDescription,
    bgmVolume,
  ]);

  const handleDownload = useCallback(async () => {
    if (!audioUrl) return;
    const fileName = formatAudioFileName(audioCreatedAtRef.current);
    let blob = audioBlobRef.current;

    setError(null);
    try {
      if (!blob) {
        const res = await fetch(audioUrl);
        blob = await res.blob();
        audioBlobRef.current = blob;
      }

      const result = await downloadWavBlob(blob, fileName);
      showSaveToast({
        message: result.savedNative
          ? 'Đã lưu thành công vào thư mục Download/GNV/'
          : `Đã tải file ${result.fileName}`,
        subMessage: result.savedNative ? result.fileName : undefined,
        onOpen: result.savedNative
          ? () => {
              openSavedNativeFile(result).catch((err: unknown) => {
                showSaveToast({
                  message: err instanceof Error ? err.message : 'Không thể mở tệp vừa lưu.',
                  isError: true,
                });
              });
            }
          : undefined,
        onShare: () => {
          shareWavBlob(blob!, result.fileName).catch((err: unknown) => {
            showSaveToast({
              message: err instanceof Error ? err.message : 'Không thể chia sẻ file âm thanh.',
              isError: true,
            });
          });
        },
      });
    } catch (err: unknown) {
      const errMsg =
        err instanceof Error ? err.message : 'Không thể lưu file WAV vào máy.';
      setError(errMsg);
      showSaveToast({ message: errMsg, isError: true });
    }
  }, [audioUrl, showSaveToast]);

  const handleDownloadSrt = useCallback(async () => {
    if (!audioUrl) return;
    const sourceText = audioSourceTextRef.current || text;
    if (!sourceText.trim()) return;

    setError(null);
    try {
      let srt = srtContentRef.current;
      if (!srt) {
        let durationSec = audioDurationRef.current || 0;
        if (durationSec <= 0 && audioRef.current && Number.isFinite(audioRef.current.duration) && audioRef.current.duration > 0) {
          durationSec = audioRef.current.duration;
        } else if (durationSec <= 0 && audioBlobRef.current) {
          durationSec = await getWavDurationSeconds(audioBlobRef.current);
        }
        if (durationSec > 0) {
          audioDurationRef.current = durationSec;
        }
        srt = generateSrtContent(sourceText, durationSec, { isSSML: audioIsSSMLRef.current });
        srtContentRef.current = srt;
      }

      if (!srt) {
        setError('Không có nội dung văn bản để xuất phụ đề.');
        return;
      }

      const fileName = formatSrtFileName(audioCreatedAtRef.current);
      const result = await downloadSrtFile(srt, fileName);
      showSaveToast({
        message: result.savedNative
          ? 'Đã lưu thành công vào thư mục Download/GNV/'
          : `Đã tải phụ đề ${result.fileName}`,
        subMessage: result.savedNative ? result.fileName : undefined,
        onOpen: result.savedNative
          ? () => {
              openSavedNativeFile(result).catch((err: unknown) => {
                showSaveToast({
                  message: err instanceof Error ? err.message : 'Không thể mở tệp phụ đề vừa lưu.',
                  isError: true,
                });
              });
            }
          : undefined,
        onShare: () => {
          shareSrtContent(srt, result.fileName).catch((err: unknown) => {
            showSaveToast({
              message: err instanceof Error ? err.message : 'Không thể chia sẻ file phụ đề.',
              isError: true,
            });
          });
        },
      });
    } catch (err: unknown) {
      const errMsg =
        err instanceof Error ? err.message : 'Không thể lưu file phụ đề SRT vào máy.';
      setError(errMsg);
      showSaveToast({ message: errMsg, isError: true });
    }
  }, [audioUrl, text, showSaveToast]);

  const handleShareAudio = useCallback(async () => {
    if (!audioUrl || sharingAudio) return;
    const fileName = formatAudioFileName(audioCreatedAtRef.current);
    let blob = audioBlobRef.current;

    setSharingAudio(true);
    setError(null);
    try {
      if (!blob) {
        const res = await fetch(audioUrl);
        blob = await res.blob();
        audioBlobRef.current = blob;
      }
      await shareWavBlob(blob, fileName);
    } catch (err: unknown) {
      console.error(err);
      const errMsg = err instanceof Error ? err.message : 'Không thể chia sẻ file âm thanh.';
      setError(errMsg);
    } finally {
      setSharingAudio(false);
    }
  }, [audioUrl, sharingAudio]);

  const stopRecordingCleanup = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    mediaStreamRef.current?.getTracks().forEach((track) => track.stop());
    mediaStreamRef.current = null;
  }, []);

  const handleToggleMic = useCallback(async () => {
    if (transcribing) return;

    if (isRecording) {
      setIsRecording(false);
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        mediaRecorderRef.current.stop();
      }
      return;
    }

    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setError('Trình duyệt của bạn chưa hỗ trợ ghi âm từ micro.');
      return;
    }

    setError(null);

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;

      const preferredTypes = [
        'audio/webm;codecs=opus',
        'audio/webm',
        'audio/ogg;codecs=opus',
        'audio/mp4',
        'audio/aac',
      ];
      const supportedType =
        typeof MediaRecorder.isTypeSupported === 'function'
          ? preferredTypes.find((t) => MediaRecorder.isTypeSupported(t))
          : undefined;
      const recorder = supportedType
        ? new MediaRecorder(stream, { mimeType: supportedType })
        : new MediaRecorder(stream);

      mediaRecorderRef.current = recorder;
      audioChunksRef.current = [];

      recorder.ondataavailable = (event: BlobEvent) => {
        if (event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };

      recorder.onstop = async () => {
        stopRecordingCleanup();
        const mimeType = recorder.mimeType || 'audio/webm';
        const audioBlob = new Blob(audioChunksRef.current, { type: mimeType });
        audioChunksRef.current = [];

        if (audioBlob.size === 0) {
          setError('Không thu được âm thanh. Vui lòng thử nói lại.');
          return;
        }

        setTranscribing(true);
        try {
          const audioBase64 = await blobToBase64(audioBlob);
          const recognized = await transcribeSpeech({
            audioBase64,
            mimeType,
            language,
          });

          if (!recognized) {
            setError('Không nhận diện được lời nói trong đoạn ghi âm.');
            return;
          }

          setText((prev) => (prev.trim() ? `${prev.trimEnd()} ${recognized}` : recognized));
        } catch (err: unknown) {
          console.error(err);
          const msg =
            err instanceof Error ? err.message : 'Đã có lỗi khi nhận diện giọng nói.';
          setError(msg);
        } finally {
          setTranscribing(false);
        }
      };

      recorder.onerror = () => {
        stopRecordingCleanup();
        setIsRecording(false);
        setError('Đã xảy ra lỗi khi ghi âm từ micro.');
      };

      setRecordingSeconds(0);
      setIsRecording(true);
      recorder.start();

      timerRef.current = window.setInterval(() => {
        setRecordingSeconds((prev) => prev + 1);
      }, 1000);
    } catch (err: unknown) {
      stopRecordingCleanup();
      setIsRecording(false);
      const errName = (err as { name?: string } | undefined)?.name;
      if (errName === 'NotAllowedError' || errName === 'PermissionDeniedError') {
        setError('Vui lòng cấp quyền truy cập micro để nhập liệu bằng giọng nói.');
      } else if (errName === 'NotFoundError') {
        setError('Không tìm thấy thiết bị micro trên máy của bạn.');
      } else {
        setError('Không thể khởi động micro. Vui lòng kiểm tra lại thiết bị.');
      }
    }
  }, [isRecording, transcribing, language, stopRecordingCleanup]);

  const playLivePcmChunk = useCallback((base64Pcm: string) => {
    const ctx = liveOutputCtxRef.current;
    if (!ctx) return;

    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }

    const float32 = decodePcm24kToFloat32(base64Pcm);
    if (float32.length === 0) return;

    const buffer = ctx.createBuffer(1, float32.length, 24000);
    buffer.getChannelData(0).set(float32);

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(ctx.destination);

    const startTime = Math.max(ctx.currentTime, liveNextStartTimeRef.current);
    source.start(startTime);
    liveNextStartTimeRef.current = startTime + buffer.duration;
    liveActiveSourcesRef.current.push(source);
    setLiveSpeaking(true);

    source.onended = () => {
      liveActiveSourcesRef.current = liveActiveSourcesRef.current.filter((s) => s !== source);
      if (liveActiveSourcesRef.current.length === 0) {
        setLiveSpeaking(false);
      }
    };
  }, []);

  const handleToggleLive = useCallback(async () => {
    if (liveStatus !== 'idle') {
      stopLiveSession();
      return;
    }

    if (isRecording || transcribing) {
      setError('Vui lòng dừng ghi âm nhập văn bản trước khi gọi AI Live.');
      return;
    }

    if (!hasConfiguredApiKeys()) {
      setError(
        'Chưa có Gemini API Key nào được lưu. Vui lòng mở Menu (☰) > Quản lý API Key để dán 1 hoặc nhiều key.'
      );
      return;
    }

    if (!navigator.mediaDevices?.getUserMedia || !getAudioContextClass()) {
      setError('Trình duyệt của bạn chưa hỗ trợ trò chuyện âm thanh trực tiếp.');
      return;
    }

    setError(null);
    setLiveUserText('');
    setLiveModelText('');
    setLiveMuted(false);
    liveMutedRef.current = false;
    liveTurnDoneRef.current = false;
    liveCancelledRef.current = false;
    setLiveSeconds(0);
    setLiveStatus('connecting');

    try {
      // Create & resume AudioContexts synchronously during user click gesture
      // so mobile browsers (iOS Safari / Android Chrome) allow audio output.
      const inputCtx = createAudioContext(16000);
      const outputCtx = createAudioContext(24000);
      liveInputCtxRef.current = inputCtx;
      liveOutputCtxRef.current = outputCtx;
      void inputCtx.resume().catch(() => {});
      void outputCtx.resume().catch(() => {});

      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      if (liveCancelledRef.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      liveStreamRef.current = stream;

      await inputCtx.resume();
      await outputCtx.resume();

      let micWired = false;
      let liveReady = false;
      let liveErrorReported = false;
      const wireMicrophone = () => {
        if (micWired || !liveInputCtxRef.current || !liveStreamRef.current) return;
        micWired = true;

        const source = inputCtx.createMediaStreamSource(stream);
        const processor = inputCtx.createScriptProcessor(4096, 1, 1);
        const zeroGain = inputCtx.createGain();
        zeroGain.gain.value = 0;

        liveSourceRef.current = source;
        liveProcessorRef.current = processor;
        liveZeroGainRef.current = zeroGain;

        source.connect(processor);
        processor.connect(zeroGain);
        zeroGain.connect(inputCtx.destination);

        processor.onaudioprocess = (event) => {
          if (liveMutedRef.current) return;
          const activeSession = liveSessionRef.current;
          if (!activeSession) return;

          const inputData = event.inputBuffer.getChannelData(0);
          const base64Pcm = float32To16kPcmBase64(inputData, inputCtx.sampleRate);
          activeSession.sendAudio(base64Pcm);
        };
      };

      const sessionHandle = await startDirectLiveSession({
        voiceId: selectedVoice.apiId || 'Zephyr',
        callbacks: {
          onReady: () => {
            if (liveCancelledRef.current) return;
            liveReady = true;
            setLiveStatus('active');
            wireMicrophone();
            if (liveTimerRef.current === null) {
              liveTimerRef.current = window.setInterval(() => {
                setLiveSeconds((prev) => prev + 1);
              }, 1000);
            }
          },
          onInputTranscript: (textChunk) => {
            if (liveTurnDoneRef.current) {
              liveTurnDoneRef.current = false;
              setLiveUserText(textChunk);
              setLiveModelText('');
            } else {
              setLiveUserText((prev) => (prev ? `${prev} ${textChunk}` : textChunk));
            }
          },
          onOutputTranscript: (outChunk) => {
            if (liveTurnDoneRef.current) {
              liveTurnDoneRef.current = false;
              setLiveModelText(outChunk);
            } else {
              setLiveModelText((prev) => (prev ? `${prev}${outChunk}` : outChunk));
            }
          },
          onInterrupted: () => {
            stopQueuedLivePlayback();
          },
          onAudio: (base64Pcm) => {
            playLivePcmChunk(base64Pcm);
          },
          onTurnComplete: () => {
            liveTurnDoneRef.current = true;
          },
          onError: (msg) => {
            if (liveErrorReported) return;
            liveErrorReported = true;
            setError(msg);
            stopLiveSession();
          },
          onClose: () => {
            const wasCancelled = liveCancelledRef.current;
            const closedBeforeReady = !liveReady && !liveErrorReported && !wasCancelled;
            stopLiveSession();
            if (closedBeforeReady) {
              liveErrorReported = true;
              setError('Không thể duy trì kết nối AI Live. Vui lòng kiểm tra lại API Key hoặc mạng.');
            }
          },
        },
      });

      if (liveCancelledRef.current) {
        sessionHandle.close();
        return;
      }
      liveSessionRef.current = sessionHandle;
    } catch (err: unknown) {
      stopLiveSession();
      const errName = (err as { name?: string } | undefined)?.name;
      if (errName === 'NotAllowedError' || errName === 'PermissionDeniedError') {
        setError('Vui lòng cấp quyền micro để trò chuyện rảnh tay với AI Live.');
      } else if (errName === 'NotFoundError') {
        setError('Không tìm thấy thiết bị micro trên máy của bạn.');
      } else if (err instanceof Error && err.message) {
        setError(err.message);
      } else {
        setError('Không thể khởi tạo phiên AI Live. Vui lòng thử lại.');
      }
    }
  }, [
    liveStatus,
    isRecording,
    transcribing,
    selectedVoice.apiId,
    stopLiveSession,
    stopQueuedLivePlayback,
    playLivePcmChunk,
  ]);

  const handleToggleLiveMute = useCallback(() => {
    setLiveMuted((prev) => {
      const next = !prev;
      liveMutedRef.current = next;
      return next;
    });
  }, []);

  const handleLanguageChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const newLang = e.target.value;
    setLanguage(newLang);
    setVoiceFilter('all');
    const voices = getVoicesForLanguage(newLang);
    setVoiceId(voices[0].id);
  };

  return (
    <ThemeContext.Provider value={theme}>
      <div
        className={
            isNeu
              ? 'relative min-h-screen overflow-x-hidden bg-[#E6ECF5] text-[#1E293B] font-sans [color-scheme:light]'
              : isNavyOrange
                ? 'relative min-h-screen overflow-x-hidden bg-[#0F172A] text-[#F8FAFC] font-sans [color-scheme:dark]'
                : isCement
                  ? 'relative min-h-screen overflow-x-hidden bg-[#B0B7C0] text-[#7C2D12] font-sans [color-scheme:light]'
                  : isEarth
                    ? 'relative min-h-screen overflow-x-hidden bg-[#58544E] text-[#FFFBEB] font-sans font-semibold [color-scheme:dark]'
                    : isCosmicOrange
                      ? 'relative min-h-screen overflow-x-hidden bg-[#8F3814] [background-image:linear-gradient(145deg,#B85226_0%,#963D17_50%,#742C0E_100%)] text-[#FFFDF9] font-sans font-semibold [color-scheme:dark]'
                      : 'relative min-h-screen overflow-x-hidden bg-[#050814] text-slate-100 font-sans [color-scheme:dark]'
        }
      >
        {/* Fluid Refractive Caustic Backdrop for Liquid Glass (Dark Default Only) */}
        {isGlass && (
          <div className="pointer-events-none fixed inset-0 overflow-hidden" aria-hidden="true">
            <div className="absolute -top-44 -left-32 h-[560px] w-[560px] rounded-full bg-cyan-400/25 blur-[130px] animate-liquid-a motion-reduce:animate-none" />
            <div className="absolute top-[12%] right-[-10%] h-[620px] w-[620px] rounded-full bg-indigo-500/25 blur-[145px] animate-liquid-b motion-reduce:animate-none" />
            <div className="absolute bottom-[-18%] left-[22%] h-[540px] w-[540px] rounded-full bg-sky-400/20 blur-[140px] animate-liquid-a motion-reduce:animate-none" />
            <div className="absolute top-[48%] left-[8%] h-[360px] w-[360px] rounded-full bg-teal-300/15 blur-[120px] animate-liquid-b motion-reduce:animate-none" />
          </div>
        )}

        <div className="relative z-10 mx-auto max-w-7xl px-4 pt-[max(2rem,env(safe-area-inset-top))] pb-[max(2rem,env(safe-area-inset-bottom))] sm:px-6 lg:px-8 space-y-6">
          {/* Compact Header with Enlarged Icon & 3-Line Menu */}
          <header
            className={
              isNeu
                ? 'relative overflow-hidden rounded-[24px] border border-white/60 bg-[#E6ECF5] px-3.5 py-3 sm:px-6 sm:py-4 shadow-[8px_8px_16px_#c8d0e0,-8px_-8px_16px_#ffffff] flex items-center justify-between gap-2.5 sm:gap-4'
                : isNavyOrange
                  ? 'relative overflow-hidden rounded-[24px] border border-[rgba(249,115,22,0.65)] bg-[#162447] px-3.5 py-3 sm:px-6 sm:py-4 shadow-[7px_7px_14px_#091022,-5px_-5px_12px_#1f3363,0_0_12px_rgba(249,115,22,0.15)] flex items-center justify-between gap-2.5 sm:gap-4'
                  : isCement
                    ? 'relative overflow-hidden rounded-[24px] border border-[rgba(234,88,12,0.65)] bg-[#B0B7C0] px-3.5 py-3 sm:px-6 sm:py-4 shadow-[7px_7px_14px_#8d939a,-7px_-7px_14px_#dce4ee] flex items-center justify-between gap-2.5 sm:gap-4'
                    : isEarth
                      ? 'relative overflow-hidden rounded-[24px] border border-[rgba(249,115,22,0.75)] bg-[#635E57] px-3.5 py-3 sm:px-6 sm:py-4 shadow-[10px_10px_20px_#383531,-6px_-6px_14px_#7e7870,0_0_10px_rgba(249,115,22,0.18)] flex items-center justify-between gap-2.5 sm:gap-4'
                      : isCosmicOrange
                        ? 'relative overflow-hidden rounded-[26px] border border-[rgba(254,215,170,0.45)] bg-[#A6471E] px-3.5 py-3 sm:px-6 sm:py-4 shadow-[9px_9px_18px_#66250b,-6px_-6px_14px_#cf6233] flex items-center justify-between gap-2.5 sm:gap-4'
                        : 'relative overflow-hidden rounded-[28px] border border-t-white/45 border-l-white/25 border-r-white/15 border-b-white/10 bg-gradient-to-br from-white/[0.14] via-white/[0.06] to-white/[0.02] backdrop-blur-3xl backdrop-saturate-150 px-3.5 py-3 sm:px-6 sm:py-4 shadow-[inset_0_1.5px_1px_rgba(255,255,255,0.42),0_20px_50px_-15px_rgba(0,0,0,0.6)] flex items-center justify-between gap-2.5 sm:gap-4'
            }
          >
            {isGlass && (
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-10 top-0 h-px bg-gradient-to-r from-transparent via-white/75 to-transparent"
              />
            )}
            <div className="flex items-center gap-2.5 sm:gap-5 min-w-0">
              <div
                className={
                  isNeu
                    ? 'rounded-[20px] sm:rounded-[24px] border border-white/80 bg-[#E6ECF5] p-1 sm:p-1.5 shadow-[5px_5px_10px_#c8d0e0,-5px_-5px_10px_#ffffff] shrink-0'
                    : isNavyOrange
                      ? 'rounded-[20px] sm:rounded-[24px] border border-[rgba(249,115,22,0.65)] bg-[#111C35] p-1 sm:p-1.5 shadow-[4px_4px_10px_#091022,-3px_-3px_8px_#1f3363,0_0_12px_rgba(249,115,22,0.18)] shrink-0'
                      : isCement
                        ? 'rounded-[20px] sm:rounded-[24px] border border-[rgba(234,88,12,0.65)] bg-[#B0B7C0] p-1 sm:p-1.5 shadow-[5px_5px_10px_#8d939a,-5px_-5px_10px_#dce4ee] shrink-0'
                        : isEarth
                          ? 'rounded-[20px] sm:rounded-[24px] border border-[rgba(249,115,22,0.75)] bg-[#4E4A44] p-1 sm:p-1.5 shadow-[inset_4px_4px_8px_#383531,inset_-3px_-3px_7px_#7e7870,0_0_10px_rgba(249,115,22,0.18)] shrink-0'
                          : isCosmicOrange
                            ? 'rounded-[20px] sm:rounded-[24px] border border-[rgba(254,215,170,0.45)] bg-[#873512] p-1 sm:p-1.5 shadow-[inset_4px_4px_8px_#66250b,inset_-3px_-3px_7px_#cf6233] shrink-0'
                            : 'rounded-[20px] sm:rounded-[24px] border border-t-white/55 border-white/25 bg-white/10 p-1 sm:p-1.5 shadow-[0_14px_34px_rgba(14,165,233,0.42)] shrink-0'
                }
              >
                <img
                  src="./app-icon.png"
                  alt="Biểu tượng ứng dụng GIỌNG NÓI VIỆT"
                  className="h-14 w-14 sm:h-24 sm:w-24 rounded-[16px] sm:rounded-[18px] object-cover"
                />
              </div>
              <h1
                className={
                  isNeu
                    ? 'text-[17px] sm:text-4xl font-extrabold tracking-tight text-[#1E293B] leading-tight truncate'
                    : isNavyOrange
                      ? 'text-[17px] sm:text-4xl font-extrabold tracking-tight text-[#F8FAFC] leading-tight truncate'
                      : isCement
                        ? 'text-[17px] sm:text-4xl font-extrabold tracking-tight text-[#EA580C] leading-tight truncate'
                        : isEarth
                          ? 'text-[17px] sm:text-4xl font-extrabold tracking-tight text-[#FFFBEB] leading-tight truncate'
                          : isCosmicOrange
                            ? 'text-[17px] sm:text-4xl font-extrabold tracking-tight text-[#FFFDF9] leading-tight truncate'
                            : 'text-[17px] sm:text-4xl font-extrabold tracking-tight text-white drop-shadow-[0_2px_14px_rgba(0,0,0,0.35)] leading-tight truncate'
                }
              >
                GIỌNG NÓI VIỆT
              </h1>
            </div>

            <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => setHistoryOpen(true)}
                aria-label={`Mở lịch sử bản thu (${historyItems.length} bản thu)`}
                aria-expanded={historyOpen}
                className={
                  isNeu
                    ? 'relative inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-[18px] border border-white/70 bg-[#E6ECF5] px-2.5 py-2 sm:px-3.5 sm:py-2.5 text-xs sm:text-sm font-semibold text-[#1E293B] shadow-[5px_5px_10px_#c8d0e0,-5px_-5px_10px_#ffffff] hover:shadow-[3px_3px_6px_#c8d0e0,-3px_-3px_6px_#ffffff] active:shadow-[inset_3px_3px_6px_#c8d0e0,inset_-3px_-3px_6px_#ffffff] transition-all whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2456D3]/50'
                    : isNavyOrange
                      ? 'relative inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-[18px] border border-[rgba(249,115,22,0.65)] bg-[#162447] px-2.5 py-2 sm:px-3.5 sm:py-2.5 text-xs sm:text-sm font-semibold text-[#F8FAFC] shadow-[5px_5px_10px_#091022,-4px_-4px_9px_#1f3363,0_0_10px_rgba(249,115,22,0.14)] hover:text-[#FB923C] active:shadow-[inset_3px_3px_6px_#091022,inset_-2px_-2px_6px_#1f3363] transition-all whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F97316]/60'
                      : isCement
                        ? 'relative inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-[18px] border border-[rgba(234,88,12,0.65)] bg-[#B0B7C0] px-2.5 py-2 sm:px-3.5 sm:py-2.5 text-xs sm:text-sm font-semibold text-[#EA580C] shadow-[5px_5px_10px_#8d939a,-5px_-5px_10px_#dce4ee] hover:bg-[#EA580C]/10 active:shadow-[inset_3px_3px_6px_#8d939a,inset_-3px_-3px_6px_#dce4ee] transition-all whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EA580C]/55'
                        : isEarth
                          ? 'relative inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-[18px] border border-[rgba(249,115,22,0.75)] bg-[#635E57] px-2.5 py-2 sm:px-3.5 sm:py-2.5 text-xs sm:text-sm font-bold text-[#FFFBEB] shadow-[7px_7px_14px_#383531,-5px_-5px_11px_#7e7870,0_0_10px_rgba(249,115,22,0.18)] hover:text-[#FDBA74] active:shadow-[inset_4px_4px_8px_#383531,inset_-3px_-3px_7px_#7e7870] transition-all whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F97316]/60'
                          : isCosmicOrange
                            ? 'relative inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-[18px] border border-[rgba(254,215,170,0.45)] bg-[#A6471E] px-2.5 py-2 sm:px-3.5 sm:py-2.5 text-xs sm:text-sm font-bold text-[#FFFDF9] shadow-[6px_6px_12px_#66250b,-4px_-4px_10px_#cf6233] hover:text-[#FDE68A] active:shadow-[inset_4px_4px_8px_#66250b,inset_-3px_-3px_7px_#cf6233] transition-all whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FDBA74]/60'
                            : 'relative inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-[18px] border border-t-white/45 border-white/20 bg-gradient-to-b from-white/[0.16] to-white/[0.06] hover:from-white/[0.25] hover:to-white/[0.12] px-2.5 py-2 sm:px-3.5 sm:py-2.5 text-xs sm:text-sm font-semibold text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.35),0_10px_24px_rgba(0,0,0,0.35)] transition-all active:scale-95 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300/70'
                }
              >
                <svg
                  className={
                    'h-4 w-4 sm:h-[18px] sm:w-[18px] shrink-0 ' +
                    (isNeu ? 'text-[#2456D3]' : isNavyOrange ? 'text-[#FB923C]' : isCement ? 'text-[#EA580C]' : isEarth ? 'text-[#FDBA74]' : isCosmicOrange ? 'text-[#FDE68A]' : 'text-sky-200')
                  }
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
                <span>Lịch sử</span>
                <span
                  className={
                    'font-mono tabular-nums ' +
                    (isNeu ? 'text-[#2456D3]' : isNavyOrange ? 'text-[#FB923C]' : isCement ? 'text-[#EA580C]' : isEarth ? 'font-bold text-[#FDBA74]' : isCosmicOrange ? 'font-bold text-[#FDE68A]' : 'text-sky-200/95')
                  }
                >
                  ({historyItems.length})
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setMenuInitialTab('clone');
                  setMenuOpen(true);
                }}
                aria-label="Mở menu chức năng"
                aria-expanded={menuOpen}
                className={
                  isNeu
                    ? 'relative inline-flex min-h-[44px] items-center justify-center rounded-[18px] border border-white/70 bg-[#E6ECF5] p-2.5 sm:p-3 text-[#1E293B] shadow-[5px_5px_10px_#c8d0e0,-5px_-5px_10px_#ffffff] hover:shadow-[3px_3px_6px_#c8d0e0,-3px_-3px_6px_#ffffff] active:shadow-[inset_3px_3px_6px_#c8d0e0,inset_-3px_-3px_6px_#ffffff] transition-all shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2456D3]/50'
                    : isNavyOrange
                      ? 'relative inline-flex min-h-[44px] items-center justify-center rounded-[18px] border border-[rgba(249,115,22,0.65)] bg-[#162447] p-2.5 sm:p-3 text-[#F8FAFC] shadow-[5px_5px_10px_#091022,-4px_-4px_9px_#1f3363,0_0_10px_rgba(249,115,22,0.14)] hover:text-[#FB923C] active:shadow-[inset_3px_3px_6px_#091022,inset_-2px_-2px_6px_#1f3363] transition-all shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F97316]/60'
                      : isCement
                        ? 'relative inline-flex min-h-[44px] items-center justify-center rounded-[18px] border border-[rgba(234,88,12,0.65)] bg-[#B0B7C0] p-2.5 sm:p-3 text-[#EA580C] shadow-[5px_5px_10px_#8d939a,-5px_-5px_10px_#dce4ee] hover:bg-[#EA580C]/10 active:shadow-[inset_3px_3px_6px_#8d939a,inset_-3px_-3px_6px_#dce4ee] transition-all shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EA580C]/55'
                        : isEarth
                          ? 'relative inline-flex min-h-[44px] items-center justify-center rounded-[18px] border border-[rgba(249,115,22,0.75)] bg-[#635E57] p-2.5 sm:p-3 text-[#FFFBEB] shadow-[7px_7px_14px_#383531,-5px_-5px_11px_#7e7870,0_0_10px_rgba(249,115,22,0.18)] hover:text-[#FDBA74] active:shadow-[inset_4px_4px_8px_#383531,inset_-3px_-3px_7px_#7e7870] transition-all shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F97316]/60'
                          : isCosmicOrange
                            ? 'relative inline-flex min-h-[44px] items-center justify-center rounded-[18px] border border-[rgba(254,215,170,0.45)] bg-[#A6471E] p-2.5 sm:p-3 text-[#FFFDF9] shadow-[6px_6px_12px_#66250b,-4px_-4px_10px_#cf6233] hover:text-[#FDE68A] active:shadow-[inset_4px_4px_8px_#66250b,inset_-3px_-3px_7px_#cf6233] transition-all shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FDBA74]/60'
                            : 'relative inline-flex min-h-[44px] items-center justify-center rounded-[18px] border border-t-white/45 border-white/20 bg-gradient-to-b from-white/[0.16] to-white/[0.06] hover:from-white/[0.25] hover:to-white/[0.12] p-2.5 sm:p-3 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.35),0_10px_24px_rgba(0,0,0,0.35)] transition-all active:scale-95 shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300/70'
                }
              >
                <svg
                  className="h-6 w-6"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                  strokeWidth={2.2}
                  aria-hidden="true"
                >
                  <path strokeLinecap="round" strokeLinejoin="round" d="M4 6h16M4 12h16M4 18h16" />
                </svg>
                {clonedVoices.length > 0 && (
                  <span
                    aria-hidden="true"
                    className={
                      'absolute -top-1 -right-1 h-3 w-3 rounded-full bg-emerald-400 ring-2 ' +
                      (isNeu ? 'ring-[#E6ECF5]' : isNavyOrange ? 'ring-[#162447]' : isCement ? 'ring-[#B0B7C0]' : isEarth ? 'ring-[#635E57]' : isCosmicOrange ? 'ring-[#A6471E]' : 'ring-[#091229]')
                    }
                  />
                )}
              </button>
            </div>
          </header>

        {/* Main 2-Column Liquid Glass Workspace */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-stretch">
          {/* Left Configuration Column */}
          <div className="lg:col-span-4 flex flex-col gap-6">
            <LiquidCard title="Cấu hình nhân vật" desc="Ngôn ngữ & âm sắc">
              <Field>
                <Label htmlFor="lang-select">Quốc gia</Label>
                <Select id="lang-select" value={language} onChange={handleLanguageChange}>
                  {LANGUAGES.map((l) => (
                    <option key={l.code} value={l.code}>
                      {l.name}
                    </option>
                  ))}
                </Select>
              </Field>

              <Field>
                <Label>Nhóm giọng</Label>
                <div
                  role="tablist"
                  aria-label="Lọc theo nhóm giọng đọc"
                  className={
                    isNeu
                      ? 'grid grid-cols-4 gap-1 rounded-[16px] border border-white/40 bg-[#E6ECF5] p-1 shadow-[inset_4px_4px_8px_#c8d0e0,inset_-4px_-4px_8px_#ffffff]'
                      : isNavyOrange
                        ? 'grid grid-cols-4 gap-1 rounded-[16px] border border-[rgba(249,115,22,0.65)] bg-[#111C35] p-1 shadow-[inset_4px_4px_8px_#091022,inset_-3px_-3px_7px_#1f3363]'
                        : isCement
                          ? 'grid grid-cols-4 gap-1 rounded-[16px] border border-[rgba(234,88,12,0.65)] bg-[#B0B7C0] p-1 shadow-[inset_4px_4px_8px_#8d939a,inset_-4px_-4px_8px_#dce4ee]'
                          : isEarth
                            ? 'grid grid-cols-4 gap-1 rounded-[16px] border border-[rgba(249,115,22,0.75)] bg-[#4E4A44] p-1 shadow-[inset_5px_5px_10px_#383531,inset_-4px_-4px_9px_#7e7870,0_0_10px_rgba(249,115,22,0.18)]'
                            : isCosmicOrange
                              ? 'grid grid-cols-4 gap-1 rounded-[16px] border border-[rgba(254,215,170,0.45)] bg-[#873512] p-1 shadow-[inset_5px_5px_10px_#66250b,inset_-4px_-4px_9px_#cf6233]'
                              : 'grid grid-cols-4 gap-1 rounded-[16px] border border-white/15 bg-black/25 p-1 shadow-[inset_0_2px_6px_rgba(0,0,0,0.4)]'
                  }
                >
                  {VOICE_FILTERS.map((f) => {
                    const active = voiceFilter === f.id;
                    return (
                      <button
                        key={f.id}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        onClick={() => handleFilterChange(f.id)}
                        className={
                          "rounded-[12px] px-2 py-1.5 text-xs font-semibold transition-all duration-150 whitespace-nowrap shrink-0 " +
                          (isNeu
                            ? "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2456D3]/50 " +
                              (active
                                ? "bg-[#E6ECF5] text-[#2456D3] font-bold border border-white/70 shadow-[4px_4px_8px_#c8d0e0,-4px_-4px_8px_#ffffff]"
                                : "text-[#64748B] hover:text-[#1E293B]")
                            : isNavyOrange
                              ? "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F97316]/60 " +
                                (active
                                  ? "bg-[linear-gradient(135deg,#F97316,#EA580C)] text-white font-bold border border-[#FDBA74]/70 shadow-[3px_3px_8px_#091022,-2px_-2px_6px_#1f3363,0_0_10px_rgba(249,115,22,0.28)]"
                                  : "text-[#CBD5E1] hover:text-[#F8FAFC]")
                              : isCement
                                ? "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EA580C]/55 " +
                                  (active
                                    ? "bg-[linear-gradient(135deg,#F97316,#EA580C)] text-white font-bold border border-[#FDBA74]/75 shadow-[3px_3px_8px_#8d939a,-2px_-2px_6px_#dce4ee]"
                                    : "text-[#EA580C] font-bold hover:text-[#9A3412]")
                                : isEarth
                                  ? "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F97316]/60 " +
                                    (active
                                      ? "bg-[linear-gradient(135deg,#F97316,#EA580C)] text-white font-bold border border-[#FDBA74]/80 shadow-[5px_5px_10px_#383531,-3px_-3px_7px_#7e7870,0_0_10px_rgba(249,115,22,0.28)]"
                                      : "text-[#FDBA74] font-bold hover:text-[#FFFBEB]")
                                  : isCosmicOrange
                                    ? "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FDBA74]/60 " +
                                      (active
                                        ? "bg-[#18181B] text-[#FDBA74] font-bold border border-[rgba(254,215,170,0.5)] shadow-[4px_4px_9px_#66250b,-3px_-3px_7px_#cf6233]"
                                        : "text-[#FDE68A] font-bold hover:text-[#FFFDF9]")
                                    : "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300/60 " +
                                      (active
                                        ? "bg-gradient-to-b from-white/30 to-white/12 text-white border border-t-white/45 border-white/20 shadow-[inset_0_1px_0_rgba(255,255,255,0.45),0_4px_14px_rgba(0,0,0,0.3)]"
                                        : "text-slate-300/80 hover:text-white hover:bg-white/[0.06]"))
                        }
                      >
                        {f.label}
                      </button>
                    );
                  })}
                </div>
              </Field>

              <Field>
                <div className="flex items-center justify-between gap-2 mb-2">
                  <label
                    htmlFor="voice-select"
                    className={
                      'text-xs font-semibold tracking-wide ' +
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
                                : 'text-slate-200/90')
                    }
                  >
                    Giọng đọc ({filteredVoices.length + clonedVoices.length})
                  </label>
                  <button
                    type="button"
                    onClick={() => setMenuOpen(true)}
                    className={
                      'text-xs font-semibold transition-colors ' +
                      (isNeu
                        ? 'text-[#2456D3] hover:text-[#1e49b8]'
                        : isNavyOrange
                          ? 'text-[#FB923C] hover:text-[#FDBA74]'
                          : isCement
                            ? 'text-[#EA580C] hover:text-[#9A3412]'
                            : isEarth
                              ? 'font-bold text-[#FDBA74] hover:text-[#FFFBEB]'
                              : isCosmicOrange
                                ? 'font-bold text-[#FDE68A] hover:text-[#FFFDF9]'
                                : 'text-sky-300 hover:text-sky-200')
                    }
                  >
                    + Thu giọng của tôi
                  </button>
                </div>
                <Select
                  id="voice-select"
                  value={selectedVoice.id}
                  onChange={(e) => setVoiceId(e.target.value)}
                  className="font-medium"
                >
                  {clonedVoices.length > 0 && (
                    <optgroup label="Giọng của tôi (Đã sao chép)">
                      {clonedVoices.map((cv) => (
                        <option key={cv.id} value={cv.id}>
                          ★ {cv.name}
                        </option>
                      ))}
                    </optgroup>
                  )}
                  {voiceFilter === 'all' ? (
                    <>
                      <optgroup label="Giọng Trẻ Em (Chuẩn AI Pitch)">
                        {currentVoices
                          .filter((v) => v.type === 'child')
                          .map((v) => (
                            <option key={v.id} value={v.id}>
                              {v.name}
                            </option>
                          ))}
                      </optgroup>
                      <optgroup label="Giọng Nữ Chuyên Nghiệp">
                        {currentVoices
                          .filter((v) => v.type === 'female')
                          .map((v) => (
                            <option key={v.id} value={v.id}>
                              {v.name}
                            </option>
                          ))}
                      </optgroup>
                      <optgroup label="Giọng Nam Chuyên Nghiệp">
                        {currentVoices
                          .filter((v) => v.type === 'male')
                          .map((v) => (
                            <option key={v.id} value={v.id}>
                              {v.name}
                            </option>
                          ))}
                      </optgroup>
                    </>
                  ) : (
                    filteredVoices.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.name}
                      </option>
                    ))
                  )}
                </Select>

                {selectedVoice && (
                  <div
                    className={
                      isNeu
                        ? 'mt-3 rounded-[16px] border border-white/50 bg-[#E6ECF5] px-4 py-3 shadow-[inset_3px_3px_6px_#c8d0e0,inset_-3px_-3px_6px_#ffffff]'
                        : isNavyOrange
                          ? 'mt-3 rounded-[16px] border border-[rgba(249,115,22,0.65)] bg-[#111C35] px-4 py-3 shadow-[inset_4px_4px_8px_#091022,inset_-3px_-3px_7px_#1f3363]'
                          : isCement
                            ? 'mt-3 rounded-[16px] border border-[rgba(234,88,12,0.65)] bg-[#B0B7C0] px-4 py-3 shadow-[inset_4px_4px_8px_#8d939a,inset_-4px_-4px_8px_#dce4ee]'
                            : isEarth
                              ? 'mt-3 rounded-[16px] border border-[rgba(249,115,22,0.75)] bg-[#4E4A44] px-4 py-3 shadow-[inset_5px_5px_10px_#383531,inset_-4px_-4px_9px_#7e7870,0_0_10px_rgba(249,115,22,0.18)]'
                              : isCosmicOrange
                                ? 'mt-3 rounded-[16px] border border-[rgba(254,215,170,0.45)] bg-[#873512] px-4 py-3 shadow-[inset_5px_5px_10px_#66250b,inset_-4px_-4px_9px_#cf6233]'
                                : 'mt-3 rounded-[16px] border border-t-white/25 border-white/10 bg-white/[0.06] backdrop-blur-xl px-4 py-3 shadow-[inset_0_1px_0_rgba(255,255,255,0.2)]'
                    }
                  >
                    <div
                      className={
                        'text-[11px] font-semibold tracking-wide mb-1 ' +
                        (isNeu ? 'text-[#2456D3]' : isNavyOrange ? 'text-[#FB923C]' : isCement ? 'text-[#EA580C]' : isEarth ? 'font-bold text-[#FDBA74]' : isCosmicOrange ? 'font-bold text-[#FDE68A]' : 'text-sky-300')
                      }
                    >
                      Phong cách phù hợp
                    </div>
                    <p
                      className={
                        'text-sm leading-snug ' +
                        (isNeu ? 'text-[#1E293B]' : isNavyOrange ? 'text-[#F8FAFC]' : isCement ? 'text-[#7C2D12]' : isEarth ? 'font-semibold text-[#FFFBEB]' : isCosmicOrange ? 'font-semibold text-[#FFFDF9]' : 'text-slate-100/95')
                      }
                    >
                      {selectedVoice.description}
                    </p>
                  </div>
                )}
              </Field>

              <div
                className={
                  'grid grid-cols-2 gap-4 pt-3.5 border-t mt-2 ' +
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
                <Field>
                  <Label htmlFor="speed-range">
                    Tốc độ:{' '}
                    <span
                      className={
                        'font-mono tabular-nums ' +
                        (isNeu ? 'text-[#2456D3]' : isNavyOrange ? 'text-[#FB923C]' : isCement ? 'text-[#EA580C]' : isEarth ? 'font-bold text-[#FDBA74]' : isCosmicOrange ? 'font-bold text-[#FDE68A]' : 'text-sky-300')
                      }
                    >
                      {speed.toFixed(1)}x
                    </span>
                  </Label>
                  <input
                    id="speed-range"
                    type="range"
                    min={0.5}
                    max={2}
                    step={0.1}
                    value={speed}
                    onChange={(e) => setSpeed(parseFloat(e.target.value))}
                    className={
                      'w-full h-2 rounded-full cursor-pointer ' +
                      (isNeu
                        ? 'bg-[#cfd8e6] accent-[#2456D3]'
                        : isNavyOrange
                          ? 'bg-[#091022] accent-[#F97316]'
                          : isCement
                            ? 'bg-[#8d939a]/45 accent-[#EA580C]'
                            : isEarth
                              ? 'bg-[#4E4A44] accent-[#F97316]'
                              : isCosmicOrange
                                ? 'bg-[#66250b] accent-[#18181B]'
                                : 'bg-white/15 accent-sky-400')
                    }
                  />
                </Field>
                <Field>
                  <Label htmlFor="pitch-range">
                    Cao độ:{' '}
                    <span
                      className={
                        'font-mono tabular-nums ' +
                        (isNeu ? 'text-[#2456D3]' : isNavyOrange ? 'text-[#FB923C]' : isCement ? 'text-[#EA580C]' : isEarth ? 'font-bold text-[#FDBA74]' : isCosmicOrange ? 'font-bold text-[#FDE68A]' : 'text-sky-300')
                      }
                    >
                      {pitch > 0 ? `+${pitch}` : pitch}
                    </span>
                  </Label>
                  <input
                    id="pitch-range"
                    type="range"
                    min={-10}
                    max={10}
                    step={1}
                    value={pitch}
                    onChange={(e) => setPitch(parseInt(e.target.value, 10))}
                    className={
                      'w-full h-2 rounded-full cursor-pointer ' +
                      (isNeu
                        ? 'bg-[#cfd8e6] accent-[#2456D3]'
                        : isNavyOrange
                          ? 'bg-[#091022] accent-[#F97316]'
                          : isCement
                            ? 'bg-[#8d939a]/45 accent-[#EA580C]'
                            : isEarth
                              ? 'bg-[#4E4A44] accent-[#F97316]'
                              : isCosmicOrange
                                ? 'bg-[#66250b] accent-[#18181B]'
                                : 'bg-white/15 accent-sky-400')
                    }
                  />
                </Field>
              </div>
            </LiquidCard>

            <LiquidCard title="Kịch bản mẫu" desc="Chọn nhanh">
              <div className="grid grid-cols-1 gap-2.5">
                {SCENARIOS.map((p) => (
                  <button
                    key={p.name}
                    type="button"
                    onClick={() => handleSelectScenario(p)}
                    className={
                      isNeu
                        ? 'w-full text-left p-3.5 rounded-[18px] border border-white/60 bg-[#E6ECF5] shadow-[5px_5px_10px_#c8d0e0,-5px_-5px_10px_#ffffff] hover:shadow-[3px_3px_6px_#c8d0e0,-3px_-3px_6px_#ffffff] active:shadow-[inset_3px_3px_6px_#c8d0e0,inset_-3px_-3px_6px_#ffffff] transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2456D3]/50'
                        : isNavyOrange
                          ? 'w-full text-left p-3.5 rounded-[18px] border border-[rgba(249,115,22,0.65)] bg-[#162447] shadow-[5px_5px_10px_#091022,-4px_-4px_9px_#1f3363,0_0_10px_rgba(249,115,22,0.12)] hover:border-[#F97316] active:shadow-[inset_3px_3px_6px_#091022,inset_-2px_-2px_6px_#1f3363] transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F97316]/60'
                          : isCement
                            ? 'w-full text-left p-3.5 rounded-[18px] border border-[rgba(234,88,12,0.65)] bg-[#B0B7C0] shadow-[5px_5px_10px_#8d939a,-5px_-5px_10px_#dce4ee] hover:bg-[#EA580C]/10 active:shadow-[inset_3px_3px_6px_#8d939a,inset_-3px_-3px_6px_#dce4ee] transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EA580C]/55'
                            : isEarth
                              ? 'w-full text-left p-3.5 rounded-[18px] border border-[rgba(249,115,22,0.75)] bg-[#635E57] shadow-[7px_7px_14px_#383531,-5px_-5px_11px_#7e7870,0_0_10px_rgba(249,115,22,0.18)] hover:border-[#F97316] active:shadow-[inset_4px_4px_8px_#383531,inset_-3px_-3px_7px_#7e7870] transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F97316]/60'
                              : isCosmicOrange
                                ? 'w-full text-left p-3.5 rounded-[18px] border border-[rgba(254,215,170,0.45)] bg-[#A6471E] shadow-[6px_6px_12px_#66250b,-4px_-4px_10px_#cf6233] hover:border-[#FED7AA] active:shadow-[inset_4px_4px_8px_#66250b,inset_-3px_-3px_7px_#cf6233] transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FDBA74]/60'
                                : 'w-full text-left p-3.5 rounded-[18px] border border-t-white/25 border-white/12 bg-gradient-to-br from-white/[0.09] to-white/[0.03] hover:from-white/[0.16] hover:to-white/[0.06] hover:border-t-white/45 transition-all duration-150 shadow-[inset_0_1px_0_rgba(255,255,255,0.2)] active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300/60'
                    }
                  >
                    <div
                      className={
                        'font-semibold text-xs mb-1 ' +
                        (isNeu ? 'text-[#2456D3]' : isNavyOrange ? 'text-[#FB923C]' : isCement ? 'text-[#EA580C]' : isEarth ? 'font-bold text-[#FFFBEB]' : isCosmicOrange ? 'font-bold text-[#FFFDF9]' : 'text-sky-300')
                      }
                    >
                      {p.name}
                    </div>
                    <div
                      className={
                        'text-xs line-clamp-2 leading-relaxed ' +
                        (isNeu ? 'text-[#64748B]' : isNavyOrange ? 'text-[#CBD5E1]' : isCement ? 'text-[#7C2D12]' : isEarth ? 'font-semibold text-[#FDBA74]' : isCosmicOrange ? 'font-semibold text-[#FDE68A]' : 'text-slate-200/80')
                      }
                    >
                      "{p.text}"
                    </div>
                  </button>
                ))}
              </div>
            </LiquidCard>
          </div>

          {/* Right Editor & Playback Column */}
          <div className="lg:col-span-8 flex flex-col gap-6">
            <LiquidCard
              title="Soạn thảo nội dung"
              desc={`${text.length} ký tự`}
              action={
                text.length > 0 ? (
                  <button
                    type="button"
                    onClick={() => setText('')}
                    className={
                      'text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 rounded px-1.5 py-0.5 ' +
                      (isNeu
                        ? 'text-[#64748B] hover:text-[#1E293B] focus-visible:ring-[#2456D3]/50'
                        : isNavyOrange
                          ? 'text-[#CBD5E1] hover:text-[#FB923C] focus-visible:ring-[#F97316]/60'
                          : isCement
                            ? 'text-[#EA580C] hover:text-[#9A3412] focus-visible:ring-[#EA580C]/55'
                            : isEarth
                              ? 'font-bold text-[#FDBA74] hover:text-[#FFFBEB] focus-visible:ring-[#F97316]/60'
                              : isCosmicOrange
                                ? 'font-bold text-[#FDE68A] hover:text-[#FFFDF9] focus-visible:ring-[#FDBA74]/60'
                                : 'text-slate-300 hover:text-white focus-visible:ring-sky-300/60')
                    }
                  >
                    Xóa
                  </button>
                ) : null
              }
              className="flex-grow"
            >
              <textarea
                aria-label="Nội dung văn bản cần chuyển đổi thành giọng nói"
                className={
                  isNeu
                    ? 'w-full flex-grow min-h-[360px] lg:min-h-[410px] resize-none rounded-[20px] border border-white/50 bg-[#E6ECF5] p-6 text-base sm:text-lg leading-relaxed text-[#1E293B] placeholder:text-[#64748B]/75 shadow-[inset_6px_6px_12px_#c8d0e0,inset_-6px_-6px_12px_#ffffff] outline-none transition-all duration-150 focus:ring-2 focus:ring-[#2456D3]/45'
                    : isNavyOrange
                      ? 'w-full flex-grow min-h-[360px] lg:min-h-[410px] resize-none rounded-[20px] border border-[rgba(249,115,22,0.65)] bg-[#111C35] p-6 text-base sm:text-lg leading-relaxed text-[#F8FAFC] placeholder:text-[#CBD5E1]/65 shadow-[inset_4px_4px_8px_#091022,inset_-3px_-3px_7px_#1f3363] outline-none transition-all duration-150 focus:border-[#F97316] focus:ring-2 focus:ring-[#F97316]/40'
                      : isCement
                        ? 'w-full flex-grow min-h-[360px] lg:min-h-[410px] resize-none rounded-[20px] border border-[rgba(234,88,12,0.65)] bg-[#B0B7C0] p-6 text-base sm:text-lg leading-relaxed text-[#7C2D12] placeholder:text-[#9A3412]/75 shadow-[inset_6px_6px_12px_#8d939a,inset_-6px_-6px_12px_#dce4ee] outline-none transition-all duration-150 focus:ring-2 focus:ring-[#EA580C]/45'
                        : isEarth
                          ? 'w-full flex-grow min-h-[360px] lg:min-h-[410px] resize-none rounded-[20px] border border-[rgba(249,115,22,0.75)] bg-[#4E4A44] p-6 text-base sm:text-lg font-semibold leading-relaxed text-[#FFFBEB] placeholder:text-[#FDBA74]/75 shadow-[inset_5px_5px_10px_#383531,inset_-4px_-4px_9px_#7e7870,0_0_10px_rgba(249,115,22,0.18)] outline-none transition-all duration-150 focus:border-[#F97316] focus:ring-2 focus:ring-[#F97316]/45'
                          : isCosmicOrange
                            ? 'w-full flex-grow min-h-[360px] lg:min-h-[410px] resize-none rounded-[20px] border border-[rgba(254,215,170,0.45)] bg-[#873512] p-6 text-base sm:text-lg font-semibold leading-relaxed text-[#FFFDF9] placeholder:text-[#FDE68A]/70 shadow-[inset_5px_5px_10px_#66250b,inset_-4px_-4px_9px_#cf6233] outline-none transition-all duration-150 focus:border-[#FED7AA]/80 focus:ring-2 focus:ring-[#FDBA74]/45'
                            : 'w-full flex-grow min-h-[360px] lg:min-h-[410px] resize-none rounded-[20px] border border-t-white/20 border-white/12 bg-slate-950/35 backdrop-blur-xl p-6 text-base sm:text-lg leading-relaxed text-white placeholder:text-slate-300/55 shadow-[inset_0_3px_18px_rgba(0,0,0,0.42),inset_0_-1px_0_rgba(255,255,255,0.12)] outline-none transition-all duration-150 focus:ring-2 focus:ring-sky-300/50 focus:border-sky-200/50'
                }
                placeholder="Nhập nội dung kịch bản phim, tin tức hoặc lời kể chuyện tại đây..."
                value={text}
                onChange={(e) => setText(e.target.value)}
              />

              {/* Voice Dictation & AI Live Bar */}
              <div className="mt-3.5 flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    onClick={handleToggleMic}
                    disabled={transcribing || liveStatus !== 'idle'}
                    aria-pressed={isRecording}
                    className={
                      "inline-flex items-center gap-2.5 rounded-full px-4 py-2.5 text-xs sm:text-sm font-semibold " +
                      (isGlass ? "backdrop-blur-2xl backdrop-saturate-150 " : "") +
                      "transition-all duration-150 hover:scale-[1.015] active:scale-[0.98] disabled:opacity-45 disabled:pointer-events-none " +
                      (isNeu
                        ? "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2456D3]/60 whitespace-nowrap shrink-0 "
                        : isNavyOrange || isEarth
                          ? "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F97316]/60 whitespace-nowrap shrink-0 "
                          : isCement
                            ? "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EA580C]/55 whitespace-nowrap shrink-0 "
                            : isCosmicOrange
                              ? "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FED7AA]/70 whitespace-nowrap shrink-0 "
                              : "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300/70 whitespace-nowrap shrink-0 ") +
                      (isRecording
                        ? "bg-gradient-to-b from-rose-500/80 to-red-600/85 text-white border border-t-rose-200/60 border-rose-300/35 shadow-[inset_0_1.5px_1px_rgba(255,255,255,0.45),0_10px_28px_rgba(244,63,94,0.35)]"
                        : isNeu
                          ? "bg-[#E6ECF5] text-[#1E293B] border border-white/70 shadow-[5px_5px_10px_#c8d0e0,-5px_-5px_10px_#ffffff] hover:shadow-[3px_3px_6px_#c8d0e0,-3px_-3px_6px_#ffffff]"
                          : isNavyOrange
                            ? "bg-[#162447] text-[#F8FAFC] border border-[rgba(249,115,22,0.65)] shadow-[5px_5px_10px_#091022,-4px_-4px_9px_#1f3363,0_0_10px_rgba(249,115,22,0.14)] hover:text-[#FB923C]"
                            : isCement
                              ? "bg-[#B0B7C0] text-[#EA580C] border border-[rgba(234,88,12,0.65)] shadow-[5px_5px_10px_#8d939a,-5px_-5px_10px_#dce4ee] hover:bg-[#EA580C]/10 active:shadow-[inset_3px_3px_6px_#8d939a,inset_-3px_-3px_6px_#dce4ee]"
                              : isEarth
                                ? "bg-[#635E57] text-[#FFFBEB] font-bold border border-[rgba(249,115,22,0.75)] shadow-[7px_7px_14px_#383531,-5px_-5px_11px_#7e7870,0_0_10px_rgba(249,115,22,0.18)] hover:text-[#FDBA74] active:shadow-[inset_4px_4px_8px_#383531,inset_-3px_-3px_7px_#7e7870]"
                                : isCosmicOrange
                                  ? "bg-[#A6471E] text-[#FFFDF9] font-bold border border-[rgba(254,215,170,0.45)] shadow-[6px_6px_12px_#66250b,-4px_-4px_10px_#cf6233] hover:text-[#FDE68A] active:shadow-[inset_4px_4px_8px_#66250b,inset_-3px_-3px_7px_#cf6233]"
                                  : "bg-gradient-to-b from-white/[0.15] to-white/[0.05] hover:from-white/[0.22] hover:to-white/[0.09] text-white/95 border border-t-white/40 border-l-white/25 border-r-white/15 border-b-white/10 shadow-[inset_0_1px_0_rgba(255,255,255,0.32),0_8px_22px_rgba(0,0,0,0.28)]")
                    }
                  >
                    {transcribing ? (
                      <>
                        <svg
                          className={
                            'animate-spin h-4 w-4 shrink-0 ' +
                            (isNeu ? 'text-[#2456D3]' : isNavyOrange ? 'text-[#FB923C]' : isCement ? 'text-[#EA580C]' : isEarth ? 'text-[#FDBA74]' : isCosmicOrange ? 'text-[#FDE68A]' : 'text-sky-200')
                          }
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
                        <span>Đang nhận diện giọng nói...</span>
                      </>
                    ) : isRecording ? (
                      <>
                        <svg
                          className="h-4 w-4 text-white shrink-0"
                          xmlns="http://www.w3.org/2000/svg"
                          viewBox="0 0 20 20"
                          fill="currentColor"
                          aria-hidden="true"
                        >
                          <rect x="5" y="5" width="10" height="10" rx="2" />
                        </svg>
                        <span>
                          Dừng ghi âm ·{' '}
                          <span className="font-mono tabular-nums">
                            {formatDuration(recordingSeconds)}
                          </span>
                        </span>
                      </>
                    ) : (
                      <>
                        <svg
                          className={
                            'h-4 w-4 shrink-0 ' +
                            (isNeu ? 'text-[#2456D3]' : isNavyOrange ? 'text-[#FB923C]' : isCement ? 'text-[#EA580C]' : isEarth ? 'text-[#FDBA74]' : isCosmicOrange ? 'text-[#FDE68A]' : 'text-sky-300')
                          }
                          xmlns="http://www.w3.org/2000/svg"
                          viewBox="0 0 20 20"
                          fill="currentColor"
                          aria-hidden="true"
                        >
                          <path d="M7 4a3 3 0 016 0v6a3 3 0 11-6 0V4z" />
                          <path d="M5.5 9.643a.75.75 0 00-1.5 0V10c0 3.06 2.29 5.585 5.25 5.954V17.5h-1.5a.75.75 0 000 1.5h4.5a.75.75 0 000-1.5h-1.5v-1.546A6.001 6.001 0 0016 10v-.357a.75.75 0 00-1.5 0V10a4.5 4.5 0 01-9 0v-.357z" />
                        </svg>
                        <span>Nhập bằng giọng nói</span>
                      </>
                    )}
                  </button>

                  {/* Hands-Free AI Live Mic Button */}
                  <button
                    type="button"
                    onClick={handleToggleLive}
                    disabled={isRecording || transcribing}
                    aria-pressed={liveStatus !== 'idle'}
                    className={
                      "inline-flex items-center gap-2 rounded-full px-4 py-2.5 text-xs sm:text-sm font-semibold " +
                      (isGlass ? "backdrop-blur-2xl backdrop-saturate-150 " : "") +
                      "transition-all duration-150 hover:scale-[1.015] active:scale-[0.98] disabled:opacity-45 disabled:pointer-events-none " +
                      (isNavyOrange || isEarth
                        ? "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F97316]/60 whitespace-nowrap shrink-0 "
                        : isCement
                          ? "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EA580C]/55 whitespace-nowrap shrink-0 "
                          : isCosmicOrange
                            ? "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FED7AA]/70 whitespace-nowrap shrink-0 "
                            : "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300/70 whitespace-nowrap shrink-0 ") +
                      (liveStatus === 'active'
                        ? "bg-gradient-to-b from-emerald-400/80 to-teal-600/85 text-white border border-t-emerald-100/65 border-emerald-300/40 shadow-[inset_0_1.5px_1px_rgba(255,255,255,0.5),0_10px_28px_rgba(16,185,129,0.35)]"
                        : liveStatus === 'connecting'
                        ? isNeu
                          ? "bg-[#2456D3] text-white border border-[#3b6ae0] shadow-[5px_5px_12px_#b8c2d4,-4px_-4px_10px_#ffffff]"
                          : isNavyOrange
                            ? "bg-[linear-gradient(135deg,#F97316,#EA580C)] text-white border border-[#FDBA74]/70 shadow-[5px_5px_12px_#091022,-3px_-3px_9px_#1f3363,0_0_14px_rgba(249,115,22,0.3)]"
                            : isCement
                              ? "bg-[linear-gradient(135deg,#F97316,#EA580C)] text-white border border-[#FDBA74]/75 shadow-[5px_5px_12px_#8d939a,-4px_-4px_10px_#dce4ee]"
                              : isEarth
                                ? "bg-[linear-gradient(135deg,#F97316,#EA580C)] text-white font-bold border border-[#FDBA74]/80 shadow-[8px_8px_16px_#383531,-4px_-4px_10px_#7e7870,0_0_12px_rgba(249,115,22,0.3)]"
                                : isCosmicOrange
                                  ? "bg-[#18181B] text-[#FDBA74] font-bold border border-[rgba(254,215,170,0.5)] shadow-[6px_6px_14px_#66250b,-4px_-4px_10px_#cf6233]"
                                  : "bg-gradient-to-b from-sky-400/45 to-indigo-500/45 text-white border border-t-white/45 border-white/20 shadow-[inset_0_1px_0_rgba(255,255,255,0.35)]"
                        : isNeu
                          ? "bg-[#E6ECF5] text-[#1E293B] border border-white/70 shadow-[5px_5px_10px_#c8d0e0,-5px_-5px_10px_#ffffff] hover:shadow-[3px_3px_6px_#c8d0e0,-3px_-3px_6px_#ffffff]"
                          : isNavyOrange
                            ? "bg-[#162447] text-[#F8FAFC] border border-[rgba(249,115,22,0.65)] shadow-[5px_5px_10px_#091022,-4px_-4px_9px_#1f3363,0_0_10px_rgba(249,115,22,0.14)] hover:text-[#FB923C]"
                            : isCement
                              ? "bg-[#B0B7C0] text-[#EA580C] border border-[rgba(234,88,12,0.65)] shadow-[5px_5px_10px_#8d939a,-5px_-5px_10px_#dce4ee] hover:bg-[#EA580C]/10 active:shadow-[inset_3px_3px_6px_#8d939a,inset_-3px_-3px_6px_#dce4ee]"
                              : isEarth
                                ? "bg-[#635E57] text-[#FFFBEB] font-bold border border-[rgba(249,115,22,0.75)] shadow-[7px_7px_14px_#383531,-5px_-5px_11px_#7e7870,0_0_10px_rgba(249,115,22,0.18)] hover:text-[#FDBA74] active:shadow-[inset_4px_4px_8px_#383531,inset_-3px_-3px_7px_#7e7870]"
                                : isCosmicOrange
                                  ? "bg-[#A6471E] text-[#FFFDF9] font-bold border border-[rgba(254,215,170,0.45)] shadow-[6px_6px_12px_#66250b,-4px_-4px_10px_#cf6233] hover:text-[#FDE68A] active:shadow-[inset_4px_4px_8px_#66250b,inset_-3px_-3px_7px_#cf6233]"
                                  : "bg-gradient-to-b from-cyan-400/25 via-sky-500/20 to-indigo-500/25 hover:from-cyan-400/35 hover:to-indigo-500/35 text-white border border-t-cyan-200/50 border-white/20 shadow-[inset_0_1px_0_rgba(255,255,255,0.38),0_8px_24px_rgba(56,189,248,0.2)]")
                    }
                  >
                    {liveStatus === 'connecting' ? (
                      <>
                        <svg
                          className="animate-spin h-4 w-4 text-sky-100 shrink-0"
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
                        <span>Đang kết nối AI Live...</span>
                      </>
                    ) : liveStatus === 'active' ? (
                      <>
                        <svg
                          className="h-4 w-4 text-white shrink-0"
                          xmlns="http://www.w3.org/2000/svg"
                          viewBox="0 0 20 20"
                          fill="currentColor"
                          aria-hidden="true"
                        >
                          <rect x="5" y="5" width="10" height="10" rx="2" />
                        </svg>
                        <span>
                          Kết thúc AI Live ·{' '}
                          <span className="font-mono tabular-nums">
                            {formatDuration(liveSeconds)}
                          </span>
                        </span>
                      </>
                    ) : (
                      <>
                        <svg
                          className={
                            'h-4 w-4 shrink-0 ' +
                            (isNeu ? 'text-emerald-600' : isNavyOrange ? 'text-[#FB923C]' : isCement ? 'text-[#EA580C]' : isEarth ? 'text-[#FDBA74]' : isCosmicOrange ? 'text-[#FDE68A]' : 'text-emerald-300')
                          }
                          xmlns="http://www.w3.org/2000/svg"
                          viewBox="0 0 20 20"
                          fill="currentColor"
                          aria-hidden="true"
                        >
                          <path d="M7 4a3 3 0 016 0v6a3 3 0 11-6 0V4z" />
                          <path d="M5.5 9.643a.75.75 0 00-1.5 0V10c0 3.06 2.29 5.585 5.25 5.954V17.5h-1.5a.75.75 0 000 1.5h4.5a.75.75 0 000-1.5h-1.5v-1.546A6.001 6.001 0 0016 10v-.357a.75.75 0 00-1.5 0V10a4.5 4.5 0 01-9 0v-.357z" />
                        </svg>
                        <span>AI Live</span>
                      </>
                    )}
                  </button>

                  {liveStatus === 'active' && (
                    <button
                      type="button"
                      onClick={handleToggleLiveMute}
                      aria-pressed={liveMuted}
                      className={
                        "inline-flex items-center gap-1.5 rounded-full px-3.5 py-2.5 text-xs font-semibold " +
                        "transition-all duration-150 whitespace-nowrap shrink-0 " +
                        (isNavyOrange || isEarth
                          ? "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F97316]/60 "
                          : isCement
                            ? "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EA580C]/55 "
                            : isCosmicOrange
                              ? "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FED7AA]/70 "
                              : "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300/70 ") +
                        (isNeu
                          ? liveMuted
                            ? "border border-amber-300 bg-amber-100 text-amber-800 shadow-[4px_4px_8px_#c8d0e0,-4px_-4px_8px_#ffffff]"
                            : "border border-white/70 bg-[#E6ECF5] text-[#1E293B] shadow-[4px_4px_8px_#c8d0e0,-4px_-4px_8px_#ffffff]"
                          : isNavyOrange
                            ? liveMuted
                              ? "border border-amber-500/60 bg-amber-950/60 text-amber-200 shadow-[4px_4px_8px_#091022,-2px_-2px_6px_#1f3363]"
                              : "border border-[rgba(249,115,22,0.65)] bg-[#162447] text-[#F8FAFC] shadow-[4px_4px_8px_#091022,-3px_-3px_7px_#1f3363]"
                            : isCement
                              ? liveMuted
                                ? "border border-[#FDBA74]/75 bg-[linear-gradient(135deg,#F97316,#EA580C)] text-white shadow-[4px_4px_8px_#8d939a,-3px_-3px_6px_#dce4ee]"
                                : "border border-[rgba(234,88,12,0.65)] bg-[#B0B7C0] text-[#EA580C] shadow-[4px_4px_8px_#8d939a,-4px_-4px_8px_#dce4ee]"
                              : isEarth
                                ? liveMuted
                                  ? "border border-[#FDBA74]/80 bg-[linear-gradient(135deg,#F97316,#EA580C)] text-white font-bold shadow-[5px_5px_10px_#383531,-4px_-4px_8px_#7e7870,0_0_8px_rgba(249,115,22,0.25)]"
                                  : "border border-[rgba(249,115,22,0.75)] bg-[#635E57] text-[#FFFBEB] font-bold shadow-[5px_5px_10px_#383531,-4px_-4px_8px_#7e7870,0_0_8px_rgba(249,115,22,0.18)]"
                                : isCosmicOrange
                                  ? liveMuted
                                    ? "border border-[rgba(254,215,170,0.5)] bg-[#18181B] text-[#FDBA74] font-bold shadow-[5px_5px_10px_#66250b,-4px_-4px_8px_#cf6233]"
                                    : "border border-[rgba(254,215,170,0.45)] bg-[#A6471E] text-[#FFFDF9] font-bold shadow-[5px_5px_10px_#66250b,-4px_-4px_8px_#cf6233]"
                                  : liveMuted
                                    ? "backdrop-blur-2xl border border-amber-300/45 bg-amber-500/25 text-amber-100"
                                    : "backdrop-blur-2xl border border-white/20 bg-white/[0.08] hover:bg-white/[0.15] text-slate-100")
                      }
                    >
                      <span>{liveMuted ? 'Bật mic' : 'Tắt mic'}</span>
                    </button>
                  )}
                </div>

                <span className={'text-xs ' + (isNeu ? 'text-[#64748B]' : isNavyOrange ? 'text-[#CBD5E1]' : isCement ? 'text-[#7C2D12]' : isEarth ? 'font-semibold text-[#FDBA74]' : isCosmicOrange ? 'font-semibold text-[#FDE68A]' : 'text-slate-300/75')}>
                  {liveStatus === 'active'
                    ? liveMuted
                      ? 'Micro đang tạm tắt — nhấn Bật mic để nói tiếp'
                      : liveSpeaking
                      ? 'AI Live đang trả lời (nói để ngắt lời bất kỳ lúc nào)'
                      : 'Trò chuyện rảnh tay đang bật — hãy nói tự nhiên'
                    : liveStatus === 'connecting'
                    ? 'Đang mở kênh thoại AI Live...'
                    : isRecording
                    ? 'Đang thu âm — nhấn lại để chuyển thành chữ'
                    : transcribing
                    ? 'Đang chuyển âm thanh thành văn bản...'
                    : 'Nhấn Nhập bằng giọng nói để ghi chữ hoặc AI Live để trò chuyện rảnh tay'}
                </span>
              </div>

              {liveStatus !== 'idle' && (liveUserText || liveModelText) && (
                <div
                  className={
                    isNeu
                      ? 'mt-3 rounded-[18px] border border-white/50 bg-[#E6ECF5] p-3.5 shadow-[inset_4px_4px_8px_#c8d0e0,inset_-4px_-4px_8px_#ffffff] space-y-2 text-xs'
                      : isNavyOrange
                        ? 'mt-3 rounded-[18px] border border-[rgba(249,115,22,0.5)] bg-[#111C35] p-3.5 shadow-[inset_4px_4px_8px_#091022,inset_-3px_-3px_7px_#1f3363] space-y-2 text-xs'
                        : isCement
                          ? 'mt-3 rounded-[18px] border border-[rgba(234,88,12,0.65)] bg-[#B0B7C0] p-3.5 shadow-[inset_4px_4px_8px_#8d939a,inset_-4px_-4px_8px_#dce4ee] space-y-2 text-xs'
                          : isEarth
                            ? 'mt-3 rounded-[18px] border border-[rgba(249,115,22,0.75)] bg-[#4E4A44] p-3.5 shadow-[inset_5px_5px_10px_#383531,inset_-4px_-4px_9px_#7e7870,0_0_10px_rgba(249,115,22,0.18)] space-y-2 text-xs'
                            : isCosmicOrange
                              ? 'mt-3 rounded-[18px] border border-[rgba(254,215,170,0.45)] bg-[#873512] p-3.5 shadow-[inset_5px_5px_10px_#66250b,inset_-4px_-4px_9px_#cf6233] space-y-2 text-xs'
                              : 'mt-3 rounded-[18px] border border-t-white/25 border-white/12 bg-white/[0.05] backdrop-blur-xl p-3.5 space-y-2 text-xs'
                  }
                >
                  {liveUserText && (
                    <p className={'w-full block whitespace-normal break-words leading-relaxed ' + (isNeu ? 'text-[#1E293B]' : isNavyOrange ? 'text-[#F8FAFC]' : isCement ? 'text-[#7C2D12]' : isEarth ? 'font-semibold text-[#FFFBEB]' : isCosmicOrange ? 'font-semibold text-[#FFFDF9]' : 'text-slate-200/90')}>
                      <span className={'font-semibold ' + (isNeu ? 'text-[#2456D3]' : isNavyOrange ? 'text-[#FB923C]' : isCement ? 'text-[#EA580C]' : isEarth ? 'font-bold text-[#FDBA74]' : isCosmicOrange ? 'font-bold text-[#FDE68A]' : 'text-sky-300')}>
                        Bạn:{' '}
                      </span>
                      {liveUserText}
                    </p>
                  )}
                  {liveModelText && (
                    <div className="w-full block">
                      <div className="flex justify-between items-center w-full mb-2 gap-2">
                        <span className={'font-semibold ' + (isNeu ? 'text-emerald-700' : isNavyOrange ? 'text-[#FB923C]' : isCement ? 'text-[#EA580C]' : isEarth ? 'font-bold text-[#FDBA74]' : isCosmicOrange ? 'font-bold text-[#FDE68A]' : 'text-emerald-300')}>
                          AI Live:
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setText((prev) =>
                              prev.trim()
                                ? `${prev.trimEnd()}\n${liveModelText.trim()}`
                                : liveModelText.trim()
                            )
                          }
                          className={
                            isNeu
                              ? 'rounded-full border border-white/70 bg-[#E6ECF5] px-2.5 py-1 text-[11px] font-medium text-[#2456D3] shadow-[3px_3px_6px_#c8d0e0,-3px_-3px_6px_#ffffff] transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2456D3]/50'
                              : isNavyOrange
                                ? 'rounded-full border border-[rgba(249,115,22,0.65)] bg-[#162447] px-2.5 py-1 text-[11px] font-medium text-[#FB923C] shadow-[3px_3px_6px_#091022,-2px_-2px_5px_#1f3363] transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F97316]/60'
                                : isCement
                                  ? 'rounded-full border border-[rgba(234,88,12,0.65)] bg-[#B0B7C0] px-2.5 py-1 text-[11px] font-semibold text-[#EA580C] hover:bg-[linear-gradient(135deg,#F97316,#EA580C)] hover:text-white hover:border-[#FDBA74]/75 shadow-[3px_3px_6px_#8d939a,-3px_-3px_6px_#dce4ee] transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EA580C]/55'
                                  : isEarth
                                    ? 'rounded-full border border-[rgba(249,115,22,0.75)] bg-[#635E57] px-2.5 py-1 text-[11px] font-bold text-[#FFFBEB] hover:text-[#FDBA74] shadow-[5px_5px_10px_#383531,-4px_-4px_8px_#7e7870,0_0_8px_rgba(249,115,22,0.18)] transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F97316]/60'
                                    : isCosmicOrange
                                      ? 'rounded-full border border-[rgba(254,215,170,0.45)] bg-[#A6471E] px-2.5 py-1 text-[11px] font-bold text-[#FFFDF9] hover:text-[#FDE68A] shadow-[5px_5px_10px_#66250b,-4px_-4px_8px_#cf6233] transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FED7AA]/70'
                                      : 'rounded-full border border-white/15 bg-white/[0.08] hover:bg-white/[0.16] px-2.5 py-1 text-[11px] font-medium text-sky-200 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300/60'
                          }
                        >
                          Chèn vào khung
                        </button>
                      </div>
                      <p className={'w-full block whitespace-normal break-words leading-relaxed ' + (isNeu ? 'text-[#1E293B]' : isNavyOrange ? 'text-[#F8FAFC]' : isCement ? 'text-[#7C2D12]' : isEarth ? 'font-semibold text-[#FFFBEB]' : isCosmicOrange ? 'font-semibold text-[#FFFDF9]' : 'text-slate-100')}>
                        {liveModelText}
                      </p>
                    </div>
                  )}
                </div>
              )}

              {/* Compact Background Music Mixer Row */}
              <div
                className={
                  'mt-4 pt-4 border-t ' +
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
                <div
                  className={
                    isNeu
                      ? 'rounded-[18px] border border-white/50 bg-[#E6ECF5] px-4 py-2.5 shadow-[inset_4px_4px_8px_#c8d0e0,inset_-4px_-4px_8px_#ffffff]'
                      : isNavyOrange
                        ? 'rounded-[18px] border border-[rgba(249,115,22,0.5)] bg-[#111C35] px-4 py-2.5 shadow-[inset_4px_4px_8px_#091022,inset_-3px_-3px_7px_#1f3363]'
                        : isCement
                          ? 'rounded-[18px] border border-[rgba(234,88,12,0.65)] bg-[#B0B7C0] px-4 py-2.5 shadow-[inset_4px_4px_8px_#8d939a,inset_-4px_-4px_8px_#dce4ee]'
                          : isEarth
                            ? 'rounded-[18px] border border-[rgba(249,115,22,0.75)] bg-[#4E4A44] px-4 py-2.5 shadow-[inset_5px_5px_10px_#383531,inset_-4px_-4px_9px_#7e7870,0_0_10px_rgba(249,115,22,0.18)]'
                            : isCosmicOrange
                              ? 'rounded-[18px] border border-[rgba(254,215,170,0.45)] bg-[#873512] px-4 py-2.5 shadow-[inset_5px_5px_10px_#66250b,inset_-4px_-4px_9px_#cf6233]'
                              : 'rounded-[18px] border border-t-white/25 border-white/12 bg-slate-950/35 backdrop-blur-xl px-4 py-2.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.14)]'
                  }
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <svg
                        className={
                          'h-4 w-4 shrink-0 transition-colors ' +
                          (isNeu
                            ? bgmEnabled
                              ? 'text-[#2456D3]'
                              : 'text-[#64748B]'
                            : isNavyOrange
                              ? bgmEnabled
                                ? 'text-[#FB923C]'
                                : 'text-[#CBD5E1]'
                              : isCement
                                ? bgmEnabled
                                  ? 'text-[#EA580C]'
                                  : 'text-[#9A3412]'
                                : isEarth
                                  ? 'text-[#FDBA74]'
                                  : isCosmicOrange
                                    ? 'text-[#FDE68A]'
                                    : bgmEnabled
                                      ? 'text-sky-300'
                                      : 'text-slate-300/75')
                        }
                        fill="none"
                        viewBox="0 0 24 24"
                        stroke="currentColor"
                        strokeWidth={2}
                        aria-hidden="true"
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          d="M9 19V6l12-2v13M9 19a2 2 0 11-4 0 2 2 0 014 0zm12-2a2 2 0 11-4 0 2 2 0 014 0z"
                        />
                      </svg>
                      <span
                        className={
                          'text-xs sm:text-sm font-semibold ' +
                          (isNeu ? 'text-[#1E293B]' : isNavyOrange ? 'text-[#F8FAFC]' : isCement ? 'text-[#EA580C]' : isEarth ? 'font-bold text-[#FFFBEB]' : isCosmicOrange ? 'font-bold text-[#FFFDF9]' : 'text-white')
                        }
                      >
                        Nhạc nền
                      </span>
                      <span
                        className={
                          'hidden sm:inline text-xs truncate ' +
                          (isNeu ? 'text-[#64748B]' : isNavyOrange ? 'text-[#CBD5E1]' : isCement ? 'text-[#7C2D12]' : isEarth ? 'font-semibold text-[#FDBA74]' : isCosmicOrange ? 'font-semibold text-[#FDE68A]' : 'text-slate-300/70')
                        }
                      >
                        {bgmEnabled
                          ? 'Tự trộn ngay trên trình duyệt (0 API)'
                          : 'Chèn nhạc nền tự động theo ngữ cảnh'}
                      </span>
                    </div>

                    <button
                      type="button"
                      role="switch"
                      aria-checked={bgmEnabled}
                      aria-label="Bật hoặc tắt nhạc nền tự động"
                      onClick={() => setBgmEnabled((prev) => !prev)}
                      className={
                        'relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 ' +
                        (isNeu
                          ? 'focus-visible:ring-[#2456D3]/50 ' +
                            (bgmEnabled
                              ? 'bg-[#2456D3] border-[#2456D3]'
                              : 'bg-[#cbd5e1] border-white/60')
                          : isNavyOrange
                            ? 'focus-visible:ring-[#F97316]/60 ' +
                              (bgmEnabled
                                ? 'bg-[linear-gradient(135deg,#F97316,#EA580C)] border-[#FDBA74]/70 shadow-[0_0_8px_rgba(249,115,22,0.4)]'
                                : 'bg-[#091022] border-[rgba(249,115,22,0.45)]')
                            : isCement
                              ? 'focus-visible:ring-[#EA580C]/55 ' +
                                (bgmEnabled
                                  ? 'bg-[linear-gradient(135deg,#F97316,#EA580C)] border-[#FDBA74]/75'
                                  : 'bg-[#8d939a]/65 border-[rgba(234,88,12,0.55)]')
                              : isEarth
                                ? 'focus-visible:ring-[#F97316]/60 ' +
                                  (bgmEnabled
                                    ? 'bg-[linear-gradient(135deg,#F97316,#EA580C)] border-[#FDBA74]/80 shadow-[0_0_10px_rgba(249,115,22,0.35)]'
                                    : 'bg-[#383531] border-[rgba(249,115,22,0.65)]')
                                : isCosmicOrange
                                  ? 'focus-visible:ring-[#FED7AA]/70 ' +
                                    (bgmEnabled
                                      ? 'bg-[#18181B] border-[rgba(254,215,170,0.5)]'
                                      : 'bg-[#66250b] border-[rgba(254,215,170,0.45)]')
                                  : 'focus-visible:ring-sky-300/70 ' +
                                    (bgmEnabled
                                      ? 'bg-sky-500 border-sky-300/60'
                                      : 'bg-slate-700/80 border-white/20'))
                      }
                    >
                      <span
                        className={
                          'pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow transition duration-200 ' +
                          (bgmEnabled ? 'translate-x-5' : 'translate-x-0.5')
                        }
                      />
                    </button>
                  </div>

                  <div
                    className={
                      'grid transition-all duration-200 ease-out ' +
                      (bgmEnabled
                        ? 'grid-rows-[1fr] opacity-100 mt-3 pt-3 border-t ' +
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
                                    : 'border-white/10')
                        : 'grid-rows-[0fr] opacity-0 pointer-events-none')
                    }
                    aria-hidden={!bgmEnabled}
                  >
                    <div className={bgmDropdownOpen ? 'overflow-visible' : 'overflow-hidden'}>
                      <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                        <div ref={bgmComboboxRef} className="relative flex-1 min-w-0">
                          <input
                            type="text"
                            role="combobox"
                            aria-expanded={bgmDropdownOpen}
                            aria-autocomplete="list"
                            aria-controls="bgm-suggestions-listbox"
                            value={bgmDescription}
                            onFocus={() => {
                              setBgmFilterActive(false);
                              setBgmDropdownOpen(true);
                            }}
                            onClick={() => {
                              if (!bgmDropdownOpen) {
                                setBgmFilterActive(false);
                                setBgmDropdownOpen(true);
                              }
                            }}
                            onChange={(e) => {
                              setBgmDescription(e.target.value);
                              setBgmFilterActive(true);
                              setBgmDropdownOpen(true);
                            }}
                            tabIndex={bgmEnabled ? 0 : -1}
                            placeholder="Mô tả nhạc nền: vd piano buồn, guitar vui tươi, tin tức..."
                            aria-label="Mô tả thể loại nhạc nền"
                            className={
                              isNeu
                                ? 'w-full rounded-[14px] border border-white/50 bg-[#E6ECF5] px-3.5 py-2 text-xs sm:text-sm text-[#1E293B] placeholder:text-[#64748B]/75 shadow-[inset_3px_3px_6px_#c8d0e0,inset_-3px_-3px_6px_#ffffff] focus:outline-none focus:ring-2 focus:ring-[#2456D3]/45'
                                : isNavyOrange
                                  ? 'w-full rounded-[14px] border border-[rgba(249,115,22,0.6)] bg-[#111C35] px-3.5 py-2 text-xs sm:text-sm text-[#F8FAFC] placeholder:text-[#CBD5E1]/65 shadow-[inset_4px_4px_8px_#091022,inset_-3px_-3px_7px_#1f3363] focus:outline-none focus:border-[#F97316] focus:ring-2 focus:ring-[#F97316]/40'
                                  : isCement
                                    ? 'w-full rounded-[14px] border border-[rgba(234,88,12,0.65)] bg-[#B0B7C0] px-3.5 py-2 text-xs sm:text-sm text-[#7C2D12] placeholder:text-[#9A3412]/75 shadow-[inset_3px_3px_6px_#8d939a,inset_-3px_-3px_6px_#dce4ee] focus:outline-none focus:ring-2 focus:ring-[#EA580C]/45'
                                    : isEarth
                                      ? 'w-full rounded-[14px] border border-[rgba(249,115,22,0.75)] bg-[#4E4A44] px-3.5 py-2 text-xs sm:text-sm font-semibold text-[#FFFBEB] placeholder:text-[#FDBA74]/75 shadow-[inset_5px_5px_10px_#383531,inset_-4px_-4px_9px_#7e7870,0_0_10px_rgba(249,115,22,0.18)] focus:outline-none focus:border-[#F97316] focus:ring-2 focus:ring-[#F97316]/45'
                                      : isCosmicOrange
                                        ? 'w-full rounded-[14px] border border-[rgba(254,215,170,0.45)] bg-[#873512] px-3.5 py-2 text-xs sm:text-sm font-semibold text-[#FFFDF9] placeholder:text-[#FDE68A]/70 shadow-[inset_5px_5px_10px_#66250b,inset_-4px_-4px_9px_#cf6233] focus:outline-none focus:border-[#FED7AA]/80 focus:ring-2 focus:ring-[#FDBA74]/45'
                                        : 'w-full rounded-[14px] border border-t-white/25 border-white/15 bg-white/[0.06] px-3.5 py-2 text-xs sm:text-sm text-white placeholder:text-slate-300/55 focus:outline-none focus:ring-2 focus:ring-sky-300/60 focus:border-sky-200/50'
                            }
                          />

                          {bgmEnabled && bgmDropdownOpen && (
                            <div
                              id="bgm-suggestions-listbox"
                              role="listbox"
                              aria-label="Gợi ý nhạc nền"
                              className={
                                isNeu
                                  ? 'absolute left-0 right-0 bottom-full mb-2 z-40 max-h-64 sm:max-h-72 overflow-y-auto rounded-[18px] border border-white/70 bg-[#E6ECF5] p-2 shadow-[10px_10px_24px_#b8c2d4,-8px_-8px_20px_#ffffff] space-y-2'
                                  : isNavyOrange
                                    ? 'absolute left-0 right-0 bottom-full mb-2 z-40 max-h-64 sm:max-h-72 overflow-y-auto rounded-[18px] border border-[rgba(249,115,22,0.65)] bg-[#162447] p-2 shadow-[8px_8px_20px_#091022,-4px_-4px_12px_#1f3363,0_0_16px_rgba(249,115,22,0.18)] space-y-2'
                                    : isCement
                                      ? 'absolute left-0 right-0 bottom-full mb-2 z-40 max-h-64 sm:max-h-72 overflow-y-auto rounded-[18px] border border-[rgba(234,88,12,0.65)] bg-[#B0B7C0] p-2 shadow-[8px_8px_18px_#8d939a,-6px_-6px_14px_#dce4ee] space-y-2'
                                      : isEarth
                                        ? 'absolute left-0 right-0 bottom-full mb-2 z-40 max-h-64 sm:max-h-72 overflow-y-auto rounded-[18px] border border-[rgba(249,115,22,0.75)] bg-[#635E57] p-2 shadow-[10px_10px_20px_#383531,-6px_-6px_14px_#7e7870,0_0_10px_rgba(249,115,22,0.18)] space-y-2'
                                        : isCosmicOrange
                                          ? 'absolute left-0 right-0 bottom-full mb-2 z-40 max-h-64 sm:max-h-72 overflow-y-auto rounded-[18px] border border-[rgba(254,215,170,0.45)] bg-[#A6471E] p-2 shadow-[9px_9px_18px_#66250b,-6px_-6px_14px_#cf6233] space-y-2'
                                          : 'absolute left-0 right-0 bottom-full mb-2 z-40 max-h-64 sm:max-h-72 overflow-y-auto rounded-[18px] border border-t-white/35 border-l-white/20 border-r-white/15 border-b-white/10 bg-[#091229]/95 backdrop-blur-3xl backdrop-saturate-150 p-2 shadow-[inset_0_1px_0_rgba(255,255,255,0.28),0_20px_50px_-10px_rgba(0,0,0,0.85)] space-y-2'
                              }
                            >
                              {filteredBgmGroups.length === 0 ? (
                                <div
                                  className={
                                    'px-3 py-2.5 text-xs leading-relaxed ' +
                                    (isNeu ? 'text-[#64748B]' : isNavyOrange ? 'text-[#CBD5E1]' : isCement ? 'text-[#7C2D12]' : isEarth ? 'font-semibold text-[#FDBA74]' : isCosmicOrange ? 'font-semibold text-[#FDE68A]' : 'text-slate-300/80')
                                  }
                                >
                                  Không có gợi ý trùng khớp — ứng dụng sẽ tự phối nhạc theo mô tả bạn vừa nhập.
                                </div>
                              ) : (
                                filteredBgmGroups.map((group) => (
                                  <div key={group.category} className="space-y-1">
                                    <div
                                      className={
                                        'px-2.5 pt-1 text-[11px] font-bold uppercase tracking-wider ' +
                                        (isNeu ? 'text-[#2456D3]' : isNavyOrange ? 'text-[#FB923C]' : isCement ? 'text-[#EA580C]' : isEarth ? 'text-[#FDBA74]' : isCosmicOrange ? 'text-[#FDE68A]' : 'text-sky-300/90')
                                      }
                                    >
                                      {group.category}
                                    </div>
                                    <div className="space-y-0.5">
                                      {group.items.map((item) => {
                                        const isSelected = bgmDescription.trim() === item;
                                        return (
                                          <button
                                            key={item}
                                            type="button"
                                            role="option"
                                            aria-selected={isSelected}
                                            onClick={() => {
                                              setBgmDescription(item);
                                              setBgmFilterActive(false);
                                              setBgmDropdownOpen(false);
                                            }}
                                            className={
                                              'w-full text-left rounded-[12px] px-3 py-2 text-xs sm:text-[13px] leading-snug transition-colors ' +
                                              (isNeu
                                                ? isSelected
                                                  ? 'bg-[#2456D3] text-white font-medium'
                                                  : 'text-[#1E293B] hover:bg-white/60 border border-transparent'
                                                : isNavyOrange
                                                  ? isSelected
                                                    ? 'bg-[linear-gradient(135deg,#F97316,#EA580C)] text-white font-medium border border-[#FDBA74]/60'
                                                    : 'text-[#F8FAFC] hover:bg-[#111C35] hover:text-[#FB923C] border border-transparent'
                                                  : isCement
                                                    ? isSelected
                                                      ? 'bg-[linear-gradient(135deg,#F97316,#EA580C)] text-white font-medium border border-[#FDBA74]/75'
                                                      : 'text-[#7C2D12] hover:bg-[#EA580C]/10 hover:text-[#EA580C] border border-transparent'
                                                    : isEarth
                                                      ? isSelected
                                                        ? 'bg-[linear-gradient(135deg,#F97316,#EA580C)] text-white font-bold border border-[#FDBA74]/80'
                                                        : 'text-[#FFFBEB] font-semibold hover:bg-[#4E4A44] hover:text-[#FDBA74] border border-transparent'
                                                      : isCosmicOrange
                                                        ? isSelected
                                                          ? 'bg-[#18181B] text-[#FDBA74] font-bold border border-[rgba(254,215,170,0.5)]'
                                                          : 'text-[#FFFDF9] font-semibold hover:bg-[#873512] hover:text-[#FDE68A] border border-transparent'
                                                        : isSelected
                                                          ? 'bg-sky-500/25 text-white font-medium border border-sky-300/35'
                                                          : 'text-slate-200/90 hover:bg-white/[0.1] hover:text-white border border-transparent')
                                            }
                                          >
                                            {item}
                                          </button>
                                        );
                                      })}
                                    </div>
                                  </div>
                                ))
                              )}
                            </div>
                          )}
                        </div>

                        <div className="flex items-center gap-2.5 sm:w-52 shrink-0">
                          <label
                            htmlFor="bgm-volume-range"
                            className={
                              'text-xs font-medium whitespace-nowrap ' +
                              (isNeu ? 'text-[#1E293B]' : isNavyOrange ? 'text-[#F8FAFC]' : isCement ? 'text-[#EA580C]' : isEarth ? 'font-bold text-[#FFFBEB]' : isCosmicOrange ? 'font-bold text-[#FFFDF9]' : 'text-slate-200/90')
                            }
                          >
                            Âm lượng
                          </label>
                          <input
                            id="bgm-volume-range"
                            type="range"
                            min={0}
                            max={100}
                            step={1}
                            tabIndex={bgmEnabled ? 0 : -1}
                            value={bgmVolume}
                            onChange={(e) => setBgmVolume(parseInt(e.target.value, 10))}
                            className={
                              'w-full h-1.5 rounded-full cursor-pointer ' +
                              (isNeu
                                ? 'bg-[#cfd8e6] accent-[#2456D3]'
                                : isNavyOrange
                                  ? 'bg-[#091022] accent-[#F97316]'
                                  : isCement
                                    ? 'bg-[#8d939a]/45 accent-[#EA580C]'
                                    : isEarth
                                      ? 'bg-[#4E4A44] accent-[#F97316]'
                                      : isCosmicOrange
                                        ? 'bg-[#66250b] accent-[#18181B]'
                                        : 'bg-white/15 accent-sky-400')
                            }
                          />
                          <span
                            className={
                              'font-mono tabular-nums text-xs font-semibold w-9 text-right shrink-0 ' +
                              (isNeu ? 'text-[#2456D3]' : isNavyOrange ? 'text-[#FB923C]' : isCement ? 'text-[#EA580C]' : isEarth ? 'font-bold text-[#FDBA74]' : isCosmicOrange ? 'font-bold text-[#FDE68A]' : 'text-sky-300')
                            }
                          >
                            {bgmVolume}%
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              <div className="mt-4 flex flex-wrap gap-3 items-center justify-between">
                <div className="flex flex-wrap gap-3">
                  <Button
                    type="button"
                    onClick={handleSynthesize}
                    disabled={loading || !text.trim()}
                    loading={loading}
                    className="px-7 py-3.5 text-sm sm:text-base font-bold"
                  >
                    Tạo giọng nói ngay
                  </Button>
                  <Button
                    type="button"
                    variant="liquid"
                    onClick={handleDownload}
                    disabled={!audioUrl}
                    className="px-6 py-3.5"
                  >
                    Tải file (.wav)
                  </Button>
                  <Button
                    type="button"
                    variant="liquid"
                    onClick={handleDownloadSrt}
                    disabled={!audioUrl}
                    aria-label="Tải file phụ đề SRT chuẩn CapCut"
                    className="px-5 py-3.5 gap-2"
                  >
                    <svg
                      className={
                        'h-4 w-4 shrink-0 ' +
                        (isNeu
                          ? 'text-[#2456D3]'
                          : isNavyOrange
                            ? 'text-[#FB923C]'
                            : isCement
                              ? 'text-[#EA580C]'
                              : isEarth
                                ? 'text-[#FDBA74]'
                                : isCosmicOrange
                                  ? 'text-[#FDE68A]'
                                  : 'text-sky-200')
                      }
                      fill="none"
                      viewBox="0 0 24 24"
                      stroke="currentColor"
                      strokeWidth={2}
                      aria-hidden="true"
                    >
                      <rect x="2.5" y="5" width="19" height="14" rx="2.5" strokeLinecap="round" strokeLinejoin="round" />
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        d="M10.5 10.25a2 2 0 100 3.5m5.75-3.5a2 2 0 100 3.5"
                      />
                    </svg>
                    <span>Tải phụ đề (.srt)</span>
                  </Button>
                  <Button
                    type="button"
                    variant="liquid"
                    onClick={handleShareAudio}
                    disabled={!audioUrl || sharingAudio}
                    aria-label="Chia sẻ file âm thanh WAV"
                    className="px-5 py-3.5 gap-2"
                  >
                    <svg
                      className={
                        'h-4 w-4 shrink-0 ' +
                        (isNeu
                          ? 'text-[#2456D3]'
                          : isNavyOrange
                            ? 'text-[#FB923C]'
                            : isCement
                              ? 'text-[#EA580C]'
                              : isEarth
                                ? 'text-[#FDBA74]'
                                : isCosmicOrange
                                  ? 'text-[#FDE68A]'
                                  : 'text-sky-200')
                      }
                      fill="none"
                      viewBox="0 0 24 24"
                      stroke="currentColor"
                      strokeWidth={2}
                      aria-hidden="true"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        d="M8.684 13.342C8.886 12.938 9 12.482 9 12c0-.482-.114-.938-.316-1.342m0 2.684a3 3 0 110-2.684m0 2.684l6.632 3.316m-6.632-6l6.632-3.316m0 0a3 3 0 105.367-2.684 3 3 0 00-5.367 2.684zm0 9.316a3 3 0 105.368 2.684 3 3 0 00-5.368-2.684z"
                      />
                    </svg>
                    <span>Chia sẻ</span>
                  </Button>
                </div>

                {audioUrl && (
                  <div
                    className={
                      isNeu
                        ? 'flex-grow min-w-[250px] max-w-md rounded-full border border-white/60 bg-[#E6ECF5] px-4 py-1.5 shadow-[inset_4px_4px_8px_#c8d0e0,inset_-4px_-4px_8px_#ffffff]'
                        : isNavyOrange
                          ? 'flex-grow min-w-[250px] max-w-md rounded-full border border-[rgba(249,115,22,0.65)] bg-[#111C35] px-4 py-1.5 shadow-[inset_4px_4px_8px_#091022,inset_-3px_-3px_7px_#1f3363,0_0_10px_rgba(249,115,22,0.12)]'
                          : isCement
                            ? 'flex-grow min-w-[250px] max-w-md rounded-full border border-[rgba(234,88,12,0.65)] bg-[#B0B7C0] px-4 py-1.5 shadow-[inset_4px_4px_8px_#8d939a,inset_-4px_-4px_8px_#dce4ee]'
                            : isEarth
                              ? 'flex-grow min-w-[250px] max-w-md rounded-full border border-[rgba(249,115,22,0.75)] bg-[#4E4A44] px-4 py-1.5 shadow-[inset_5px_5px_10px_#383531,inset_-4px_-4px_9px_#7e7870,0_0_10px_rgba(249,115,22,0.18)]'
                              : isCosmicOrange
                                ? 'flex-grow min-w-[250px] max-w-md rounded-full border border-[rgba(254,215,170,0.45)] bg-[#873512] px-4 py-1.5 shadow-[inset_5px_5px_10px_#66250b,inset_-4px_-4px_9px_#cf6233]'
                                : 'flex-grow min-w-[250px] max-w-md rounded-full border border-t-white/35 border-white/15 bg-gradient-to-b from-white/[0.12] to-white/[0.04] backdrop-blur-2xl px-4 py-1.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.3),0_12px_32px_rgba(0,0,0,0.35)]'
                    }
                  >
                    <audio
                      ref={audioRef}
                      src={audioUrl}
                      controls
                      className={'w-full h-10 ' + (isNeu || isCement ? '[color-scheme:light]' : '[color-scheme:dark]')}
                    />
                  </div>
                )}
              </div>

              {error && (
                <div
                  role="alert"
                  className={
                    isNeu
                      ? 'mt-4 rounded-[18px] border border-red-200 bg-red-50/95 p-4 text-sm font-medium text-red-700 shadow-[6px_6px_14px_#c8d0e0,-6px_-6px_14px_#ffffff] space-y-2.5'
                      : isNavyOrange
                        ? 'mt-4 rounded-[18px] border border-red-500/60 bg-[#162447] p-4 text-sm font-medium text-red-200 shadow-[5px_5px_12px_#091022,-3px_-3px_9px_#1f3363,0_0_12px_rgba(239,68,68,0.18)] space-y-2.5'
                        : isCement
                          ? 'mt-4 rounded-[18px] border border-[rgba(234,88,12,0.85)] bg-[#B0B7C0] p-4 text-sm font-semibold text-[#7C2D12] shadow-[inset_4px_4px_8px_#8d939a,inset_-4px_-4px_8px_#dce4ee] space-y-2.5'
                          : isEarth
                            ? 'mt-4 rounded-[18px] border border-[rgba(249,115,22,0.85)] bg-[#4E4A44] p-4 text-sm font-bold text-[#FFFBEB] shadow-[inset_5px_5px_10px_#383531,inset_-4px_-4px_9px_#7e7870,0_0_10px_rgba(249,115,22,0.22)] space-y-2.5'
                            : isCosmicOrange
                              ? 'mt-4 rounded-[18px] border border-[rgba(254,215,170,0.65)] bg-[#873512] p-4 text-sm font-bold text-[#FFFDF9] shadow-[inset_5px_5px_10px_#66250b,inset_-4px_-4px_9px_#cf6233] space-y-2.5'
                              : 'mt-4 rounded-[18px] border border-t-red-300/45 border-red-400/30 bg-red-500/20 backdrop-blur-2xl p-4 text-sm font-medium text-red-100 shadow-[inset_0_1px_0_rgba(255,255,255,0.2)] space-y-2.5'
                  }
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <svg
                      className={
                        'h-5 w-5 shrink-0 mt-0.5 ' +
                        (isNeu ? 'text-red-500' : isCement ? 'text-[#EA580C]' : isEarth ? 'text-[#FDBA74]' : isCosmicOrange ? 'text-[#FDE68A]' : 'text-red-200')
                      }
                      xmlns="http://www.w3.org/2000/svg"
                      viewBox="0 0 20 20"
                      fill="currentColor"
                      aria-hidden="true"
                    >
                      <path
                        fillRule="evenodd"
                        d="M8.485 2.495c.673-1.167 2.357-1.167 3.03 0l6.28 10.875c.673 1.167-.17 2.625-1.516 2.625H3.72c-1.347 0-2.189-1.458-1.515-2.625L8.485 2.495zM10 6a.75.75 0 01.75.75v3.5a.75.75 0 01-1.5 0v-3.5A.75.75 0 0110 6zm0 9a1 1 0 100-2 1 1 0 000 2z"
                        clipRule="evenodd"
                      />
                    </svg>
                    <div className="space-y-2 flex-1 min-w-0">
                      <p className="leading-relaxed break-words [overflow-wrap:anywhere]">
                        {error}
                      </p>
                      {(error.includes('API Key') || error.includes('hết lượt')) && (
                        <button
                          type="button"
                          onClick={() => {
                            setMenuInitialTab('apikeys');
                            setMenuOpen(true);
                          }}
                          className={
                            isNeu
                              ? 'inline-flex items-center gap-1.5 rounded-full bg-[#2456D3] hover:bg-[#1e49b8] px-3.5 py-1.5 text-xs font-semibold text-white transition-colors'
                              : isNavyOrange
                                ? 'inline-flex items-center gap-1.5 rounded-full border border-[#FDBA74]/70 bg-[linear-gradient(135deg,#F97316,#EA580C)] hover:brightness-110 px-3.5 py-1.5 text-xs font-semibold text-white transition-all shadow-[0_0_10px_rgba(249,115,22,0.28)]'
                                : isCement
                                  ? 'inline-flex items-center gap-1.5 rounded-full border border-[#FDBA74]/75 bg-[linear-gradient(135deg,#F97316,#EA580C)] hover:brightness-110 px-3.5 py-1.5 text-xs font-semibold text-white transition-all shadow-[4px_4px_8px_#8d939a,-3px_-3px_6px_#dce4ee]'
                                  : isEarth
                                    ? 'inline-flex items-center gap-1.5 rounded-full border border-[#FDBA74]/80 bg-[linear-gradient(135deg,#F97316,#EA580C)] hover:brightness-110 px-3.5 py-1.5 text-xs font-bold text-white transition-all shadow-[6px_6px_12px_#383531,-3px_-3px_8px_#7e7870,0_0_10px_rgba(249,115,22,0.3)]'
                                    : isCosmicOrange
                                      ? 'inline-flex items-center gap-1.5 rounded-full border border-[rgba(254,215,170,0.5)] bg-[#18181B] hover:bg-[#27272A] px-3.5 py-1.5 text-xs font-bold text-[#FDBA74] transition-all shadow-[6px_6px_14px_#66250b,-4px_-4px_10px_#cf6233]'
                                      : 'inline-flex items-center gap-1.5 rounded-full border border-sky-300/45 bg-sky-500/25 hover:bg-sky-500/40 px-3.5 py-1.5 text-xs font-semibold text-white transition-colors'
                          }
                        >
                          Mở Quản lý API Key
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </LiquidCard>
          </div>
        </div>

        {/* Introductory Info & Capabilities Section Moved Below */}
        <section
          className={
            isNeu
              ? 'relative overflow-hidden rounded-[24px] border border-white/60 bg-[#E6ECF5] p-6 text-center space-y-5 shadow-[8px_8px_16px_#c8d0e0,-8px_-8px_16px_#ffffff]'
              : isNavyOrange
                ? 'relative overflow-hidden rounded-[24px] border border-[rgba(249,115,22,0.65)] bg-[#162447] p-6 text-center space-y-5 shadow-[7px_7px_14px_#091022,-5px_-5px_12px_#1f3363,0_0_12px_rgba(249,115,22,0.15)]'
                : isCement
                  ? 'relative overflow-hidden rounded-[24px] border border-[rgba(234,88,12,0.65)] bg-[#B0B7C0] p-6 text-center space-y-5 shadow-[7px_7px_14px_#8d939a,-7px_-7px_14px_#dce4ee]'
                  : isEarth
                    ? 'relative overflow-hidden rounded-[24px] border border-[rgba(249,115,22,0.75)] bg-[#635E57] p-6 text-center space-y-5 shadow-[10px_10px_20px_#383531,-6px_-6px_14px_#7e7870,0_0_10px_rgba(249,115,22,0.18)]'
                    : isCosmicOrange
                      ? 'relative overflow-hidden rounded-[26px] border border-[rgba(254,215,170,0.45)] bg-[#A6471E] p-6 text-center space-y-5 shadow-[9px_9px_18px_#66250b,-6px_-6px_14px_#cf6233]'
                      : 'relative overflow-hidden rounded-[28px] border border-t-white/35 border-white/15 bg-gradient-to-br from-white/[0.1] via-white/[0.05] to-white/[0.02] backdrop-blur-2xl backdrop-saturate-150 p-6 text-center space-y-5 shadow-[inset_0_1.5px_1px_rgba(255,255,255,0.3),0_20px_50px_rgba(0,0,0,0.45)]'
          }
        >
          <div className="space-y-2">
            <h2
              className={
                'text-lg sm:text-xl font-bold ' +
                (isNeu ? 'text-[#1E293B]' : isNavyOrange ? 'text-[#F8FAFC]' : isCement ? 'text-[#EA580C]' : isEarth ? 'font-extrabold text-[#FFFBEB]' : isCosmicOrange ? 'font-extrabold text-[#FFFDF9]' : 'text-white')
              }
            >
              GIỌNG NÓI VIỆT — Ứng dụng tạo giọng nói cho người Việt
            </h2>
            <p
              className={
                'text-sm max-w-2xl mx-auto leading-relaxed ' +
                (isNeu ? 'text-[#64748B]' : isNavyOrange ? 'text-[#CBD5E1]' : isCement ? 'text-[#7C2D12]' : isEarth ? 'font-semibold text-[#FDBA74]' : isCosmicOrange ? 'font-semibold text-[#FDE68A]' : 'text-slate-200/85')
              }
            >
              Tổng hợp giọng nói tự nhiên đa sắc thái cho review phim, kể chuyện, bản tin và hội thoại. Hỗ trợ thu mẫu để sao chép giọng nói cá nhân và trò chuyện rảnh tay cùng AI Live.
            </p>
            <div
              className={
                'flex flex-wrap items-center justify-center gap-2 pt-1 text-xs font-medium ' +
                (isNeu ? 'text-[#2456D3]' : isNavyOrange ? 'text-[#FB923C]' : isCement ? 'text-[#EA580C] font-semibold' : isEarth ? 'font-bold text-[#FDBA74]' : isCosmicOrange ? 'font-bold text-[#FDE68A]' : 'text-sky-100/80')
              }
            >
              <span className="tabular-nums">40 Giọng Việt</span>
              <span aria-hidden="true" className={isNeu ? 'text-[#94a3b8]' : isNavyOrange ? 'text-[#CBD5E1]/60' : isCement ? 'text-[#EA580C]/65' : isEarth ? 'text-[#FDBA74]/70' : isCosmicOrange ? 'text-[#FDE68A]/70' : 'text-white/35'}>
                ·
              </span>
              <span className="tabular-nums">30 Ngôn Ngữ</span>
              <span aria-hidden="true" className={isNeu ? 'text-[#94a3b8]' : isNavyOrange ? 'text-[#CBD5E1]/60' : isCement ? 'text-[#EA580C]/65' : isEarth ? 'text-[#FDBA74]/70' : isCosmicOrange ? 'text-[#FDE68A]/70' : 'text-white/35'}>
                ·
              </span>
              <span className="font-mono tabular-nums">24 kHz WAV</span>
              <span aria-hidden="true" className={isNeu ? 'text-[#94a3b8]' : isNavyOrange ? 'text-[#CBD5E1]/60' : isCement ? 'text-[#EA580C]/65' : isEarth ? 'text-[#FDBA74]/70' : isCosmicOrange ? 'text-[#FDE68A]/70' : 'text-white/35'}>
                ·
              </span>
              <span>Sao chép giọng cá nhân</span>
            </div>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-4 gap-3.5">
            <div
              className={
                isNeu
                  ? 'relative overflow-hidden rounded-[20px] border border-white/60 bg-[#E6ECF5] p-4 text-center shadow-[6px_6px_12px_#c8d0e0,-6px_-6px_12px_#ffffff]'
                  : isNavyOrange
                    ? 'relative overflow-hidden rounded-[20px] border border-[rgba(249,115,22,0.55)] bg-[#111C35] p-4 text-center shadow-[inset_4px_4px_8px_#091022,inset_-3px_-3px_7px_#1f3363]'
                    : isCement
                      ? 'relative overflow-hidden rounded-[20px] border border-[rgba(234,88,12,0.65)] bg-[#B0B7C0] p-4 text-center shadow-[5px_5px_10px_#8d939a,-5px_-5px_10px_#dce4ee]'
                      : isEarth
                        ? 'relative overflow-hidden rounded-[20px] border border-[rgba(249,115,22,0.75)] bg-[#4E4A44] p-4 text-center shadow-[inset_5px_5px_10px_#383531,inset_-4px_-4px_9px_#7e7870,0_0_10px_rgba(249,115,22,0.18)]'
                        : isCosmicOrange
                          ? 'relative overflow-hidden rounded-[20px] border border-[rgba(254,215,170,0.45)] bg-[#873512] p-4 text-center shadow-[inset_5px_5px_10px_#66250b,inset_-4px_-4px_9px_#cf6233]'
                          : 'relative overflow-hidden rounded-[20px] border border-t-white/30 border-white/12 bg-white/[0.05] p-4 text-center shadow-[inset_0_1px_0_rgba(255,255,255,0.22)]'
              }
            >
              <div
                className={
                  'text-2xl sm:text-3xl font-bold font-mono tabular-nums ' +
                  (isNeu ? 'text-[#2456D3]' : isNavyOrange ? 'text-[#FB923C]' : isCement ? 'text-[#EA580C]' : isEarth ? 'font-extrabold text-[#FFFBEB]' : isCosmicOrange ? 'font-extrabold text-[#FFFDF9]' : 'text-cyan-200')
                }
              >
                40
              </div>
              <div
                className={
                  'text-xs font-medium mt-1 ' +
                  (isNeu ? 'text-[#64748B]' : isNavyOrange ? 'text-[#CBD5E1]' : isCement ? 'text-[#7C2D12]' : isEarth ? 'font-bold text-[#FDBA74]' : isCosmicOrange ? 'font-bold text-[#FDE68A]' : 'text-slate-200/80')
                }
              >
                Giọng Việt
              </div>
            </div>
            <div
              className={
                isNeu
                  ? 'relative overflow-hidden rounded-[20px] border border-white/60 bg-[#E6ECF5] p-4 text-center shadow-[6px_6px_12px_#c8d0e0,-6px_-6px_12px_#ffffff]'
                  : isNavyOrange
                    ? 'relative overflow-hidden rounded-[20px] border border-[rgba(249,115,22,0.55)] bg-[#111C35] p-4 text-center shadow-[inset_4px_4px_8px_#091022,inset_-3px_-3px_7px_#1f3363]'
                    : isCement
                      ? 'relative overflow-hidden rounded-[20px] border border-[rgba(234,88,12,0.65)] bg-[#B0B7C0] p-4 text-center shadow-[5px_5px_10px_#8d939a,-5px_-5px_10px_#dce4ee]'
                      : isEarth
                        ? 'relative overflow-hidden rounded-[20px] border border-[rgba(249,115,22,0.75)] bg-[#4E4A44] p-4 text-center shadow-[inset_5px_5px_10px_#383531,inset_-4px_-4px_9px_#7e7870,0_0_10px_rgba(249,115,22,0.18)]'
                        : isCosmicOrange
                          ? 'relative overflow-hidden rounded-[20px] border border-[rgba(254,215,170,0.45)] bg-[#873512] p-4 text-center shadow-[inset_5px_5px_10px_#66250b,inset_-4px_-4px_9px_#cf6233]'
                          : 'relative overflow-hidden rounded-[20px] border border-t-white/30 border-white/12 bg-white/[0.05] p-4 text-center shadow-[inset_0_1px_0_rgba(255,255,255,0.22)]'
              }
            >
              <div
                className={
                  'text-2xl sm:text-3xl font-bold font-mono tabular-nums ' +
                  (isNeu ? 'text-[#2456D3]' : isNavyOrange ? 'text-[#FB923C]' : isCement ? 'text-[#EA580C]' : isEarth ? 'font-extrabold text-[#FFFBEB]' : isCosmicOrange ? 'font-extrabold text-[#FFFDF9]' : 'text-sky-200')
                }
              >
                30
              </div>
              <div
                className={
                  'text-xs font-medium mt-1 ' +
                  (isNeu ? 'text-[#64748B]' : isNavyOrange ? 'text-[#CBD5E1]' : isCement ? 'text-[#7C2D12]' : isEarth ? 'font-bold text-[#FDBA74]' : isCosmicOrange ? 'font-bold text-[#FDE68A]' : 'text-slate-200/80')
                }
              >
                Ngôn ngữ
              </div>
            </div>
            <div
              className={
                isNeu
                  ? 'relative overflow-hidden rounded-[20px] border border-white/60 bg-[#E6ECF5] p-4 text-center shadow-[6px_6px_12px_#c8d0e0,-6px_-6px_12px_#ffffff]'
                  : isNavyOrange
                    ? 'relative overflow-hidden rounded-[20px] border border-[rgba(249,115,22,0.55)] bg-[#111C35] p-4 text-center shadow-[inset_4px_4px_8px_#091022,inset_-3px_-3px_7px_#1f3363]'
                    : isCement
                      ? 'relative overflow-hidden rounded-[20px] border border-[rgba(234,88,12,0.65)] bg-[#B0B7C0] p-4 text-center shadow-[5px_5px_10px_#8d939a,-5px_-5px_10px_#dce4ee]'
                      : isEarth
                        ? 'relative overflow-hidden rounded-[20px] border border-[rgba(249,115,22,0.75)] bg-[#4E4A44] p-4 text-center shadow-[inset_5px_5px_10px_#383531,inset_-4px_-4px_9px_#7e7870,0_0_10px_rgba(249,115,22,0.18)]'
                        : isCosmicOrange
                          ? 'relative overflow-hidden rounded-[20px] border border-[rgba(254,215,170,0.45)] bg-[#873512] p-4 text-center shadow-[inset_5px_5px_10px_#66250b,inset_-4px_-4px_9px_#cf6233]'
                          : 'relative overflow-hidden rounded-[20px] border border-t-white/30 border-white/12 bg-white/[0.05] p-4 text-center shadow-[inset_0_1px_0_rgba(255,255,255,0.22)]'
              }
            >
              <div
                className={
                  'text-2xl sm:text-3xl font-bold font-mono tabular-nums ' +
                  (isNeu ? 'text-[#2456D3]' : isNavyOrange ? 'text-[#FB923C]' : isCement ? 'text-[#EA580C]' : isEarth ? 'font-extrabold text-[#FFFBEB]' : isCosmicOrange ? 'font-extrabold text-[#FFFDF9]' : 'text-emerald-200')
                }
              >
                24k
              </div>
              <div
                className={
                  'text-xs font-medium mt-1 ' +
                  (isNeu ? 'text-[#64748B]' : isNavyOrange ? 'text-[#CBD5E1]' : isCement ? 'text-[#7C2D12]' : isEarth ? 'font-bold text-[#FDBA74]' : isCosmicOrange ? 'font-bold text-[#FDE68A]' : 'text-slate-200/80')
                }
              >
                Sampling Rate
              </div>
            </div>
            <div
              className={
                isNeu
                  ? 'relative overflow-hidden rounded-[20px] border border-white/60 bg-[#E6ECF5] p-4 text-center shadow-[6px_6px_12px_#c8d0e0,-6px_-6px_12px_#ffffff]'
                  : isNavyOrange
                    ? 'relative overflow-hidden rounded-[20px] border border-[rgba(249,115,22,0.55)] bg-[#111C35] p-4 text-center shadow-[inset_4px_4px_8px_#091022,inset_-3px_-3px_7px_#1f3363]'
                    : isCement
                      ? 'relative overflow-hidden rounded-[20px] border border-[rgba(234,88,12,0.65)] bg-[#B0B7C0] p-4 text-center shadow-[5px_5px_10px_#8d939a,-5px_-5px_10px_#dce4ee]'
                      : isEarth
                        ? 'relative overflow-hidden rounded-[20px] border border-[rgba(249,115,22,0.75)] bg-[#4E4A44] p-4 text-center shadow-[inset_5px_5px_10px_#383531,inset_-4px_-4px_9px_#7e7870,0_0_10px_rgba(249,115,22,0.18)]'
                        : isCosmicOrange
                          ? 'relative overflow-hidden rounded-[20px] border border-[rgba(254,215,170,0.45)] bg-[#873512] p-4 text-center shadow-[inset_5px_5px_10px_#66250b,inset_-4px_-4px_9px_#cf6233]'
                          : 'relative overflow-hidden rounded-[20px] border border-t-white/30 border-white/12 bg-white/[0.05] p-4 text-center shadow-[inset_0_1px_0_rgba(255,255,255,0.22)]'
              }
            >
              <div
                className={
                  'text-2xl sm:text-3xl font-bold font-mono tabular-nums ' +
                  (isNeu ? 'text-[#2456D3]' : isNavyOrange ? 'text-[#FB923C]' : isCement ? 'text-[#EA580C]' : isEarth ? 'font-extrabold text-[#FFFBEB]' : isCosmicOrange ? 'font-extrabold text-[#FFFDF9]' : 'text-indigo-200')
                }
              >
                AI
              </div>
              <div
                className={
                  'text-xs font-medium mt-1 ' +
                  (isNeu ? 'text-[#64748B]' : isNavyOrange ? 'text-[#CBD5E1]' : isCement ? 'text-[#7C2D12]' : isEarth ? 'font-bold text-[#FDBA74]' : isCosmicOrange ? 'font-bold text-[#FDE68A]' : 'text-slate-200/80')
                }
              >
                Sao chép & Pitch
              </div>
            </div>
          </div>

          <footer
            className={
              'pt-3 border-t text-xs sm:text-sm font-medium ' +
              (isNeu
                ? 'border-[#cbd5e1]/80 text-[#64748B]'
                : isNavyOrange
                  ? 'border-[rgba(249,115,22,0.3)] text-[#CBD5E1]'
                  : isCement
                    ? 'border-[rgba(234,88,12,0.35)] text-[#7C2D12]'
                    : isEarth
                      ? 'border-[rgba(249,115,22,0.4)] font-semibold text-[#FDBA74]'
                      : isCosmicOrange
                        ? 'border-[rgba(254,215,170,0.28)] font-semibold text-[#FDE68A]'
                        : 'border-white/12 text-slate-200/85')
            }
          >
            Nhà phát triển:{' '}
            <span className={'font-semibold ' + (isNeu ? 'text-[#2456D3]' : isNavyOrange ? 'text-[#FB923C]' : isCement ? 'text-[#EA580C]' : isEarth ? 'font-extrabold text-[#FFFBEB]' : isCosmicOrange ? 'font-extrabold text-[#FFFDF9]' : 'text-sky-200')}>
              Tân Nguyễn
            </span>
          </footer>
        </section>
      </div>

      <MenuDrawer
        open={menuOpen}
        initialTab={menuInitialTab}
        onClose={() => setMenuOpen(false)}
        clonedVoices={clonedVoices}
        activeVoiceId={selectedVoice?.id || voiceId}
        onSaveClonedVoice={handleSaveClonedVoice}
        onSelectClonedVoice={handleSelectClonedVoice}
        onDeleteClonedVoice={handleDeleteClonedVoice}
        autoEmotion={autoEmotion}
        onToggleAutoEmotion={setAutoEmotion}
        autoDialogue={autoDialogue}
        onToggleAutoDialogue={setAutoDialogue}
        theme={theme}
        onChangeTheme={setTheme}
        checkingUpdate={checkingUpdate}
        updateCheckNotice={updateCheckNotice}
        onCheckForUpdate={handleCheckForUpdate}
      />

      <HistoryModal
        open={historyOpen}
        onClose={() => setHistoryOpen(false)}
        items={historyItems}
        onReuseText={handleReuseHistoryText}
        onDeleteItem={handleDeleteHistoryItem}
        onClearAll={handleClearAllHistory}
        onNotify={showSaveToast}
        theme={theme}
      />

      <UpdateModal
        open={updateModalOpen}
        update={updateInfo}
        currentVersion={APP_VERSION}
        onClose={handleDismissUpdateModal}
        theme={theme}
      />

      <SaveToast
        toast={saveToast}
        onDismiss={dismissSaveToast}
        theme={theme}
      />
    </div>
    </ThemeContext.Provider>
  );
}
