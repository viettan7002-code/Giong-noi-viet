import React, { useState, useRef, useEffect, useCallback } from 'react';
import {
  clearAllApiKeys,
  cloneVoiceProfile,
  deleteApiKeyById,
  getApiKeysSnapshot,
  saveApiKeysFromText,
  selectActiveApiKey,
  subscribeApiKeys,
  type ApiKeyViewItem,
} from '../services/geminiService';
import type { AppTheme } from '../utils/theme';
import { APP_VERSION } from '../utils/appUpdater';

export interface ClonedVoiceProfile {
  id: string;
  name: string;
  apiId: string;
  region?: string;
  stylePrompt: string;
  summaryVi: string;
  pitchOffset: number;
  speakingRate: number;
  createdAt: number;
}

interface MenuDrawerProps {
  open: boolean;
  initialTab?: 'clone' | 'apikeys';
  onClose: () => void;
  clonedVoices: ClonedVoiceProfile[];
  activeVoiceId: string;
  onSaveClonedVoice: (voice: ClonedVoiceProfile, sampleTranscript?: string) => void;
  onSelectClonedVoice: (voice: ClonedVoiceProfile) => void;
  onDeleteClonedVoice: (id: string) => void;
  autoEmotion: boolean;
  onToggleAutoEmotion: (next: boolean) => void;
  autoDialogue: boolean;
  onToggleAutoDialogue: (next: boolean) => void;
  theme: AppTheme;
  onChangeTheme: (next: AppTheme) => void;
  checkingUpdate?: boolean;
  updateCheckNotice?: { ok: boolean; text: string } | null;
  onCheckForUpdate?: () => void;
}

const SAMPLE_READING_SCRIPT =
  'Xin chào, tôi là người dùng của ứng dụng Giọng Nói Việt. Hôm nay tôi thu âm đoạn mẫu này để hệ thống phân tích âm sắc và tạo bản sao giọng nói tự nhiên giống tôi nhất.';

const blobToBase64 = (blob: Blob): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error('Không thể đọc dữ liệu âm thanh.'));
    reader.readAsDataURL(blob);
  });

const formatSeconds = (total: number): string => {
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
};

export const MenuDrawer: React.FC<MenuDrawerProps> = ({
  open,
  initialTab = 'clone',
  onClose,
  clonedVoices,
  activeVoiceId,
  onSaveClonedVoice,
  onSelectClonedVoice,
  onDeleteClonedVoice,
  autoEmotion,
  onToggleAutoEmotion,
  autoDialogue,
  onToggleAutoDialogue,
  theme,
  onChangeTheme,
  checkingUpdate = false,
  updateCheckNotice = null,
  onCheckForUpdate,
}) => {
  const isNeu = theme === 'light-neu';
  const isNavyOrange = theme === 'navy-neumorphism-orange';
  const isCement = theme === 'cement-neumorphism';
  const isEarth = theme === 'earth-grey-high-relief';
  const isCosmicOrange = theme === 'cosmic-orange-neumorphism';
  const [activeTab, setActiveTab] = useState<'clone' | 'apikeys'>(initialTab);
  const [profileName, setProfileName] = useState('Giọng của tôi');
  const [isRecording, setIsRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [sampleBlob, setSampleBlob] = useState<Blob | null>(null);
  const [sampleMimeType, setSampleMimeType] = useState('audio/webm');
  const [samplePreviewUrl, setSamplePreviewUrl] = useState<string | null>(null);
  const [cloning, setCloning] = useState(false);
  const [cloneError, setCloneError] = useState<string | null>(null);
  const [cloneSuccess, setCloneSuccess] = useState<string | null>(null);

  const [rawKeysInput, setRawKeysInput] = useState('');
  const [apiKeysList, setApiKeysList] = useState<ApiKeyViewItem[]>(() => getApiKeysSnapshot());
  const [keyNotice, setKeyNotice] = useState<{ ok: boolean; text: string } | null>(null);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const stopRecordingResources = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
  }, []);

  useEffect(() => {
    return () => {
      if (samplePreviewUrl) {
        URL.revokeObjectURL(samplePreviewUrl);
      }
    };
  }, [samplePreviewUrl]);

  useEffect(() => {
    const syncKeys = () => setApiKeysList(getApiKeysSnapshot());
    syncKeys();
    return subscribeApiKeys(syncKeys);
  }, []);

  useEffect(() => {
    if (!open) {
      if (recorderRef.current && recorderRef.current.state !== 'inactive') {
        recorderRef.current.stop();
      }
      stopRecordingResources();
      setIsRecording(false);
    } else {
      setActiveTab(initialTab);
      setApiKeysList(getApiKeysSnapshot());
      setKeyNotice(null);
    }
  }, [open, initialTab, stopRecordingResources]);

  const setSampleAudio = useCallback((blob: Blob, mime: string) => {
    setSampleBlob(blob);
    setSampleMimeType(mime);
    setSamplePreviewUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return URL.createObjectURL(blob);
    });
    setCloneError(null);
    setCloneSuccess(null);
  }, []);

  const handleToggleRecordSample = async () => {
    if (cloning) return;

    if (isRecording) {
      setIsRecording(false);
      if (recorderRef.current && recorderRef.current.state !== 'inactive') {
        recorderRef.current.stop();
      }
      return;
    }

    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setCloneError('Thiết bị của bạn chưa hỗ trợ thu âm trực tiếp từ micro.');
      return;
    }

    setCloneError(null);
    setCloneSuccess(null);

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;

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

      recorderRef.current = recorder;
      chunksRef.current = [];

      recorder.ondataavailable = (ev: BlobEvent) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };

      recorder.onstop = () => {
        stopRecordingResources();
        const mime = recorder.mimeType || 'audio/webm';
        const blob = new Blob(chunksRef.current, { type: mime });
        chunksRef.current = [];
        if (blob.size === 0) {
          setCloneError('Không thu được âm thanh. Vui lòng nói rõ hơn và thử lại.');
          return;
        }
        setSampleAudio(blob, mime);
      };

      recorder.onerror = () => {
        stopRecordingResources();
        setIsRecording(false);
        setCloneError('Đã xảy ra lỗi trong quá trình thu âm mẫu giọng.');
      };

      setRecordSeconds(0);
      setIsRecording(true);
      recorder.start();

      timerRef.current = window.setInterval(() => {
        setRecordSeconds((prev) => prev + 1);
      }, 1000);
    } catch (err: unknown) {
      stopRecordingResources();
      setIsRecording(false);
      const errName = (err as { name?: string } | undefined)?.name;
      if (errName === 'NotAllowedError' || errName === 'PermissionDeniedError') {
        setCloneError('Vui lòng cấp quyền micro để thu giọng nói của bạn.');
      } else {
        setCloneError('Không thể mở micro. Vui lòng kiểm tra lại quyền thiết bị.');
      }
    }
  };

  const handleUploadSample = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) {
      setCloneError('Tệp âm thanh vượt quá 10 MB. Vui lòng chọn đoạn ghi âm ngắn hơn 60 giây.');
      return;
    }
    setSampleAudio(file, file.type || 'audio/mp3');
    e.target.value = '';
  };

  const handleAnalyzeAndClone = async () => {
    if (!sampleBlob || cloning) return;

    setCloning(true);
    setCloneError(null);
    setCloneSuccess(null);

    try {
      const audioBase64 = await blobToBase64(sampleBlob);
      const cleanName = profileName.trim() || `Giọng của tôi #${clonedVoices.length + 1}`;
      const result = await cloneVoiceProfile({
        audioBase64,
        mimeType: sampleMimeType,
        profileName: cleanName,
      });

      const newVoice: ClonedVoiceProfile = {
        id: `cloned-${Date.now()}`,
        name: cleanName,
        apiId: result.baseVoice,
        region: result.region,
        stylePrompt: result.stylePrompt,
        summaryVi: result.summaryVi,
        pitchOffset: result.pitchOffset,
        speakingRate: result.speakingRate,
        createdAt: Date.now(),
      };

      onSaveClonedVoice(newVoice, result.sampleTranscript);
      setCloneSuccess(
        `Đã sao chép "${cleanName}" (${result.summaryVi}) và chọn làm giọng đọc hiện tại!`
      );
      setProfileName(`Giọng của tôi ${clonedVoices.length + 2}`);
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : 'Không thể phân tích và sao chép giọng nói.';
      setCloneError(msg);
    } finally {
      setCloning(false);
    }
  };

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-label="Menu chức năng GIỌNG NÓI VIỆT"
    >
      {/* Backdrop */}
      <button
        type="button"
        aria-label="Đóng menu"
        onClick={onClose}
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
                      : 'fixed inset-0 bg-slate-950/70 backdrop-blur-md transition-opacity'
        }
      />

      {/* Slide-Over Panel */}
      <aside
        className={
          isNeu
            ? 'relative z-10 w-full max-w-md h-full overflow-y-auto border-l border-white/70 bg-[#E6ECF5] text-[#1E293B] p-5 sm:p-6 pt-[max(1.25rem,env(safe-area-inset-top))] pb-[max(1.5rem,env(safe-area-inset-bottom))] shadow-[-12px_0_32px_rgba(148,163,184,0.45)] flex flex-col gap-5'
            : isNavyOrange
              ? 'relative z-10 w-full max-w-md h-full overflow-y-auto border-l border-[rgba(249,115,22,0.65)] bg-[#0F172A] text-[#F8FAFC] p-5 sm:p-6 pt-[max(1.25rem,env(safe-area-inset-top))] pb-[max(1.5rem,env(safe-area-inset-bottom))] shadow-[-12px_0_32px_rgba(5,8,20,0.75),0_0_16px_rgba(249,115,22,0.15)] flex flex-col gap-5'
              : isCement
                ? 'relative z-10 w-full max-w-md h-full overflow-y-auto border-l border-[rgba(234,88,12,0.65)] bg-[#B0B7C0] text-[#7C2D12] p-5 sm:p-6 pt-[max(1.25rem,env(safe-area-inset-top))] pb-[max(1.5rem,env(safe-area-inset-bottom))] shadow-[-12px_0_28px_rgba(100,108,118,0.45)] flex flex-col gap-5'
                : isEarth
                  ? 'relative z-10 w-full max-w-md h-full overflow-y-auto border-l border-[rgba(249,115,22,0.75)] bg-[#58544E] text-[#FFFBEB] font-semibold p-5 sm:p-6 pt-[max(1.25rem,env(safe-area-inset-top))] pb-[max(1.5rem,env(safe-area-inset-bottom))] shadow-[-12px_0_32px_rgba(36,33,30,0.75),0_0_14px_rgba(249,115,22,0.18)] flex flex-col gap-5'
                  : isCosmicOrange
                    ? 'relative z-10 w-full max-w-md h-full overflow-y-auto border-l border-[rgba(254,215,170,0.45)] bg-[#8F3814] [background-image:linear-gradient(145deg,#B85226,#8F3814)] text-[#FFFDF9] font-semibold p-5 sm:p-6 pt-[max(1.25rem,env(safe-area-inset-top))] pb-[max(1.5rem,env(safe-area-inset-bottom))] shadow-[-12px_0_32px_rgba(46,17,5,0.7)] flex flex-col gap-5'
                    : 'relative z-10 w-full max-w-md h-full overflow-y-auto border-l border-white/25 bg-gradient-to-b from-[#0c1631]/95 via-[#091229]/95 to-[#050814]/98 backdrop-blur-3xl backdrop-saturate-150 p-5 sm:p-6 pt-[max(1.25rem,env(safe-area-inset-top))] pb-[max(1.5rem,env(safe-area-inset-bottom))] shadow-[-20px_0_60px_rgba(0,0,0,0.65)] flex flex-col gap-5'
        }
      >
        {/* Top Bar */}
        <div
          className={
            'flex items-center justify-between gap-3 pb-4 border-b ' +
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
                      : 'border-white/15')
          }
        >
          <div className="flex items-center gap-3 min-w-0">
            <img
              src="./app-icon.png"
              alt="Logo GIỌNG NÓI VIỆT"
              className={
                'h-10 w-10 rounded-[12px] object-cover shrink-0 ' +
                (isNeu
                  ? 'border border-white/80 shadow-[3px_3px_6px_#c8d0e0,-3px_-3px_6px_#ffffff]'
                  : isNavyOrange
                    ? 'border border-[rgba(249,115,22,0.65)] shadow-[3px_3px_8px_#091022,-2px_-2px_6px_#1f3363,0_0_10px_rgba(249,115,22,0.15)]'
                    : isCement
                      ? 'border border-[rgba(234,88,12,0.65)] shadow-[4px_4px_8px_#8d939a,-4px_-4px_8px_#dce4ee]'
                      : isEarth
                        ? 'border border-[rgba(249,115,22,0.75)] shadow-[5px_5px_10px_#383531,-4px_-4px_8px_#7e7870,0_0_8px_rgba(249,115,22,0.18)]'
                        : isCosmicOrange
                          ? 'border border-[rgba(254,215,170,0.45)] shadow-[4px_4px_9px_#66250b,-3px_-3px_7px_#cf6233]'
                          : 'border border-white/30')
              }
            />
            <div className="min-w-0">
              <h2
                className={
                  'text-base font-bold truncate ' +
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
                Menu GIỌNG NÓI VIỆT
              </h2>
              <p
                className={
                  'text-xs truncate ' +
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
                Sao chép giọng nói & API Key
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng menu"
            className={
              isNeu
                ? 'rounded-full border border-white/70 bg-[#E6ECF5] p-2 text-[#1E293B] shadow-[4px_4px_8px_#c8d0e0,-4px_-4px_8px_#ffffff] hover:shadow-[2px_2px_4px_#c8d0e0,-2px_-2px_4px_#ffffff] active:shadow-[inset_2px_2px_4px_#c8d0e0,inset_-2px_-2px_4px_#ffffff] transition-all shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2456D3]/50'
                : isNavyOrange
                  ? 'rounded-full border border-[rgba(249,115,22,0.65)] bg-[#162447] p-2 text-[#F8FAFC] shadow-[4px_4px_8px_#091022,-3px_-3px_7px_#1f3363,0_0_10px_rgba(249,115,22,0.14)] hover:text-[#FB923C] transition-all shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F97316]/60'
                  : isCement
                    ? 'rounded-full border border-[rgba(234,88,12,0.65)] bg-[#B0B7C0] p-2 text-[#EA580C] shadow-[4px_4px_8px_#8d939a,-4px_-4px_8px_#dce4ee] hover:bg-[#EA580C]/10 active:shadow-[inset_2px_2px_4px_#8d939a,inset_-2px_-2px_4px_#dce4ee] transition-all shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EA580C]/55'
                    : isEarth
                      ? 'rounded-full border border-[rgba(249,115,22,0.75)] bg-[#635E57] p-2 text-[#FFFBEB] shadow-[5px_5px_10px_#383531,-4px_-4px_8px_#7e7870,0_0_8px_rgba(249,115,22,0.18)] hover:text-[#FDBA74] transition-all shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F97316]/60'
                      : isCosmicOrange
                        ? 'rounded-full border border-[rgba(254,215,170,0.45)] bg-[#A6471E] p-2 text-[#FFFDF9] shadow-[4px_4px_9px_#66250b,-3px_-3px_7px_#cf6233] hover:text-[#FDE68A] transition-all shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FDBA74]/60'
                        : 'rounded-full border border-white/25 bg-white/10 hover:bg-white/20 p-2 text-slate-200 hover:text-white transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300/70'
            }
          >
            <svg className="h-5 w-5" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
              <path d="M6.28 5.22a.75.75 0 00-1.06 1.06L8.94 10l-3.72 3.72a.75.75 0 101.06 1.06L10 11.06l3.72 3.72a.75.75 0 101.06-1.06L11.06 10l3.72-3.72a.75.75 0 00-1.06-1.06L10 8.94 6.28 5.22z" />
            </svg>
          </button>
        </div>

        {/* Menu Tabs */}
        <div
          className={
            isNeu
              ? 'grid grid-cols-2 gap-1.5 rounded-[16px] border border-white/50 bg-[#E6ECF5] p-1 shadow-[inset_4px_4px_8px_#c8d0e0,inset_-4px_-4px_8px_#ffffff]'
              : isNavyOrange
                ? 'grid grid-cols-2 gap-1.5 rounded-[16px] border border-[rgba(249,115,22,0.65)] bg-[#111C35] p-1 shadow-[inset_4px_4px_8px_#091022,inset_-3px_-3px_7px_#1f3363]'
                : isCement
                  ? 'grid grid-cols-2 gap-1.5 rounded-[16px] border border-[rgba(234,88,12,0.65)] bg-[#B0B7C0] p-1 shadow-[inset_4px_4px_8px_#8d939a,inset_-4px_-4px_8px_#dce4ee]'
                  : isEarth
                    ? 'grid grid-cols-2 gap-1.5 rounded-[16px] border border-[rgba(249,115,22,0.75)] bg-[#4E4A44] p-1 shadow-[inset_5px_5px_10px_#383531,inset_-4px_-4px_9px_#7e7870,0_0_10px_rgba(249,115,22,0.18)]'
                    : isCosmicOrange
                      ? 'grid grid-cols-2 gap-1.5 rounded-[16px] border border-[rgba(254,215,170,0.45)] bg-[#873512] p-1 shadow-[inset_5px_5px_10px_#66250b,inset_-4px_-4px_9px_#cf6233]'
                      : 'grid grid-cols-2 gap-1.5 rounded-[16px] border border-white/15 bg-black/30 p-1'
          }
        >
          <button
            type="button"
            onClick={() => setActiveTab('clone')}
            className={
              'rounded-[12px] px-3 py-2 text-xs font-semibold transition-all ' +
              (activeTab === 'clone'
                ? isNeu
                  ? 'bg-[#2456D3] text-white shadow-[3px_3px_8px_#b8c2d4,-2px_-2px_6px_#ffffff]'
                  : isNavyOrange
                    ? 'bg-[linear-gradient(135deg,#F97316,#EA580C)] text-white border border-[#FDBA74]/70 shadow-[4px_4px_10px_#091022,-2px_-2px_6px_#1f3363,0_0_10px_rgba(249,115,22,0.22)]'
                    : isCement
                      ? 'bg-[linear-gradient(135deg,#F97316,#EA580C)] text-white border border-[#FDBA74]/75 shadow-[4px_4px_8px_#8d939a,-3px_-3px_7px_#dce4ee]'
                      : isEarth
                        ? 'bg-[linear-gradient(135deg,#F97316,#EA580C)] text-white font-bold border border-[#FDBA74]/80 shadow-[7px_7px_14px_#383531,-4px_-4px_10px_#7e7870,0_0_12px_rgba(249,115,22,0.3)]'
                        : isCosmicOrange
                          ? 'bg-[#18181B] text-[#FDBA74] font-bold border border-[rgba(254,215,170,0.5)] shadow-[4px_4px_10px_#66250b,-3px_-3px_7px_#cf6233]'
                          : 'bg-gradient-to-b from-sky-400/70 to-indigo-500/70 text-white border border-t-white/45 border-white/20 shadow-md'
                : isNeu
                  ? 'text-[#64748B] hover:text-[#1E293B]'
                  : isNavyOrange
                    ? 'text-[#CBD5E1] hover:text-[#F8FAFC]'
                    : isCement
                      ? 'text-[#EA580C] font-bold hover:text-[#9A3412]'
                      : isEarth
                        ? 'text-[#FDBA74] font-bold hover:text-[#FFFBEB]'
                        : isCosmicOrange
                          ? 'text-[#FDE68A] font-bold hover:text-[#FFFDF9]'
                          : 'text-slate-300 hover:text-white hover:bg-white/[0.06]')
            }
          >
            Thu & Sao chép giọng
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('apikeys')}
            className={
              'rounded-[12px] px-3 py-2 text-xs font-semibold transition-all ' +
              (activeTab === 'apikeys'
                ? isNeu
                  ? 'bg-[#2456D3] text-white shadow-[3px_3px_8px_#b8c2d4,-2px_-2px_6px_#ffffff]'
                  : isNavyOrange
                    ? 'bg-[linear-gradient(135deg,#F97316,#EA580C)] text-white border border-[#FDBA74]/70 shadow-[4px_4px_10px_#091022,-2px_-2px_6px_#1f3363,0_0_10px_rgba(249,115,22,0.22)]'
                    : isCement
                      ? 'bg-[linear-gradient(135deg,#F97316,#EA580C)] text-white border border-[#FDBA74]/75 shadow-[4px_4px_8px_#8d939a,-3px_-3px_7px_#dce4ee]'
                      : isEarth
                        ? 'bg-[linear-gradient(135deg,#F97316,#EA580C)] text-white font-bold border border-[#FDBA74]/80 shadow-[7px_7px_14px_#383531,-4px_-4px_10px_#7e7870,0_0_12px_rgba(249,115,22,0.3)]'
                        : isCosmicOrange
                          ? 'bg-[#18181B] text-[#FDBA74] font-bold border border-[rgba(254,215,170,0.5)] shadow-[4px_4px_10px_#66250b,-3px_-3px_7px_#cf6233]'
                          : 'bg-gradient-to-b from-sky-400/70 to-indigo-500/70 text-white border border-t-white/45 border-white/20 shadow-md'
                : isNeu
                  ? 'text-[#64748B] hover:text-[#1E293B]'
                  : isNavyOrange
                    ? 'text-[#CBD5E1] hover:text-[#F8FAFC]'
                    : isCement
                      ? 'text-[#EA580C] font-bold hover:text-[#9A3412]'
                      : isEarth
                        ? 'text-[#FDBA74] font-bold hover:text-[#FFFBEB]'
                        : isCosmicOrange
                          ? 'text-[#FDE68A] font-bold hover:text-[#FFFDF9]'
                          : 'text-slate-300 hover:text-white hover:bg-white/[0.06]')
            }
          >
            Quản lý API Key
          </button>
        </div>

        {activeTab === 'clone' ? (
          <div className="space-y-4">
            <div
              className={
                isNeu
                  ? 'rounded-[24px] border border-white/60 bg-[#E6ECF5] p-4 shadow-[8px_8px_16px_#c8d0e0,-8px_-8px_16px_#ffffff] space-y-3.5'
                  : isNavyOrange
                    ? 'rounded-[24px] border border-[rgba(249,115,22,0.65)] bg-[#162447] p-4 shadow-[7px_7px_14px_#091022,-5px_-5px_12px_#1f3363,0_0_12px_rgba(249,115,22,0.15)] space-y-3.5'
                    : isCement
                      ? 'rounded-[24px] border border-[rgba(234,88,12,0.65)] bg-[#B0B7C0] p-4 shadow-[7px_7px_14px_#8d939a,-7px_-7px_14px_#dce4ee] space-y-3.5'
                      : isEarth
                        ? 'rounded-[24px] border border-[rgba(249,115,22,0.75)] bg-[#635E57] p-4 shadow-[10px_10px_20px_#383531,-6px_-6px_14px_#7e7870,0_0_10px_rgba(249,115,22,0.18)] space-y-3.5'
                        : isCosmicOrange
                          ? 'rounded-[26px] border border-[rgba(254,215,170,0.45)] bg-[#A6471E] p-4 shadow-[9px_9px_18px_#66250b,-6px_-6px_14px_#cf6233] space-y-3.5'
                          : 'rounded-[20px] border border-t-white/30 border-white/15 bg-white/[0.06] p-4 space-y-3.5'
              }
            >
              <div>
                <h3
                  className={
                    'text-sm font-bold ' +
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
                  Thu giọng để sao chép giọng của bạn
                </h3>
                <p
                  className={
                    'text-xs mt-1 leading-relaxed ' +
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
                  Thu âm từ 5–20 giây (hoặc tải tệp ghi âm sẵn) để AI phân tích chất giọng, cao độ và nhịp nói riêng của bạn.
                </p>
              </div>

              <div>
                <label
                  htmlFor="clone-voice-name"
                  className={
                    'block text-xs font-semibold mb-1.5 ' +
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
                              : 'text-slate-200')
                  }
                >
                  Tên bản sao giọng nói
                </label>
                <input
                  id="clone-voice-name"
                  type="text"
                  maxLength={50}
                  value={profileName}
                  onChange={(e) => setProfileName(e.target.value)}
                  placeholder="Ví dụ: Giọng của Tân"
                  className={
                    isNeu
                      ? 'w-full rounded-[14px] border border-white/50 bg-[#E6ECF5] px-3.5 py-2.5 text-sm text-[#1E293B] placeholder:text-[#64748B]/75 shadow-[inset_4px_4px_8px_#c8d0e0,inset_-4px_-4px_8px_#ffffff] focus:outline-none focus:ring-2 focus:ring-[#2456D3]/45'
                      : isNavyOrange
                        ? 'w-full rounded-[14px] border border-[rgba(249,115,22,0.65)] bg-[#111C35] px-3.5 py-2.5 text-sm text-[#F8FAFC] placeholder:text-[#CBD5E1]/65 shadow-[inset_4px_4px_8px_#091022,inset_-3px_-3px_7px_#1f3363] focus:outline-none focus:border-[#F97316] focus:ring-2 focus:ring-[#F97316]/40'
                        : isCement
                          ? 'w-full rounded-[14px] border border-[rgba(234,88,12,0.65)] bg-[#B0B7C0] px-3.5 py-2.5 text-sm text-[#7C2D12] placeholder:text-[#9A3412]/75 shadow-[inset_4px_4px_8px_#8d939a,inset_-4px_-4px_8px_#dce4ee] focus:outline-none focus:ring-2 focus:ring-[#EA580C]/45'
                          : isEarth
                            ? 'w-full rounded-[14px] border border-[rgba(249,115,22,0.75)] bg-[#4E4A44] px-3.5 py-2.5 text-sm font-semibold text-[#FFFBEB] placeholder:text-[#FDBA74]/75 shadow-[inset_5px_5px_10px_#383531,inset_-4px_-4px_9px_#7e7870,0_0_10px_rgba(249,115,22,0.18)] focus:outline-none focus:border-[#F97316] focus:ring-2 focus:ring-[#F97316]/45'
                            : isCosmicOrange
                              ? 'w-full rounded-[14px] border border-[rgba(254,215,170,0.45)] bg-[#873512] px-3.5 py-2.5 text-sm font-semibold text-[#FFFDF9] placeholder:text-[#FDE68A]/70 shadow-[inset_5px_5px_10px_#66250b,inset_-4px_-4px_9px_#cf6233] focus:outline-none focus:border-[#FED7AA]/80 focus:ring-2 focus:ring-[#FDBA74]/45'
                              : 'w-full rounded-[14px] border border-white/25 bg-slate-950/55 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-300/60'
                  }
                />
              </div>

              <div
                className={
                  isNeu
                    ? 'rounded-[14px] border border-white/40 bg-[#E6ECF5] p-3 shadow-[inset_3px_3px_6px_#c8d0e0,inset_-3px_-3px_6px_#ffffff]'
                    : isNavyOrange
                      ? 'rounded-[14px] border border-[rgba(249,115,22,0.65)] bg-[#111C35] p-3 shadow-[inset_4px_4px_8px_#091022,inset_-3px_-3px_7px_#1f3363]'
                      : isCement
                        ? 'rounded-[14px] border border-[rgba(234,88,12,0.65)] bg-[#B0B7C0] p-3 shadow-[inset_4px_4px_8px_#8d939a,inset_-4px_-4px_8px_#dce4ee]'
                        : isEarth
                          ? 'rounded-[14px] border border-[rgba(249,115,22,0.75)] bg-[#4E4A44] p-3 shadow-[inset_5px_5px_10px_#383531,inset_-4px_-4px_9px_#7e7870,0_0_10px_rgba(249,115,22,0.18)]'
                          : isCosmicOrange
                            ? 'rounded-[14px] border border-[rgba(254,215,170,0.45)] bg-[#873512] p-3 shadow-[inset_5px_5px_10px_#66250b,inset_-4px_-4px_9px_#cf6233]'
                            : 'rounded-[14px] border border-white/12 bg-slate-950/45 p-3'
                }
              >
                <div
                  className={
                    'text-[11px] font-semibold mb-1 ' +
                    (isNeu
                      ? 'text-[#2456D3]'
                      : isNavyOrange
                        ? 'text-[#FB923C]'
                        : isCement
                          ? 'text-[#EA580C]'
                          : isEarth
                            ? 'font-bold text-[#FDBA74]'
                            : isCosmicOrange
                              ? 'font-bold text-[#FDE68A]'
                              : 'text-sky-300')
                  }
                >
                  Đoạn đọc mẫu gợi ý
                </div>
                <p
                  className={
                    'text-xs leading-relaxed italic ' +
                    (isNeu
                      ? 'text-[#64748B]'
                      : isNavyOrange
                        ? 'text-[#CBD5E1]'
                        : isCement
                          ? 'text-[#7C2D12]'
                          : isEarth
                            ? 'font-semibold text-[#FFFBEB]'
                            : isCosmicOrange
                              ? 'font-semibold text-[#FFFDF9]'
                              : 'text-slate-200/90')
                  }
                >
                  "{SAMPLE_READING_SCRIPT}"
                </p>
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={handleToggleRecordSample}
                  disabled={cloning}
                  className={
                    'flex-1 inline-flex items-center justify-center gap-2 rounded-full px-4 py-2.5 text-xs font-semibold transition-all disabled:opacity-50 ' +
                    (isRecording
                      ? 'bg-gradient-to-b from-rose-500 to-red-600 text-white border border-rose-200/50 shadow-[0_8px_22px_rgba(244,63,94,0.35)]'
                      : isNeu
                        ? 'bg-[#2456D3] hover:bg-[#1e49b8] text-white border border-[#3b6ae0] shadow-[5px_5px_10px_#b8c2d4,-4px_-4px_10px_#ffffff]'
                        : isNavyOrange
                          ? 'bg-[linear-gradient(135deg,#F97316,#EA580C)] hover:brightness-110 text-white border border-[#FDBA74]/70 shadow-[5px_5px_12px_#091022,-3px_-3px_8px_#1f3363,0_0_14px_rgba(249,115,22,0.28)]'
                          : isCement
                            ? 'bg-[linear-gradient(135deg,#F97316,#EA580C)] hover:brightness-110 text-white border border-[#FDBA74]/75 shadow-[5px_5px_12px_#8d939a,-4px_-4px_10px_#dce4ee]'
                            : isEarth
                              ? 'bg-[linear-gradient(135deg,#F97316,#EA580C)] hover:brightness-110 text-white font-bold border border-[#FDBA74]/80 shadow-[8px_8px_16px_#383531,-4px_-4px_10px_#7e7870,0_0_12px_rgba(249,115,22,0.3)]'
                              : isCosmicOrange
                                ? 'bg-[#18181B] hover:bg-[#27272A] text-[#FDBA74] font-bold border border-[rgba(254,215,170,0.5)] shadow-[6px_6px_14px_#66250b,-4px_-4px_10px_#cf6233]'
                                : 'bg-gradient-to-b from-sky-400/80 to-indigo-500/80 hover:from-sky-300/90 hover:to-indigo-500/90 text-white border border-t-white/50 border-white/20')
                  }
                >
                  {isRecording ? (
                    <>
                      <span className="h-2.5 w-2.5 rounded-sm bg-white animate-pulse" />
                      <span>Dừng thu · {formatSeconds(recordSeconds)}</span>
                    </>
                  ) : (
                    <>
                      <svg className="h-4 w-4 shrink-0" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
                        <path d="M7 4a3 3 0 016 0v6a3 3 0 11-6 0V4z" />
                        <path d="M5.5 9.643a.75.75 0 00-1.5 0V10c0 3.06 2.29 5.585 5.25 5.954V17.5h-1.5a.75.75 0 000 1.5h4.5a.75.75 0 000-1.5h-1.5v-1.546A6.001 6.001 0 0016 10v-.357a.75.75 0 00-1.5 0V10a4.5 4.5 0 01-9 0v-.357z" />
                      </svg>
                      <span>{sampleBlob ? 'Thu lại mẫu' : 'Bắt đầu thu giọng'}</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  disabled={isRecording || cloning}
                  onClick={() => fileInputRef.current?.click()}
                  className={
                    isNeu
                      ? 'rounded-full border border-white/70 bg-[#E6ECF5] px-3.5 py-2.5 text-xs font-semibold text-[#1E293B] shadow-[4px_4px_8px_#c8d0e0,-4px_-4px_8px_#ffffff] hover:shadow-[2px_2px_4px_#c8d0e0,-2px_-2px_4px_#ffffff] transition-all disabled:opacity-50 whitespace-nowrap'
                      : isNavyOrange
                        ? 'rounded-full border border-[rgba(249,115,22,0.65)] bg-[#162447] px-3.5 py-2.5 text-xs font-semibold text-[#F8FAFC] shadow-[4px_4px_8px_#091022,-3px_-3px_7px_#1f3363,0_0_10px_rgba(249,115,22,0.12)] hover:text-[#FB923C] transition-all disabled:opacity-50 whitespace-nowrap'
                        : isCement
                          ? 'rounded-full border border-[rgba(234,88,12,0.65)] bg-[#B0B7C0] px-3.5 py-2.5 text-xs font-semibold text-[#EA580C] shadow-[4px_4px_8px_#8d939a,-4px_-4px_8px_#dce4ee] hover:bg-[#EA580C]/10 active:shadow-[inset_2px_2px_4px_#8d939a,inset_-2px_-2px_4px_#dce4ee] transition-all disabled:opacity-50 whitespace-nowrap'
                          : isEarth
                            ? 'rounded-full border border-[rgba(249,115,22,0.75)] bg-[#635E57] px-3.5 py-2.5 text-xs font-bold text-[#FFFBEB] shadow-[7px_7px_14px_#383531,-5px_-5px_11px_#7e7870,0_0_10px_rgba(249,115,22,0.18)] hover:text-[#FDBA74] transition-all disabled:opacity-50 whitespace-nowrap'
                            : isCosmicOrange
                              ? 'rounded-full border border-[rgba(254,215,170,0.45)] bg-[#A6471E] px-3.5 py-2.5 text-xs font-bold text-[#FFFDF9] shadow-[6px_6px_12px_#66250b,-4px_-4px_10px_#cf6233] hover:text-[#FDE68A] transition-all disabled:opacity-50 whitespace-nowrap'
                              : 'rounded-full border border-white/25 bg-white/[0.1] hover:bg-white/[0.18] px-3.5 py-2.5 text-xs font-semibold text-white transition-colors disabled:opacity-50 whitespace-nowrap'
                  }
                >
                  Tải file âm thanh
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="audio/*"
                  onChange={handleUploadSample}
                  className="hidden"
                />
              </div>

              {samplePreviewUrl && (
                <div className="space-y-2.5 pt-1">
                  <div
                    className={
                      'text-xs font-medium ' +
                      (isNeu
                        ? 'text-emerald-700'
                        : isNavyOrange
                          ? 'text-[#FB923C]'
                          : isCement
                            ? 'text-[#EA580C] font-semibold'
                            : isEarth
                              ? 'text-[#FDBA74] font-bold'
                              : isCosmicOrange
                                ? 'text-[#FDE68A] font-bold'
                                : 'text-emerald-200')
                    }
                  >
                    Bản thu mẫu sẵn sàng — nghe thử trước khi sao chép:
                  </div>
                  <audio
                    src={samplePreviewUrl}
                    controls
                    className={'w-full h-9 ' + (isNeu || isCement ? '[color-scheme:light]' : '[color-scheme:dark]')}
                  />
                  <button
                    type="button"
                    disabled={cloning || isRecording}
                    onClick={handleAnalyzeAndClone}
                    className={
                      isNeu
                        ? 'w-full rounded-full bg-[#2456D3] hover:bg-[#1e49b8] border border-[#3b6ae0] px-4 py-2.5 text-xs sm:text-sm font-bold text-white shadow-[5px_5px_12px_#b8c2d4,-4px_-4px_10px_#ffffff] transition-all disabled:opacity-50'
                        : isNavyOrange
                          ? 'w-full rounded-full bg-[linear-gradient(135deg,#F97316,#EA580C)] hover:brightness-110 border border-[#FDBA74]/70 px-4 py-2.5 text-xs sm:text-sm font-bold text-white shadow-[5px_5px_12px_#091022,-3px_-3px_8px_#1f3363,0_0_14px_rgba(249,115,22,0.28)] transition-all disabled:opacity-50'
                          : isCement
                            ? 'w-full rounded-full bg-[linear-gradient(135deg,#F97316,#EA580C)] hover:brightness-110 border border-[#FDBA74]/75 px-4 py-2.5 text-xs sm:text-sm font-bold text-white shadow-[5px_5px_12px_#8d939a,-4px_-4px_10px_#dce4ee] transition-all disabled:opacity-50'
                            : isEarth
                              ? 'w-full rounded-full bg-[linear-gradient(135deg,#F97316,#EA580C)] hover:brightness-110 border border-[#FDBA74]/80 px-4 py-2.5 text-xs sm:text-sm font-bold text-white shadow-[8px_8px_16px_#383531,-4px_-4px_10px_#7e7870,0_0_12px_rgba(249,115,22,0.3)] transition-all disabled:opacity-50'
                              : isCosmicOrange
                                ? 'w-full rounded-full bg-[#18181B] hover:bg-[#27272A] border border-[rgba(254,215,170,0.5)] px-4 py-2.5 text-xs sm:text-sm font-bold text-[#FDBA74] shadow-[6px_6px_14px_#66250b,-4px_-4px_10px_#cf6233] transition-all disabled:opacity-50'
                                : 'w-full rounded-full bg-gradient-to-b from-emerald-400/85 to-teal-600/90 hover:from-emerald-300/90 hover:to-teal-500/95 border border-t-emerald-100/60 border-white/20 px-4 py-2.5 text-xs sm:text-sm font-bold text-white shadow-[0_10px_28px_rgba(16,185,129,0.3)] transition-all disabled:opacity-50'
                    }
                  >
                    {cloning ? 'Đang phân tích & sao chép giọng...' : 'Phân tích & Sao chép giọng nói'}
                  </button>
                </div>
              )}

              {cloneError && (
                <p
                  className={
                    isNeu
                      ? 'rounded-[12px] border border-red-200 bg-red-50 px-3 py-2.5 text-xs text-red-700 leading-relaxed break-words [overflow-wrap:anywhere]'
                      : isNavyOrange
                        ? 'rounded-[12px] border border-red-400/50 bg-[#1a1829] px-3 py-2.5 text-xs text-red-200 leading-relaxed break-words [overflow-wrap:anywhere]'
                        : isCement
                          ? 'rounded-[12px] border border-[rgba(234,88,12,0.85)] bg-[#B0B7C0] px-3 py-2.5 text-xs font-semibold text-[#7C2D12] shadow-[inset_3px_3px_6px_#8d939a,inset_-3px_-3px_6px_#dce4ee] leading-relaxed break-words [overflow-wrap:anywhere]'
                          : isEarth
                            ? 'rounded-[12px] border border-[rgba(249,115,22,0.85)] bg-[#4E4A44] px-3 py-2.5 text-xs font-bold text-[#FDBA74] shadow-[inset_5px_5px_10px_#383531,inset_-4px_-4px_9px_#7e7870,0_0_10px_rgba(249,115,22,0.18)] leading-relaxed break-words [overflow-wrap:anywhere]'
                            : isCosmicOrange
                              ? 'rounded-[12px] border border-[rgba(254,215,170,0.65)] bg-[#873512] px-3 py-2.5 text-xs font-bold text-[#FDE68A] shadow-[inset_5px_5px_10px_#66250b,inset_-4px_-4px_9px_#cf6233] leading-relaxed break-words [overflow-wrap:anywhere]'
                              : 'rounded-[12px] border border-red-400/35 bg-red-500/20 px-3 py-2.5 text-xs text-red-100 leading-relaxed break-words [overflow-wrap:anywhere]'
                  }
                >
                  {cloneError}
                </p>
              )}

              {cloneSuccess && (
                <p
                  className={
                    isNeu
                      ? 'rounded-[12px] border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-xs text-emerald-700 leading-relaxed'
                      : isNavyOrange
                        ? 'rounded-[12px] border border-emerald-400/45 bg-[#122536] px-3 py-2.5 text-xs text-emerald-200 leading-relaxed'
                        : isCement
                          ? 'rounded-[12px] border border-[rgba(234,88,12,0.65)] bg-[#B0B7C0] px-3 py-2.5 text-xs font-semibold text-[#EA580C] shadow-[inset_3px_3px_6px_#8d939a,inset_-3px_-3px_6px_#dce4ee] leading-relaxed'
                          : isEarth
                            ? 'rounded-[12px] border border-[rgba(249,115,22,0.75)] bg-[#4E4A44] px-3 py-2.5 text-xs font-bold text-[#FFFBEB] shadow-[inset_5px_5px_10px_#383531,inset_-4px_-4px_9px_#7e7870,0_0_10px_rgba(249,115,22,0.18)] leading-relaxed'
                            : isCosmicOrange
                              ? 'rounded-[12px] border border-[rgba(254,215,170,0.45)] bg-[#873512] px-3 py-2.5 text-xs font-bold text-[#FFFDF9] shadow-[inset_5px_5px_10px_#66250b,inset_-4px_-4px_9px_#cf6233] leading-relaxed'
                              : 'rounded-[12px] border border-emerald-400/35 bg-emerald-500/20 px-3 py-2.5 text-xs text-emerald-100 leading-relaxed'
                  }
                >
                  {cloneSuccess}
                </p>
              )}
            </div>

            {/* Saved Cloned Voices */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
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
                  Giọng nói đã sao chép ({clonedVoices.length})
                </h3>
              </div>

              {clonedVoices.length === 0 ? (
                <div
                  className={
                    isNeu
                      ? 'rounded-[16px] border border-white/40 bg-[#E6ECF5] px-4 py-5 text-center text-xs text-[#64748B] shadow-[inset_3px_3px_6px_#c8d0e0,inset_-3px_-3px_6px_#ffffff]'
                      : isNavyOrange
                        ? 'rounded-[16px] border border-[rgba(249,115,22,0.65)] bg-[#111C35] px-4 py-5 text-center text-xs text-[#CBD5E1] shadow-[inset_4px_4px_8px_#091022,inset_-3px_-3px_7px_#1f3363]'
                        : isCement
                          ? 'rounded-[16px] border border-[rgba(234,88,12,0.65)] bg-[#B0B7C0] px-4 py-5 text-center text-xs text-[#7C2D12] shadow-[inset_4px_4px_8px_#8d939a,inset_-4px_-4px_8px_#dce4ee]'
                          : isEarth
                            ? 'rounded-[16px] border border-[rgba(249,115,22,0.75)] bg-[#4E4A44] px-4 py-5 text-center text-xs font-semibold text-[#FDBA74] shadow-[inset_5px_5px_10px_#383531,inset_-4px_-4px_9px_#7e7870,0_0_10px_rgba(249,115,22,0.18)]'
                            : isCosmicOrange
                              ? 'rounded-[16px] border border-[rgba(254,215,170,0.45)] bg-[#873512] px-4 py-5 text-center text-xs font-semibold text-[#FDE68A] shadow-[inset_5px_5px_10px_#66250b,inset_-4px_-4px_9px_#cf6233]'
                              : 'rounded-[16px] border border-white/10 bg-white/[0.03] px-4 py-5 text-center text-xs text-slate-400'
                  }
                >
                  Chưa có bản sao giọng nói nào. Hãy thu âm ở trên để tạo giọng đọc của riêng bạn.
                </div>
              ) : (
                <div className="space-y-2">
                  {clonedVoices.map((cv) => {
                    const isActive = cv.id === activeVoiceId;
                    return (
                      <div
                        key={cv.id}
                        className={
                          'rounded-[16px] border p-3.5 transition-all space-y-2 ' +
                          (isNeu
                            ? isActive
                              ? 'border-[#2456D3]/50 bg-[#E6ECF5] shadow-[6px_6px_12px_#c8d0e0,-6px_-6px_12px_#ffffff]'
                              : 'border-white/60 bg-[#E6ECF5] shadow-[5px_5px_10px_#c8d0e0,-5px_-5px_10px_#ffffff]'
                            : isNavyOrange
                              ? isActive
                                ? 'border-[#F97316] bg-[#162447] shadow-[7px_7px_14px_#091022,-5px_-5px_12px_#1f3363,0_0_14px_rgba(249,115,22,0.22)]'
                                : 'border-[rgba(249,115,22,0.65)] bg-[#162447] shadow-[5px_5px_10px_#091022,-4px_-4px_9px_#1f3363,0_0_10px_rgba(249,115,22,0.12)]'
                              : isCement
                                ? isActive
                                  ? 'border-[#EA580C] bg-[#B0B7C0] shadow-[7px_7px_14px_#8d939a,-7px_-7px_14px_#dce4ee]'
                                  : 'border-[rgba(234,88,12,0.65)] bg-[#B0B7C0] shadow-[5px_5px_10px_#8d939a,-5px_-5px_10px_#dce4ee]'
                                : isEarth
                                  ? isActive
                                    ? 'border-[#F97316] bg-[#635E57] shadow-[10px_10px_20px_#383531,-6px_-6px_14px_#7e7870,0_0_14px_rgba(249,115,22,0.26)]'
                                    : 'border-[rgba(249,115,22,0.75)] bg-[#635E57] shadow-[7px_7px_14px_#383531,-5px_-5px_11px_#7e7870,0_0_10px_rgba(249,115,22,0.18)]'
                                  : isCosmicOrange
                                    ? isActive
                                      ? 'border-[#FED7AA]/85 bg-[#A6471E] shadow-[9px_9px_18px_#66250b,-6px_-6px_14px_#cf6233]'
                                      : 'border-[rgba(254,215,170,0.45)] bg-[#A6471E] shadow-[6px_6px_12px_#66250b,-4px_-4px_10px_#cf6233]'
                                    : isActive
                                      ? 'border-sky-300/60 bg-sky-500/15 shadow-[0_8px_24px_rgba(56,189,248,0.2)]'
                                      : 'border-white/15 bg-white/[0.05]')
                        }
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div
                              className={
                                'text-sm font-semibold truncate ' +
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
                              {cv.name}
                            </div>
                            <p
                              className={
                                'text-xs mt-0.5 leading-snug ' +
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
                              {cv.summaryVi}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => onDeleteClonedVoice(cv.id)}
                            aria-label={`Xóa giọng ${cv.name}`}
                            className={
                              isNeu
                                ? 'rounded-lg border border-white/60 bg-[#E6ECF5] px-2 py-1 text-[11px] font-semibold text-rose-600 shadow-[3px_3px_6px_#c8d0e0,-3px_-3px_6px_#ffffff] transition-colors shrink-0'
                                : isNavyOrange
                                  ? 'rounded-lg border border-rose-400/50 bg-[#162447] px-2 py-1 text-[11px] font-semibold text-rose-300 shadow-[3px_3px_6px_#091022,-2px_-2px_5px_#1f3363] transition-colors shrink-0'
                                  : isCement
                                    ? 'rounded-lg border border-[rgba(234,88,12,0.65)] bg-[#B0B7C0] px-2 py-1 text-[11px] font-semibold text-[#EA580C] hover:bg-[linear-gradient(135deg,#F97316,#EA580C)] hover:text-white hover:border-[#FDBA74]/75 shadow-[3px_3px_6px_#8d939a,-3px_-3px_6px_#dce4ee] transition-all shrink-0'
                                    : isEarth
                                      ? 'rounded-lg border border-[rgba(249,115,22,0.75)] bg-[#635E57] px-2 py-1 text-[11px] font-bold text-[#FDBA74] hover:bg-[linear-gradient(135deg,#F97316,#EA580C)] hover:text-white shadow-[5px_5px_10px_#383531,-4px_-4px_8px_#7e7870,0_0_8px_rgba(249,115,22,0.18)] transition-all shrink-0'
                                      : isCosmicOrange
                                        ? 'rounded-lg border border-[rgba(254,215,170,0.45)] bg-[#A6471E] px-2 py-1 text-[11px] font-bold text-[#FDE68A] hover:bg-[#18181B] hover:text-[#FDBA74] shadow-[4px_4px_9px_#66250b,-3px_-3px_7px_#cf6233] transition-all shrink-0'
                                        : 'rounded-lg border border-white/15 bg-white/5 hover:bg-rose-500/25 px-2 py-1 text-[11px] text-slate-300 hover:text-rose-100 transition-colors shrink-0'
                            }
                          >
                            Xóa
                          </button>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            onSelectClonedVoice(cv);
                            onClose();
                          }}
                          className={
                            'w-full rounded-full py-1.5 text-xs font-semibold transition-all ' +
                            (isNeu
                              ? isActive
                                ? 'bg-[#2456D3] text-white shadow-[3px_3px_6px_#b8c2d4,-2px_-2px_6px_#ffffff]'
                                : 'bg-[#E6ECF5] text-[#1E293B] border border-white/60 shadow-[4px_4px_8px_#c8d0e0,-4px_-4px_8px_#ffffff]'
                              : isNavyOrange
                                ? isActive
                                  ? 'bg-[linear-gradient(135deg,#F97316,#EA580C)] text-white border border-[#FDBA74]/70 shadow-[3px_3px_8px_#091022,-2px_-2px_6px_#1f3363]'
                                  : 'bg-[#162447] text-[#F8FAFC] border border-[rgba(249,115,22,0.65)] shadow-[4px_4px_8px_#091022,-3px_-3px_7px_#1f3363] hover:text-[#FB923C]'
                                : isCement
                                  ? isActive
                                    ? 'bg-[linear-gradient(135deg,#F97316,#EA580C)] text-white border border-[#FDBA74]/75 shadow-[4px_4px_8px_#8d939a,-3px_-3px_7px_#dce4ee]'
                                    : 'bg-[#B0B7C0] text-[#EA580C] border border-[rgba(234,88,12,0.65)] shadow-[4px_4px_8px_#8d939a,-4px_-4px_8px_#dce4ee] hover:bg-[#EA580C]/10'
                                  : isEarth
                                    ? isActive
                                      ? 'bg-[linear-gradient(135deg,#F97316,#EA580C)] text-white font-bold border border-[#FDBA74]/80 shadow-[7px_7px_14px_#383531,-4px_-4px_10px_#7e7870,0_0_12px_rgba(249,115,22,0.3)]'
                                      : 'bg-[#635E57] text-[#FFFBEB] font-bold border border-[rgba(249,115,22,0.75)] shadow-[5px_5px_10px_#383531,-4px_-4px_8px_#7e7870,0_0_8px_rgba(249,115,22,0.18)] hover:text-[#FDBA74]'
                                    : isCosmicOrange
                                      ? isActive
                                        ? 'bg-[#18181B] text-[#FDBA74] font-bold border border-[rgba(254,215,170,0.5)] shadow-[6px_6px_14px_#66250b,-4px_-4px_10px_#cf6233]'
                                        : 'bg-[#A6471E] text-[#FFFDF9] font-bold border border-[rgba(254,215,170,0.45)] shadow-[6px_6px_12px_#66250b,-4px_-4px_10px_#cf6233] hover:text-[#FDE68A]'
                                      : isActive
                                        ? 'bg-sky-400/30 text-sky-100 border border-sky-300/40'
                                        : 'bg-white/10 hover:bg-white/20 text-white border border-white/15')
                          }
                        >
                          {isActive ? 'Đang chọn giọng này' : 'Sử dụng giọng này ngay'}
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Voice Cloning & Speech Processing Settings */}
            <div
              className={
                isNeu
                  ? 'rounded-[24px] border border-white/60 bg-[#E6ECF5] p-4 shadow-[8px_8px_16px_#c8d0e0,-8px_-8px_16px_#ffffff] space-y-3.5'
                  : isNavyOrange
                    ? 'rounded-[24px] border border-[rgba(249,115,22,0.65)] bg-[#162447] p-4 shadow-[7px_7px_14px_#091022,-5px_-5px_12px_#1f3363,0_0_12px_rgba(249,115,22,0.15)] space-y-3.5'
                    : isCement
                      ? 'rounded-[24px] border border-[rgba(234,88,12,0.65)] bg-[#B0B7C0] p-4 shadow-[7px_7px_14px_#8d939a,-7px_-7px_14px_#dce4ee] space-y-3.5'
                      : isEarth
                        ? 'rounded-[24px] border border-[rgba(249,115,22,0.75)] bg-[#635E57] p-4 shadow-[10px_10px_20px_#383531,-6px_-6px_14px_#7e7870,0_0_10px_rgba(249,115,22,0.18)] space-y-3.5'
                        : isCosmicOrange
                          ? 'rounded-[26px] border border-[rgba(254,215,170,0.45)] bg-[#A6471E] p-4 shadow-[9px_9px_18px_#66250b,-6px_-6px_14px_#cf6233] space-y-3.5'
                          : 'rounded-[20px] border border-t-white/30 border-white/15 bg-white/[0.06] p-4 space-y-3.5'
              }
            >
              <div className="flex items-center justify-between gap-2">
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
                  Cài đặt sao chép & xử lý giọng
                </h3>
                {!autoEmotion && !autoDialogue && (
                  <span
                    className={
                      'text-[11px] font-semibold ' +
                      (isNeu
                        ? 'text-emerald-600'
                        : isNavyOrange
                          ? 'text-[#FB923C]'
                          : isCement
                            ? 'text-[#EA580C]'
                            : isEarth
                              ? 'text-[#FFFBEB] font-bold'
                              : isCosmicOrange
                                ? 'text-[#FFFDF9] font-bold'
                                : 'text-emerald-300/90')
                    }
                  >
                    Fast Mode
                  </span>
                )}
              </div>

              <div
                className={
                  isNeu
                    ? 'flex items-center justify-between gap-3 rounded-[14px] border border-white/40 bg-[#E6ECF5] px-3.5 py-3 shadow-[inset_3px_3px_6px_#c8d0e0,inset_-3px_-3px_6px_#ffffff]'
                    : isNavyOrange
                      ? 'flex items-center justify-between gap-3 rounded-[14px] border border-[rgba(249,115,22,0.65)] bg-[#111C35] px-3.5 py-3 shadow-[inset_4px_4px_8px_#091022,inset_-3px_-3px_7px_#1f3363]'
                      : isCement
                        ? 'flex items-center justify-between gap-3 rounded-[14px] border border-[rgba(234,88,12,0.65)] bg-[#B0B7C0] px-3.5 py-3 shadow-[inset_4px_4px_8px_#8d939a,inset_-4px_-4px_8px_#dce4ee]'
                        : isEarth
                          ? 'flex items-center justify-between gap-3 rounded-[14px] border border-[rgba(249,115,22,0.75)] bg-[#4E4A44] px-3.5 py-3 shadow-[inset_5px_5px_10px_#383531,inset_-4px_-4px_9px_#7e7870,0_0_10px_rgba(249,115,22,0.18)]'
                          : isCosmicOrange
                            ? 'flex items-center justify-between gap-3 rounded-[14px] border border-[rgba(254,215,170,0.45)] bg-[#873512] px-3.5 py-3 shadow-[inset_5px_5px_10px_#66250b,inset_-4px_-4px_9px_#cf6233]'
                            : 'flex items-center justify-between gap-3 rounded-[14px] border border-white/12 bg-slate-950/45 px-3.5 py-3'
                }
              >
                <div className="min-w-0">
                  <div
                    className={
                      'text-xs sm:text-sm font-semibold ' +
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
                    Tự động nhận diện cảm xúc
                  </div>
                  <p
                    className={
                      'text-[11px] mt-0.5 leading-snug ' +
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
                    Phân tích cảm xúc theo ngữ pháp & dấu câu trước khi tạo âm thanh.
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={autoEmotion}
                  aria-label="Tự động nhận diện cảm xúc"
                  onClick={() => onToggleAutoEmotion(!autoEmotion)}
                  className={
                    'relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 ' +
                    (isNeu
                      ? 'focus-visible:ring-[#2456D3]/50 ' +
                        (autoEmotion
                          ? 'bg-[#2456D3] border-[#2456D3]'
                          : 'bg-[#cbd5e1] border-white/60')
                      : isNavyOrange
                        ? 'focus-visible:ring-[#F97316]/60 ' +
                          (autoEmotion
                            ? 'bg-[linear-gradient(135deg,#F97316,#EA580C)] border-[#FDBA74]/70'
                            : 'bg-[#091022] border-[rgba(249,115,22,0.45)]')
                        : isCement
                          ? 'focus-visible:ring-[#EA580C]/55 ' +
                            (autoEmotion
                              ? 'bg-[linear-gradient(135deg,#F97316,#EA580C)] border-[#FDBA74]/75'
                              : 'bg-[#8d939a]/65 border-[rgba(234,88,12,0.55)]')
                          : isEarth
                            ? 'focus-visible:ring-[#F97316]/60 ' +
                              (autoEmotion
                                ? 'bg-[linear-gradient(135deg,#F97316,#EA580C)] border-[#FDBA74]/80'
                                : 'bg-[#383531] border-[rgba(249,115,22,0.65)]')
                            : isCosmicOrange
                              ? 'focus-visible:ring-[#FDBA74]/60 ' +
                                (autoEmotion
                                  ? 'bg-[#18181B] border-[rgba(254,215,170,0.5)]'
                                  : 'bg-[#66250b] border-[rgba(254,215,170,0.45)]')
                              : 'focus-visible:ring-sky-300/70 ' +
                                (autoEmotion
                                  ? 'bg-sky-500 border-sky-300/60'
                                  : 'bg-slate-700/80 border-white/20'))
                  }
                >
                  <span
                    className={
                      'pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow transition duration-200 ' +
                      (autoEmotion ? 'translate-x-5' : 'translate-x-0.5')
                    }
                  />
                </button>
              </div>

              <div
                className={
                  isNeu
                    ? 'flex items-center justify-between gap-3 rounded-[14px] border border-white/40 bg-[#E6ECF5] px-3.5 py-3 shadow-[inset_3px_3px_6px_#c8d0e0,inset_-3px_-3px_6px_#ffffff]'
                    : isNavyOrange
                      ? 'flex items-center justify-between gap-3 rounded-[14px] border border-[rgba(249,115,22,0.65)] bg-[#111C35] px-3.5 py-3 shadow-[inset_4px_4px_8px_#091022,inset_-3px_-3px_7px_#1f3363]'
                      : isCement
                        ? 'flex items-center justify-between gap-3 rounded-[14px] border border-[rgba(234,88,12,0.65)] bg-[#B0B7C0] px-3.5 py-3 shadow-[inset_4px_4px_8px_#8d939a,inset_-4px_-4px_8px_#dce4ee]'
                        : isEarth
                          ? 'flex items-center justify-between gap-3 rounded-[14px] border border-[rgba(249,115,22,0.75)] bg-[#4E4A44] px-3.5 py-3 shadow-[inset_5px_5px_10px_#383531,inset_-4px_-4px_9px_#7e7870,0_0_10px_rgba(249,115,22,0.18)]'
                          : isCosmicOrange
                            ? 'flex items-center justify-between gap-3 rounded-[14px] border border-[rgba(254,215,170,0.45)] bg-[#873512] px-3.5 py-3 shadow-[inset_5px_5px_10px_#66250b,inset_-4px_-4px_9px_#cf6233]'
                            : 'flex items-center justify-between gap-3 rounded-[14px] border border-white/12 bg-slate-950/45 px-3.5 py-3'
                }
              >
                <div className="min-w-0">
                  <div
                    className={
                      'text-xs sm:text-sm font-semibold ' +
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
                    Tự động đối thoại Nam - Nữ
                  </div>
                  <p
                    className={
                      'text-[11px] mt-0.5 leading-snug ' +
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
                    Tách vai Nam, Nữ, Người dẫn chuyện và tự động đổi giọng theo nhân vật.
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={autoDialogue}
                  aria-label="Tự động đối thoại Nam - Nữ"
                  onClick={() => onToggleAutoDialogue(!autoDialogue)}
                  className={
                    'relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 ' +
                    (isNeu
                      ? 'focus-visible:ring-[#2456D3]/50 ' +
                        (autoDialogue
                          ? 'bg-[#2456D3] border-[#2456D3]'
                          : 'bg-[#cbd5e1] border-white/60')
                      : isNavyOrange
                        ? 'focus-visible:ring-[#F97316]/60 ' +
                          (autoDialogue
                            ? 'bg-[linear-gradient(135deg,#F97316,#EA580C)] border-[#FDBA74]/70'
                            : 'bg-[#091022] border-[rgba(249,115,22,0.45)]')
                        : isCement
                          ? 'focus-visible:ring-[#EA580C]/55 ' +
                            (autoDialogue
                              ? 'bg-[linear-gradient(135deg,#F97316,#EA580C)] border-[#FDBA74]/75'
                              : 'bg-[#8d939a]/65 border-[rgba(234,88,12,0.55)]')
                          : isEarth
                            ? 'focus-visible:ring-[#F97316]/60 ' +
                              (autoDialogue
                                ? 'bg-[linear-gradient(135deg,#F97316,#EA580C)] border-[#FDBA74]/80'
                                : 'bg-[#383531] border-[rgba(249,115,22,0.65)]')
                            : isCosmicOrange
                              ? 'focus-visible:ring-[#FDBA74]/60 ' +
                                (autoDialogue
                                  ? 'bg-[#18181B] border-[rgba(254,215,170,0.5)]'
                                  : 'bg-[#66250b] border-[rgba(254,215,170,0.45)]')
                              : 'focus-visible:ring-sky-300/70 ' +
                                (autoDialogue
                                  ? 'bg-sky-500 border-sky-300/60'
                                  : 'bg-slate-700/80 border-white/20'))
                  }
                >
                  <span
                    className={
                      'pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow transition duration-200 ' +
                      (autoDialogue ? 'translate-x-5' : 'translate-x-0.5')
                    }
                  />
                </button>
              </div>
            </div>

            {/* Theme Switcher Section */}
            <div
              className={
                isNeu
                  ? 'rounded-[24px] border border-white/60 bg-[#E6ECF5] p-4 shadow-[8px_8px_16px_#c8d0e0,-8px_-8px_16px_#ffffff] space-y-3'
                  : isNavyOrange
                    ? 'rounded-[24px] border border-[rgba(249,115,22,0.65)] bg-[#162447] p-4 shadow-[7px_7px_14px_#091022,-5px_-5px_12px_#1f3363,0_0_12px_rgba(249,115,22,0.15)] space-y-3'
                    : isCement
                      ? 'rounded-[24px] border border-[rgba(234,88,12,0.65)] bg-[#B0B7C0] p-4 shadow-[7px_7px_14px_#8d939a,-7px_-7px_14px_#dce4ee] space-y-3'
                      : isEarth
                        ? 'rounded-[24px] border border-[rgba(249,115,22,0.75)] bg-[#635E57] p-4 shadow-[10px_10px_20px_#383531,-6px_-6px_14px_#7e7870,0_0_10px_rgba(249,115,22,0.18)] space-y-3'
                        : isCosmicOrange
                          ? 'rounded-[26px] border border-[rgba(254,215,170,0.45)] bg-[#A6471E] p-4 shadow-[9px_9px_18px_#66250b,-6px_-6px_14px_#cf6233] space-y-3'
                          : 'rounded-[20px] border border-t-white/30 border-white/15 bg-white/[0.06] p-4 space-y-3'
              }
            >
              <div className="flex items-center justify-between gap-2">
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
                              ? 'text-[#FFFDF9] font-extrabold'
                              : 'text-sky-200/85')
                  }
                >
                  Chọn giao diện
                </h3>
                <span
                  className={
                    'text-[11px] font-medium ' +
                    (isNeu
                      ? 'text-[#64748B]'
                      : isNavyOrange
                        ? 'text-[#CBD5E1]'
                        : isCement
                          ? 'text-[#7C2D12]'
                          : isEarth
                            ? 'font-semibold text-[#FFFBEB]'
                            : isCosmicOrange
                              ? 'font-semibold text-[#FDE68A]'
                              : 'text-slate-300/75')
                  }
                >
                  Tự động lưu
                </span>
              </div>

              <div className="space-y-2.5" role="radiogroup" aria-label="Chọn giao diện">
                <button
                  type="button"
                  role="radio"
                  aria-checked={theme === 'dark'}
                  onClick={() => onChangeTheme('dark')}
                  className={
                    'w-full flex items-center justify-between gap-3 rounded-[16px] border px-3.5 py-3 text-left transition-all ' +
                    (isNeu
                      ? 'border-white/60 bg-[#E6ECF5] shadow-[5px_5px_10px_#c8d0e0,-5px_-5px_10px_#ffffff] hover:shadow-[3px_3px_6px_#c8d0e0,-3px_-3px_6px_#ffffff]'
                      : isNavyOrange
                        ? 'border-[rgba(249,115,22,0.65)] bg-[#162447] shadow-[5px_5px_10px_#091022,-4px_-4px_9px_#1f3363,0_0_10px_rgba(249,115,22,0.12)] hover:border-[#F97316]'
                        : isCement
                          ? 'border-[rgba(234,88,12,0.65)] bg-[#B0B7C0] shadow-[5px_5px_10px_#8d939a,-5px_-5px_10px_#dce4ee] hover:bg-[#EA580C]/10'
                          : isEarth
                            ? 'border-[rgba(249,115,22,0.75)] bg-[#635E57] shadow-[7px_7px_14px_#383531,-5px_-5px_11px_#7e7870,0_0_10px_rgba(249,115,22,0.18)] hover:border-[#F97316]'
                            : isCosmicOrange
                              ? 'border-[rgba(254,215,170,0.45)] bg-[#A6471E] shadow-[6px_6px_12px_#66250b,-4px_-4px_10px_#cf6233] hover:border-[#FED7AA]'
                              : theme === 'dark'
                                ? 'border-emerald-400/50 bg-sky-500/15 shadow-[0_6px_20px_rgba(56,189,248,0.18)]'
                                : 'border-white/15 bg-slate-950/45 hover:bg-white/[0.08]')
                  }
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      aria-hidden="true"
                      className="h-9 w-9 shrink-0 rounded-[10px] border border-white/25 bg-[#050814] flex items-center justify-center shadow-inner"
                    >
                      <span className="h-3.5 w-3.5 rounded-full bg-gradient-to-tr from-sky-400 to-indigo-500" />
                    </span>
                    <div className="min-w-0">
                      <div
                        className={
                          'text-xs sm:text-sm font-semibold truncate ' +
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
                        Tối hiện đại (Mặc định)
                      </div>
                      <div
                        className={
                          'text-[11px] truncate ' +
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
                        Giao diện gốc · Kính mờ tối
                      </div>
                    </div>
                  </div>
                  {theme === 'dark' && (
                    <span
                      aria-hidden="true"
                      className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-emerald-500 text-xs font-bold text-white shadow-sm"
                    >
                      ✓
                    </span>
                  )}
                </button>

                <button
                  type="button"
                  role="radio"
                  aria-checked={theme === 'light-neu'}
                  onClick={() => onChangeTheme('light-neu')}
                  className={
                    'w-full flex items-center justify-between gap-3 rounded-[16px] border px-3.5 py-3 text-left transition-all ' +
                    (isNeu
                      ? theme === 'light-neu'
                        ? 'border-[#2456D3]/45 bg-[#E6ECF5] shadow-[inset_4px_4px_8px_#c8d0e0,inset_-4px_-4px_8px_#ffffff]'
                        : 'border-white/60 bg-[#E6ECF5] shadow-[5px_5px_10px_#c8d0e0,-5px_-5px_10px_#ffffff]'
                      : isNavyOrange
                        ? 'border-[rgba(249,115,22,0.65)] bg-[#162447] shadow-[5px_5px_10px_#091022,-4px_-4px_9px_#1f3363,0_0_10px_rgba(249,115,22,0.12)] hover:border-[#F97316]'
                        : isCement
                          ? 'border-[rgba(234,88,12,0.65)] bg-[#B0B7C0] shadow-[5px_5px_10px_#8d939a,-5px_-5px_10px_#dce4ee] hover:bg-[#EA580C]/10'
                          : isEarth
                            ? 'border-[rgba(249,115,22,0.75)] bg-[#635E57] shadow-[7px_7px_14px_#383531,-5px_-5px_11px_#7e7870,0_0_10px_rgba(249,115,22,0.18)] hover:border-[#F97316]'
                            : isCosmicOrange
                              ? 'border-[rgba(254,215,170,0.45)] bg-[#A6471E] shadow-[6px_6px_12px_#66250b,-4px_-4px_10px_#cf6233] hover:border-[#FED7AA]'
                              : theme === 'light-neu'
                                ? 'border-emerald-400/50 bg-sky-500/15'
                                : 'border-white/15 bg-slate-950/45 hover:bg-white/[0.08]')
                  }
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      aria-hidden="true"
                      className="h-9 w-9 shrink-0 rounded-[10px] border border-white/80 bg-[#E6ECF5] flex items-center justify-center shadow-[inset_2px_2px_4px_#c8d0e0,inset_-2px_-2px_4px_#ffffff]"
                    >
                      <span className="h-3.5 w-3.5 rounded-full bg-[#2456D3]" />
                    </span>
                    <div className="min-w-0">
                      <div
                        className={
                          'text-xs sm:text-sm font-semibold truncate ' +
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
                        Sáng nổi khối (Light Neumorphism)
                      </div>
                      <div
                        className={
                          'text-[11px] truncate ' +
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
                        Soft UI · Nền dịu mắt
                      </div>
                    </div>
                  </div>
                  {theme === 'light-neu' && (
                    <span
                      aria-hidden="true"
                      className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-emerald-500 text-xs font-bold text-white shadow-sm"
                    >
                      ✓
                    </span>
                  )}
                </button>

                <button
                  type="button"
                  role="radio"
                  aria-checked={theme === 'cement-neumorphism'}
                  onClick={() => onChangeTheme('cement-neumorphism')}
                  className={
                    'w-full flex items-center justify-between gap-3 rounded-[16px] border px-3.5 py-3 text-left transition-all ' +
                    (isNeu
                      ? 'border-white/60 bg-[#E6ECF5] shadow-[5px_5px_10px_#c8d0e0,-5px_-5px_10px_#ffffff] hover:shadow-[3px_3px_6px_#c8d0e0,-3px_-3px_6px_#ffffff]'
                      : isNavyOrange
                        ? 'border-[rgba(249,115,22,0.65)] bg-[#162447] shadow-[5px_5px_10px_#091022,-4px_-4px_9px_#1f3363,0_0_10px_rgba(249,115,22,0.12)] hover:border-[#F97316]'
                        : isCement
                          ? 'border-[#EA580C] bg-[#B0B7C0] shadow-[inset_4px_4px_8px_#8d939a,inset_-4px_-4px_8px_#dce4ee]'
                          : isEarth
                            ? 'border-[rgba(249,115,22,0.75)] bg-[#635E57] shadow-[7px_7px_14px_#383531,-5px_-5px_11px_#7e7870,0_0_10px_rgba(249,115,22,0.18)] hover:border-[#F97316]'
                            : isCosmicOrange
                              ? 'border-[rgba(254,215,170,0.45)] bg-[#A6471E] shadow-[6px_6px_12px_#66250b,-4px_-4px_10px_#cf6233] hover:border-[#FED7AA]'
                              : 'border-[rgba(234,88,12,0.45)] bg-slate-950/45 hover:bg-white/[0.08]')
                  }
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      aria-hidden="true"
                      className="h-9 w-9 shrink-0 rounded-[10px] border border-[rgba(234,88,12,0.65)] bg-[#B0B7C0] flex items-center justify-center shadow-[3px_3px_6px_#8d939a,-3px_-3px_6px_#dce4ee]"
                    >
                      <span className="h-3.5 w-3.5 rounded-full bg-[#EA580C]" />
                    </span>
                    <div className="min-w-0">
                      <div
                        className={
                          'text-xs sm:text-sm font-semibold truncate ' +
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
                        Xám xi măng viền cam
                      </div>
                      <div
                        className={
                          'text-[11px] truncate ' +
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
                        Cement Grey · Viền & chữ cam
                      </div>
                    </div>
                  </div>
                  {theme === 'cement-neumorphism' && (
                    <span
                      aria-hidden="true"
                      className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[linear-gradient(135deg,#F97316,#EA580C)] text-xs font-bold text-white shadow-sm"
                    >
                      ✓
                    </span>
                  )}
                </button>

                <button
                  type="button"
                  role="radio"
                  aria-checked={theme === 'navy-neumorphism-orange'}
                  onClick={() => onChangeTheme('navy-neumorphism-orange')}
                  className={
                    'w-full flex items-center justify-between gap-3 rounded-[16px] border px-3.5 py-3 text-left transition-all ' +
                    (isNeu
                      ? 'border-white/60 bg-[#E6ECF5] shadow-[5px_5px_10px_#c8d0e0,-5px_-5px_10px_#ffffff] hover:shadow-[3px_3px_6px_#c8d0e0,-3px_-3px_6px_#ffffff]'
                      : isNavyOrange
                        ? 'border-[#F97316] bg-[#111C35] shadow-[inset_4px_4px_8px_#091022,inset_-3px_-3px_7px_#1f3363,0_0_12px_rgba(249,115,22,0.2)]'
                        : isCement
                          ? 'border-[rgba(234,88,12,0.65)] bg-[#B0B7C0] shadow-[5px_5px_10px_#8d939a,-5px_-5px_10px_#dce4ee] hover:bg-[#EA580C]/10'
                          : isEarth
                            ? 'border-[rgba(249,115,22,0.75)] bg-[#635E57] shadow-[7px_7px_14px_#383531,-5px_-5px_11px_#7e7870,0_0_10px_rgba(249,115,22,0.18)] hover:border-[#F97316]'
                            : isCosmicOrange
                              ? 'border-[rgba(254,215,170,0.45)] bg-[#A6471E] shadow-[6px_6px_12px_#66250b,-4px_-4px_10px_#cf6233] hover:border-[#FED7AA]'
                              : 'border-[rgba(249,115,22,0.45)] bg-slate-950/45 hover:bg-white/[0.08]')
                  }
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      aria-hidden="true"
                      className="h-9 w-9 shrink-0 rounded-[10px] border border-[rgba(249,115,22,0.65)] bg-[#162447] flex items-center justify-center shadow-[3px_3px_6px_#091022,-2px_-2px_5px_#1f3363,0_0_8px_rgba(249,115,22,0.2)]"
                    >
                      <span className="h-3.5 w-3.5 rounded-full bg-[#F97316]" />
                    </span>
                    <div className="min-w-0">
                      <div
                        className={
                          'text-xs sm:text-sm font-semibold truncate ' +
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
                        Xanh Navy viền cam
                      </div>
                      <div
                        className={
                          'text-[11px] truncate ' +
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
                        Navy Neumorphism · Viền chỉ cam
                      </div>
                    </div>
                  </div>
                  {theme === 'navy-neumorphism-orange' && (
                    <span
                      aria-hidden="true"
                      className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[linear-gradient(135deg,#F97316,#EA580C)] text-xs font-bold text-white shadow-[0_0_10px_rgba(249,115,22,0.45)]"
                    >
                      ✓
                    </span>
                  )}
                </button>

                <button
                  type="button"
                  role="radio"
                  aria-checked={theme === 'earth-grey-high-relief'}
                  onClick={() => onChangeTheme('earth-grey-high-relief')}
                  className={
                    'w-full flex items-center justify-between gap-3 rounded-[16px] border px-3.5 py-3 text-left transition-all ' +
                    (isNeu
                      ? 'border-white/60 bg-[#E6ECF5] shadow-[5px_5px_10px_#c8d0e0,-5px_-5px_10px_#ffffff] hover:shadow-[3px_3px_6px_#c8d0e0,-3px_-3px_6px_#ffffff]'
                      : isNavyOrange
                        ? 'border-[rgba(249,115,22,0.65)] bg-[#162447] shadow-[5px_5px_10px_#091022,-4px_-4px_9px_#1f3363,0_0_10px_rgba(249,115,22,0.12)] hover:border-[#F97316]'
                        : isCement
                          ? 'border-[rgba(234,88,12,0.65)] bg-[#B0B7C0] shadow-[5px_5px_10px_#8d939a,-5px_-5px_10px_#dce4ee] hover:bg-[#EA580C]/10'
                          : isEarth
                            ? 'border-[#F97316] bg-[#4E4A44] shadow-[inset_5px_5px_10px_#383531,inset_-4px_-4px_9px_#7e7870,0_0_12px_rgba(249,115,22,0.28)]'
                            : isCosmicOrange
                              ? 'border-[rgba(254,215,170,0.45)] bg-[#A6471E] shadow-[6px_6px_12px_#66250b,-4px_-4px_10px_#cf6233] hover:border-[#FED7AA]'
                              : 'border-[rgba(249,115,22,0.45)] bg-slate-950/45 hover:bg-white/[0.08]')
                  }
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      aria-hidden="true"
                      className="h-9 w-9 shrink-0 rounded-[10px] border border-[rgba(249,115,22,0.75)] bg-[#635E57] flex items-center justify-center shadow-[4px_4px_8px_#383531,-3px_-3px_6px_#7e7870,0_0_8px_rgba(249,115,22,0.22)]"
                    >
                      <span className="h-3.5 w-3.5 rounded-full bg-[#F97316]" />
                    </span>
                    <div className="min-w-0">
                      <div
                        className={
                          'text-xs sm:text-sm font-semibold truncate ' +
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
                        Xám đất nổi khối viền cam
                      </div>
                      <div
                        className={
                          'text-[11px] truncate ' +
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
                        Earth Grey · Nổi khối cao viền cam
                      </div>
                    </div>
                  </div>
                  {theme === 'earth-grey-high-relief' && (
                    <span
                      aria-hidden="true"
                      className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[linear-gradient(135deg,#F97316,#EA580C)] text-xs font-bold text-white shadow-[0_0_10px_rgba(249,115,22,0.45)]"
                    >
                      ✓
                    </span>
                  )}
                </button>

                <button
                  type="button"
                  role="radio"
                  aria-checked={theme === 'cosmic-orange-neumorphism'}
                  onClick={() => onChangeTheme('cosmic-orange-neumorphism')}
                  className={
                    'w-full flex items-center justify-between gap-3 rounded-[16px] border px-3.5 py-3 text-left transition-all ' +
                    (isNeu
                      ? 'border-white/60 bg-[#E6ECF5] shadow-[5px_5px_10px_#c8d0e0,-5px_-5px_10px_#ffffff] hover:shadow-[3px_3px_6px_#c8d0e0,-3px_-3px_6px_#ffffff]'
                      : isNavyOrange
                        ? 'border-[rgba(249,115,22,0.65)] bg-[#162447] shadow-[5px_5px_10px_#091022,-4px_-4px_9px_#1f3363,0_0_10px_rgba(249,115,22,0.12)] hover:border-[#F97316]'
                        : isCement
                          ? 'border-[rgba(234,88,12,0.65)] bg-[#B0B7C0] shadow-[5px_5px_10px_#8d939a,-5px_-5px_10px_#dce4ee] hover:bg-[#EA580C]/10'
                          : isEarth
                            ? 'border-[rgba(249,115,22,0.75)] bg-[#635E57] shadow-[7px_7px_14px_#383531,-5px_-5px_11px_#7e7870,0_0_10px_rgba(249,115,22,0.18)] hover:border-[#F97316]'
                            : isCosmicOrange
                              ? 'border-[#FED7AA] bg-[#873512] shadow-[inset_5px_5px_10px_#66250b,inset_-4px_-4px_9px_#cf6233]'
                              : 'border-[rgba(254,215,170,0.45)] bg-slate-950/45 hover:bg-white/[0.08]')
                  }
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      aria-hidden="true"
                      className="h-9 w-9 shrink-0 rounded-[10px] border border-[rgba(254,215,170,0.65)] bg-[#8F3814] [background-image:linear-gradient(145deg,#B85226,#8F3814)] flex items-center justify-center shadow-[4px_4px_8px_#66250b,-3px_-3px_7px_#cf6233]"
                    >
                      <span className="h-3.5 w-3.5 rounded-full bg-[#18181B] ring-2 ring-[#FDBA74]/80" />
                    </span>
                    <div className="min-w-0">
                      <div
                        className={
                          'text-xs sm:text-sm font-semibold truncate ' +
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
                        Cam vũ trụ nổi khối
                      </div>
                      <div
                        className={
                          'text-[11px] truncate ' +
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
                        Cosmic Orange · Kính nhám & Titan đen
                      </div>
                    </div>
                  </div>
                  {theme === 'cosmic-orange-neumorphism' && (
                    <span
                      aria-hidden="true"
                      className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#18181B] border border-[rgba(254,215,170,0.55)] text-xs font-bold text-[#FDBA74] shadow-[3px_3px_7px_#66250b,-2px_-2px_5px_#cf6233]"
                    >
                      ✓
                    </span>
                  )}
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div
              className={
                isNeu
                  ? 'rounded-[24px] border border-white/60 bg-[#E6ECF5] p-4 shadow-[8px_8px_16px_#c8d0e0,-8px_-8px_16px_#ffffff] space-y-3'
                  : isNavyOrange
                    ? 'rounded-[24px] border border-[rgba(249,115,22,0.65)] bg-[#162447] p-4 shadow-[7px_7px_14px_#091022,-5px_-5px_12px_#1f3363,0_0_12px_rgba(249,115,22,0.15)] space-y-3'
                    : isCement
                      ? 'rounded-[24px] border border-[rgba(234,88,12,0.65)] bg-[#B0B7C0] p-4 shadow-[7px_7px_14px_#8d939a,-7px_-7px_14px_#dce4ee] space-y-3'
                      : isEarth
                        ? 'rounded-[24px] border border-[rgba(249,115,22,0.75)] bg-[#635E57] p-4 shadow-[10px_10px_20px_#383531,-6px_-6px_14px_#7e7870,0_0_10px_rgba(249,115,22,0.18)] space-y-3'
                        : isCosmicOrange
                          ? 'rounded-[26px] border border-[rgba(254,215,170,0.45)] bg-[#A6471E] p-4 shadow-[9px_9px_18px_#66250b,-6px_-6px_14px_#cf6233] space-y-3'
                          : 'rounded-[20px] border border-t-white/30 border-white/15 bg-white/[0.06] p-4 space-y-3'
              }
            >
              <div>
                <h3
                  className={
                    'text-sm font-bold ' +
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
                  Quản lý Gemini API Key
                </h3>
                <p
                  className={
                    'text-xs mt-1 leading-relaxed ' +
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
                  Ứng dụng gọi trực tiếp Gemini API trên thiết bị (không cần máy chủ trung gian). Dán 1 hoặc nhiều key (mỗi key 1 dòng — hỗ trợ thoải mái 10–20 key), hệ thống sẽ tự động xoay vòng khi có key hết lượt.
                </p>
              </div>

              <textarea
                rows={5}
                value={rawKeysInput}
                onChange={(e) => setRawKeysInput(e.target.value)}
                placeholder={'Dán 1 hoặc nhiều Gemini API Key (mỗi key một dòng)...\nAIzaSy...\nAIzaSy...'}
                aria-label="Danh sách Gemini API Key"
                spellCheck={false}
                className={
                  isNeu
                    ? 'w-full rounded-[14px] border border-white/50 bg-[#E6ECF5] px-3 py-2.5 text-xs font-mono text-[#1E293B] placeholder:text-[#64748B]/75 shadow-[inset_4px_4px_8px_#c8d0e0,inset_-4px_-4px_8px_#ffffff] focus:outline-none focus:ring-2 focus:ring-[#2456D3]/45 resize-y'
                    : isNavyOrange
                      ? 'w-full rounded-[14px] border border-[rgba(249,115,22,0.65)] bg-[#111C35] px-3 py-2.5 text-xs font-mono text-[#F8FAFC] placeholder:text-[#CBD5E1]/65 shadow-[inset_4px_4px_8px_#091022,inset_-3px_-3px_7px_#1f3363] focus:outline-none focus:border-[#F97316] focus:ring-2 focus:ring-[#F97316]/40 resize-y'
                      : isCement
                        ? 'w-full rounded-[14px] border border-[rgba(234,88,12,0.65)] bg-[#B0B7C0] px-3 py-2.5 text-xs font-mono text-[#7C2D12] placeholder:text-[#9A3412]/75 shadow-[inset_4px_4px_8px_#8d939a,inset_-4px_-4px_8px_#dce4ee] focus:outline-none focus:ring-2 focus:ring-[#EA580C]/45 resize-y'
                        : isEarth
                          ? 'w-full rounded-[14px] border border-[rgba(249,115,22,0.75)] bg-[#4E4A44] px-3 py-2.5 text-xs font-mono font-semibold text-[#FFFBEB] placeholder:text-[#FDBA74]/75 shadow-[inset_5px_5px_10px_#383531,inset_-4px_-4px_9px_#7e7870,0_0_10px_rgba(249,115,22,0.18)] focus:outline-none focus:border-[#F97316] focus:ring-2 focus:ring-[#F97316]/45 resize-y'
                          : isCosmicOrange
                            ? 'w-full rounded-[14px] border border-[rgba(254,215,170,0.45)] bg-[#873512] px-3 py-2.5 text-xs font-mono font-semibold text-[#FFFDF9] placeholder:text-[#FDE68A]/70 shadow-[inset_5px_5px_10px_#66250b,inset_-4px_-4px_9px_#cf6233] focus:outline-none focus:border-[#FED7AA]/80 focus:ring-2 focus:ring-[#FDBA74]/45 resize-y'
                            : 'w-full rounded-[14px] border border-white/25 bg-slate-950/60 px-3 py-2.5 text-xs font-mono text-white placeholder:text-slate-400/80 focus:outline-none focus:ring-2 focus:ring-sky-300/60 resize-y'
                }
              />

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => {
                    if (!rawKeysInput.trim()) {
                      setKeyNotice({
                        ok: false,
                        text: 'Vui lòng dán ít nhất 1 Gemini API Key vào ô phía trên.',
                      });
                      return;
                    }
                    const res = saveApiKeysFromText(rawKeysInput);
                    setApiKeysList(getApiKeysSnapshot());
                    if (res.added === 0 && res.refreshed === 0) {
                      setKeyNotice({
                        ok: false,
                        text: 'Không tìm thấy API Key hợp lệ nào. Hãy kiểm tra lại định dạng key.',
                      });
                      return;
                    }
                    setRawKeysInput('');
                    const parts: string[] = [];
                    if (res.added > 0) parts.push(`đã thêm ${res.added} key mới`);
                    if (res.refreshed > 0) parts.push(`làm mới ${res.refreshed} key sẵn có`);
                    if (res.invalidCount > 0) parts.push(`bỏ qua ${res.invalidCount} dòng không hợp lệ`);
                    setKeyNotice({
                      ok: true,
                      text: `Lưu thành công (${parts.join(', ')}) — Tổng cộng ${res.total} API Key.`,
                    });
                  }}
                  className={
                    isNeu
                      ? 'flex-1 rounded-full bg-[#2456D3] hover:bg-[#1e49b8] border border-[#3b6ae0] px-4 py-2.5 text-xs font-semibold text-white shadow-[5px_5px_12px_#b8c2d4,-4px_-4px_10px_#ffffff] transition-all'
                      : isNavyOrange
                        ? 'flex-1 rounded-full bg-[linear-gradient(135deg,#F97316,#EA580C)] hover:brightness-110 border border-[#FDBA74]/70 px-4 py-2.5 text-xs font-semibold text-white shadow-[5px_5px_12px_#091022,-3px_-3px_8px_#1f3363,0_0_14px_rgba(249,115,22,0.28)] transition-all'
                        : isCement
                          ? 'flex-1 rounded-full bg-[linear-gradient(135deg,#F97316,#EA580C)] hover:brightness-110 border border-[#FDBA74]/75 px-4 py-2.5 text-xs font-semibold text-white shadow-[5px_5px_12px_#8d939a,-4px_-4px_10px_#dce4ee] transition-all'
                          : isEarth
                            ? 'flex-1 rounded-full bg-[linear-gradient(135deg,#F97316,#EA580C)] hover:brightness-110 border border-[#FDBA74]/80 px-4 py-2.5 text-xs font-bold text-white shadow-[8px_8px_16px_#383531,-4px_-4px_10px_#7e7870,0_0_12px_rgba(249,115,22,0.3)] transition-all'
                            : isCosmicOrange
                              ? 'flex-1 rounded-full bg-[#18181B] hover:bg-[#27272A] border border-[rgba(254,215,170,0.5)] px-4 py-2.5 text-xs font-bold text-[#FDBA74] shadow-[6px_6px_14px_#66250b,-4px_-4px_10px_#cf6233] transition-all'
                              : 'flex-1 rounded-full bg-gradient-to-b from-sky-400/90 to-indigo-600/90 hover:from-sky-300 hover:to-indigo-500 border border-t-white/50 border-white/20 px-4 py-2.5 text-xs font-semibold text-white shadow-md transition-all'
                  }
                >
                  Lưu danh sách Key
                </button>
              </div>

              {keyNotice && (
                <p
                  className={
                    'rounded-[12px] border px-3 py-2 text-xs leading-relaxed ' +
                    (keyNotice.ok
                      ? isNeu
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                        : isNavyOrange
                          ? 'border-emerald-400/45 bg-[#122536] text-emerald-200'
                          : isCement
                            ? 'border-[rgba(234,88,12,0.65)] bg-[#B0B7C0] font-semibold text-[#EA580C] shadow-[inset_3px_3px_6px_#8d939a,inset_-3px_-3px_6px_#dce4ee]'
                            : isEarth
                              ? 'border-[rgba(249,115,22,0.75)] bg-[#4E4A44] font-bold text-[#FFFBEB] shadow-[inset_5px_5px_10px_#383531,inset_-4px_-4px_9px_#7e7870,0_0_10px_rgba(249,115,22,0.18)]'
                              : isCosmicOrange
                                ? 'border-[rgba(254,215,170,0.45)] bg-[#873512] font-bold text-[#FFFDF9] shadow-[inset_5px_5px_10px_#66250b,inset_-4px_-4px_9px_#cf6233]'
                                : 'border-emerald-400/35 bg-emerald-500/20 text-emerald-100'
                      : isNeu
                        ? 'border-red-200 bg-red-50 text-red-700'
                        : isNavyOrange
                          ? 'border-red-400/50 bg-[#1a1829] text-red-200'
                          : isCement
                            ? 'border-[rgba(234,88,12,0.85)] bg-[#B0B7C0] font-semibold text-[#7C2D12] shadow-[inset_3px_3px_6px_#8d939a,inset_-3px_-3px_6px_#dce4ee]'
                            : isEarth
                              ? 'border-[rgba(249,115,22,0.85)] bg-[#4E4A44] font-bold text-[#FDBA74] shadow-[inset_5px_5px_10px_#383531,inset_-4px_-4px_9px_#7e7870,0_0_10px_rgba(249,115,22,0.18)]'
                              : isCosmicOrange
                                ? 'border-[rgba(254,215,170,0.6)] bg-[#873512] font-bold text-[#FDE68A] shadow-[inset_5px_5px_10px_#66250b,inset_-4px_-4px_9px_#cf6233]'
                                : 'border-red-400/35 bg-red-500/20 text-red-100')
                  }
                >
                  {keyNotice.text}
                </p>
              )}
            </div>

            <div
              className={
                isNeu
                  ? 'rounded-[24px] border border-white/60 bg-[#E6ECF5] p-4 shadow-[8px_8px_16px_#c8d0e0,-8px_-8px_16px_#ffffff] space-y-3'
                  : isNavyOrange
                    ? 'rounded-[24px] border border-[rgba(249,115,22,0.65)] bg-[#162447] p-4 shadow-[7px_7px_14px_#091022,-5px_-5px_12px_#1f3363,0_0_12px_rgba(249,115,22,0.15)] space-y-3'
                    : isCement
                      ? 'rounded-[24px] border border-[rgba(234,88,12,0.65)] bg-[#B0B7C0] p-4 shadow-[7px_7px_14px_#8d939a,-7px_-7px_14px_#dce4ee] space-y-3'
                      : isEarth
                        ? 'rounded-[24px] border border-[rgba(249,115,22,0.75)] bg-[#635E57] p-4 shadow-[10px_10px_20px_#383531,-6px_-6px_14px_#7e7870,0_0_10px_rgba(249,115,22,0.18)] space-y-3'
                        : isCosmicOrange
                          ? 'rounded-[26px] border border-[rgba(254,215,170,0.45)] bg-[#A6471E] p-4 shadow-[9px_9px_18px_#66250b,-6px_-6px_14px_#cf6233] space-y-3'
                          : 'rounded-[20px] border border-t-white/30 border-white/15 bg-white/[0.06] p-4 space-y-3'
              }
            >
              <div className="flex items-center justify-between gap-2">
                <h4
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
                              ? 'text-[#FFFDF9] font-extrabold'
                              : 'text-sky-200')
                  }
                >
                  Danh sách API Key đã lưu ({apiKeysList.length})
                </h4>
                {apiKeysList.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      clearAllApiKeys();
                      setApiKeysList([]);
                      setKeyNotice({ ok: true, text: 'Đã xóa toàn bộ API Key khỏi thiết bị.' });
                    }}
                    className={
                      isNeu
                        ? 'rounded-[10px] border border-red-200 bg-red-50 hover:bg-red-100 px-2.5 py-1 text-[11px] font-semibold text-red-600 transition-colors'
                        : isNavyOrange
                          ? 'rounded-[10px] border border-rose-400/50 bg-[#162447] hover:bg-rose-500/20 px-2.5 py-1 text-[11px] font-semibold text-rose-300 shadow-[3px_3px_6px_#091022,-2px_-2px_5px_#1f3363] transition-colors'
                          : isCement
                            ? 'rounded-[10px] border border-[rgba(234,88,12,0.65)] bg-[#B0B7C0] px-2.5 py-1 text-[11px] font-semibold text-[#EA580C] shadow-[3px_3px_6px_#8d939a,-3px_-3px_6px_#dce4ee] hover:bg-[linear-gradient(135deg,#F97316,#EA580C)] hover:text-white hover:border-[#FDBA74]/75 transition-all'
                            : isEarth
                              ? 'rounded-[10px] border border-[rgba(249,115,22,0.75)] bg-[#635E57] px-2.5 py-1 text-[11px] font-bold text-[#FDBA74] shadow-[5px_5px_10px_#383531,-4px_-4px_8px_#7e7870,0_0_8px_rgba(249,115,22,0.18)] hover:bg-[linear-gradient(135deg,#F97316,#EA580C)] hover:text-white transition-all'
                              : isCosmicOrange
                                ? 'rounded-[10px] border border-[rgba(254,215,170,0.45)] bg-[#A6471E] px-2.5 py-1 text-[11px] font-bold text-[#FFFDF9] shadow-[4px_4px_9px_#66250b,-3px_-3px_7px_#cf6233] hover:bg-[#18181B] hover:text-[#FDBA74] transition-all'
                                : 'rounded-[10px] border border-red-400/35 bg-red-500/15 hover:bg-red-500/25 px-2.5 py-1 text-[11px] font-semibold text-red-200 transition-colors'
                    }
                  >
                    Xóa tất cả
                  </button>
                )}
              </div>

              {apiKeysList.length === 0 ? (
                <p
                  className={
                    'text-xs leading-relaxed py-2 ' +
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
                  Chưa có API Key nào được lưu trên thiết bị. Hãy dán key ở ô phía trên rồi nhấn{' '}
                  <span
                    className={
                      'font-semibold ' +
                      (isNeu
                        ? 'text-[#2456D3]'
                        : isNavyOrange
                          ? 'text-[#FB923C]'
                          : isCement
                            ? 'text-[#EA580C]'
                            : isEarth
                              ? 'font-bold text-[#FFFBEB]'
                              : isCosmicOrange
                                ? 'font-bold text-[#FFFDF9]'
                                : 'text-sky-200')
                    }
                  >
                    Lưu danh sách Key
                  </span>
                  .
                </p>
              ) : (
                <ul className="space-y-2 max-h-72 overflow-y-auto pr-0.5">
                  {apiKeysList.map((item, idx) => {
                    const isActive = item.status === 'active';
                    const isExhausted = item.status === 'exhausted';
                    const statusLabel = isActive
                      ? 'Đang dùng'
                      : isExhausted
                        ? item.cooldownReason === 'invalid'
                          ? 'Hết lượt · Lỗi key'
                          : 'Hết lượt'
                        : 'Sẵn sàng';

                    const statusBadgeClass = isActive
                      ? isNeu
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                        : isNavyOrange
                          ? 'border-emerald-400/50 bg-emerald-500/15 text-emerald-300'
                          : isCement
                            ? 'border-[#FDBA74]/75 bg-[linear-gradient(135deg,#F97316,#EA580C)] text-white'
                            : isEarth
                              ? 'border-[#FDBA74]/80 bg-[linear-gradient(135deg,#F97316,#EA580C)] text-white font-bold'
                              : isCosmicOrange
                                ? 'border-[rgba(254,215,170,0.5)] bg-[#18181B] text-[#FDBA74] font-bold'
                                : 'border-emerald-400/45 bg-emerald-500/20 text-emerald-200'
                      : isExhausted
                        ? isNeu
                          ? 'border-amber-200 bg-amber-50 text-amber-700'
                          : isNavyOrange
                            ? 'border-amber-400/50 bg-amber-500/15 text-amber-300'
                            : isCement
                              ? 'border-[rgba(234,88,12,0.75)] bg-[#B0B7C0] text-[#7C2D12]'
                              : isEarth
                                ? 'border-[rgba(249,115,22,0.75)] bg-[#4E4A44] text-[#FDBA74] font-bold'
                                : isCosmicOrange
                                  ? 'border-[rgba(254,215,170,0.5)] bg-[#873512] text-[#FDE68A] font-bold'
                                  : 'border-amber-400/45 bg-amber-500/20 text-amber-200'
                        : isNeu
                          ? 'border-[#2456D3]/25 bg-[#2456D3]/10 text-[#2456D3]'
                          : isNavyOrange
                            ? 'border-[rgba(249,115,22,0.55)] bg-[#F97316]/15 text-[#FB923C]'
                            : isCement
                              ? 'border-[rgba(234,88,12,0.6)] bg-[#B0B7C0] text-[#EA580C]'
                              : isEarth
                                ? 'border-[rgba(249,115,22,0.75)] bg-[#635E57] text-[#FFFBEB] font-bold'
                                : isCosmicOrange
                                  ? 'border-[rgba(254,215,170,0.45)] bg-[#A6471E] text-[#FFFDF9] font-bold'
                                  : 'border-sky-300/30 bg-sky-500/15 text-sky-200';

                    return (
                      <li
                        key={item.id}
                        className={
                          'rounded-[14px] border p-3 transition-colors flex items-center justify-between gap-2 ' +
                          (isNeu
                            ? isActive
                              ? 'border-emerald-300 bg-[#E6ECF5] shadow-[4px_4px_8px_#c8d0e0,-4px_-4px_8px_#ffffff]'
                              : 'border-white/50 bg-[#E6ECF5] shadow-[inset_3px_3px_6px_#c8d0e0,inset_-3px_-3px_6px_#ffffff]'
                            : isNavyOrange
                              ? isActive
                                ? 'border-[#F97316] bg-[#162447] shadow-[4px_4px_8px_#091022,-3px_-3px_7px_#1f3363,0_0_10px_rgba(249,115,22,0.18)]'
                                : 'border-[rgba(249,115,22,0.65)] bg-[#111C35] shadow-[inset_4px_4px_8px_#091022,inset_-3px_-3px_7px_#1f3363]'
                              : isCement
                                ? isActive
                                  ? 'border-[#EA580C] bg-[#B0B7C0] shadow-[5px_5px_10px_#8d939a,-5px_-5px_10px_#dce4ee]'
                                  : 'border-[rgba(234,88,12,0.65)] bg-[#B0B7C0] shadow-[inset_3px_3px_6px_#8d939a,inset_-3px_-3px_6px_#dce4ee]'
                                : isEarth
                                  ? isActive
                                    ? 'border-[#F97316] bg-[#635E57] shadow-[7px_7px_14px_#383531,-5px_-5px_11px_#7e7870,0_0_12px_rgba(249,115,22,0.24)]'
                                    : 'border-[rgba(249,115,22,0.75)] bg-[#4E4A44] shadow-[inset_5px_5px_10px_#383531,inset_-4px_-4px_9px_#7e7870,0_0_10px_rgba(249,115,22,0.18)]'
                                  : isCosmicOrange
                                    ? isActive
                                      ? 'border-[#FED7AA] bg-[#A6471E] shadow-[6px_6px_12px_#66250b,-4px_-4px_10px_#cf6233]'
                                      : 'border-[rgba(254,215,170,0.45)] bg-[#873512] shadow-[inset_5px_5px_10px_#66250b,inset_-4px_-4px_9px_#cf6233]'
                                    : isActive
                                      ? 'border-emerald-300/40 bg-emerald-500/10'
                                      : 'border-white/15 bg-slate-950/45')
                        }
                      >
                        <div className="min-w-0 space-y-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span
                              className={
                                'text-[11px] font-semibold tabular-nums ' +
                                (isNeu
                                  ? 'text-[#64748B]'
                                  : isNavyOrange
                                    ? 'text-[#CBD5E1]'
                                    : isCement
                                      ? 'text-[#7C2D12]'
                                      : isEarth
                                        ? 'font-bold text-[#FDBA74]'
                                        : isCosmicOrange
                                          ? 'font-bold text-[#FDE68A]'
                                          : 'text-slate-400')
                              }
                            >
                              #{idx + 1}
                            </span>
                            <span
                              className={
                                'font-mono text-xs font-semibold truncate ' +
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
                              {item.maskedKey}
                            </span>
                            <span
                              className={
                                'rounded-[8px] border px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap ' +
                                statusBadgeClass
                              }
                            >
                              {statusLabel}
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          {(!isActive || isExhausted) && (
                            <button
                              type="button"
                              onClick={() => {
                                selectActiveApiKey(item.id);
                                setApiKeysList(getApiKeysSnapshot());
                              }}
                              className={
                                isNeu
                                  ? 'rounded-[10px] border border-white/60 bg-[#2456D3] hover:bg-[#1e49b8] px-2.5 py-1 text-[11px] font-semibold text-white transition-colors whitespace-nowrap'
                                  : isNavyOrange
                                    ? 'rounded-[10px] border border-[#FDBA74]/70 bg-[linear-gradient(135deg,#F97316,#EA580C)] hover:brightness-110 px-2.5 py-1 text-[11px] font-semibold text-white transition-all whitespace-nowrap'
                                    : isCement
                                      ? 'rounded-[10px] border border-[#FDBA74]/75 bg-[linear-gradient(135deg,#F97316,#EA580C)] hover:brightness-110 px-2.5 py-1 text-[11px] font-semibold text-white transition-all whitespace-nowrap shadow-[3px_3px_6px_#8d939a,-2px_-2px_5px_#dce4ee]'
                                      : isEarth
                                        ? 'rounded-[10px] border border-[#FDBA74]/80 bg-[linear-gradient(135deg,#F97316,#EA580C)] hover:brightness-110 px-2.5 py-1 text-[11px] font-bold text-white transition-all whitespace-nowrap shadow-[5px_5px_10px_#383531,-3px_-3px_7px_#7e7870,0_0_8px_rgba(249,115,22,0.25)]'
                                        : isCosmicOrange
                                          ? 'rounded-[10px] border border-[rgba(254,215,170,0.5)] bg-[#18181B] hover:bg-[#27272A] px-2.5 py-1 text-[11px] font-bold text-[#FDBA74] transition-all whitespace-nowrap shadow-[4px_4px_9px_#66250b,-3px_-3px_7px_#cf6233]'
                                          : 'rounded-[10px] border border-sky-300/35 bg-sky-500/20 hover:bg-sky-500/35 px-2.5 py-1 text-[11px] font-semibold text-sky-100 transition-colors whitespace-nowrap'
                              }
                            >
                              {isExhausted ? 'Thử lại' : 'Dùng key'}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              deleteApiKeyById(item.id);
                              setApiKeysList(getApiKeysSnapshot());
                            }}
                            aria-label={`Xóa key ${item.maskedKey}`}
                            className={
                              isNeu
                                ? 'rounded-[10px] border border-white/60 bg-[#E6ECF5] hover:text-red-600 px-2.5 py-1 text-[11px] font-medium text-[#1E293B] shadow-[3px_3px_6px_#c8d0e0,-3px_-3px_6px_#ffffff] transition-colors'
                                : isNavyOrange
                                  ? 'rounded-[10px] border border-[rgba(249,115,22,0.65)] bg-[#162447] hover:text-rose-300 px-2.5 py-1 text-[11px] font-medium text-[#F8FAFC] shadow-[3px_3px_6px_#091022,-2px_-2px_5px_#1f3363] transition-colors'
                                  : isCement
                                    ? 'rounded-[10px] border border-[rgba(234,88,12,0.65)] bg-[#B0B7C0] hover:bg-[linear-gradient(135deg,#F97316,#EA580C)] hover:text-white hover:border-[#FDBA74]/75 px-2.5 py-1 text-[11px] font-semibold text-[#EA580C] shadow-[3px_3px_6px_#8d939a,-3px_-3px_6px_#dce4ee] transition-all'
                                    : isEarth
                                      ? 'rounded-[10px] border border-[rgba(249,115,22,0.75)] bg-[#635E57] hover:bg-[linear-gradient(135deg,#F97316,#EA580C)] hover:text-white px-2.5 py-1 text-[11px] font-bold text-[#FDBA74] shadow-[5px_5px_10px_#383531,-4px_-4px_8px_#7e7870,0_0_8px_rgba(249,115,22,0.18)] transition-all'
                                      : isCosmicOrange
                                        ? 'rounded-[10px] border border-[rgba(254,215,170,0.45)] bg-[#A6471E] hover:bg-[#18181B] hover:text-[#FDBA74] px-2.5 py-1 text-[11px] font-bold text-[#FFFDF9] shadow-[4px_4px_9px_#66250b,-3px_-3px_7px_#cf6233] transition-all'
                                        : 'rounded-[10px] border border-white/15 bg-white/[0.08] hover:bg-red-500/25 hover:border-red-400/40 px-2.5 py-1 text-[11px] font-medium text-slate-200 hover:text-red-100 transition-colors'
                            }
                          >
                            Xóa
                          </button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </div>
        )}

        <div
          className={
            'mt-auto pt-4 border-t space-y-2.5 text-xs ' +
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
                      : 'border-white/12 text-slate-400')
          }
        >
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono font-semibold tabular-nums">
              Phiên bản{' '}
              <span
                className={
                  isNeu
                    ? 'text-[#1E293B]'
                    : isNavyOrange
                      ? 'text-[#F8FAFC]'
                      : isCement
                        ? 'text-[#EA580C]'
                        : isEarth
                          ? 'font-extrabold text-[#FFFBEB]'
                          : isCosmicOrange
                            ? 'font-extrabold text-[#FFFDF9]'
                            : 'text-slate-200'
                }
              >
                v{APP_VERSION}
              </span>
            </span>

            {onCheckForUpdate && (
              <button
                type="button"
                disabled={checkingUpdate}
                onClick={onCheckForUpdate}
                className={
                  'inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[11px] font-semibold transition-all disabled:opacity-55 whitespace-nowrap ' +
                  (isNeu
                    ? 'border-white/70 bg-[#E6ECF5] text-[#2456D3] shadow-[3px_3px_6px_#c8d0e0,-3px_-3px_6px_#ffffff] hover:shadow-[2px_2px_4px_#c8d0e0,-2px_-2px_4px_#ffffff] active:shadow-[inset_2px_2px_4px_#c8d0e0,inset_-2px_-2px_4px_#ffffff]'
                    : isNavyOrange
                      ? 'border-[rgba(249,115,22,0.65)] bg-[#162447] text-[#FB923C] shadow-[4px_4px_8px_#091022,-3px_-3px_7px_#1f3363,0_0_10px_rgba(249,115,22,0.12)] hover:text-[#FDBA74]'
                      : isCement
                        ? 'border-[rgba(234,88,12,0.65)] bg-[#B0B7C0] text-[#EA580C] shadow-[4px_4px_8px_#8d939a,-4px_-4px_8px_#dce4ee] hover:bg-[#EA580C]/10 active:shadow-[inset_2px_2px_4px_#8d939a,inset_-2px_-2px_4px_#dce4ee]'
                        : isEarth
                          ? 'border-[rgba(249,115,22,0.75)] bg-[#635E57] font-bold text-[#FFFBEB] shadow-[5px_5px_10px_#383531,-4px_-4px_8px_#7e7870,0_0_8px_rgba(249,115,22,0.18)] hover:text-[#FDBA74]'
                          : isCosmicOrange
                            ? 'border-[rgba(254,215,170,0.45)] bg-[#A6471E] font-bold text-[#FFFDF9] shadow-[5px_5px_10px_#66250b,-3px_-3px_8px_#cf6233] hover:text-[#FDE68A]'
                            : 'border-sky-300/35 bg-sky-500/15 hover:bg-sky-500/25 text-sky-100')
                }
              >
                {checkingUpdate ? (
                  <>
                    <svg
                      className="h-3 w-3 animate-spin shrink-0"
                      viewBox="0 0 24 24"
                      fill="none"
                      aria-hidden="true"
                    >
                      <circle
                        className="opacity-25"
                        cx="12"
                        cy="12"
                        r="10"
                        stroke="currentColor"
                        strokeWidth="4"
                      />
                      <path
                        className="opacity-75"
                        fill="currentColor"
                        d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"
                      />
                    </svg>
                    <span>Đang kiểm tra...</span>
                  </>
                ) : (
                  <span>Kiểm tra cập nhật</span>
                )}
              </button>
            )}
          </div>

          {updateCheckNotice && (
            <p
              className={
                'rounded-[10px] border px-2.5 py-1.5 text-[11px] leading-snug text-center ' +
                (updateCheckNotice.ok
                  ? isNeu
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                    : isNavyOrange
                      ? 'border-[rgba(249,115,22,0.5)] bg-[#111C35] text-[#FB923C]'
                      : isCement
                        ? 'border-[rgba(234,88,12,0.65)] bg-[#B0B7C0] font-semibold text-[#EA580C] shadow-[inset_2px_2px_4px_#8d939a,inset_-2px_-2px_4px_#dce4ee]'
                        : isEarth
                          ? 'border-[rgba(249,115,22,0.75)] bg-[#4E4A44] font-bold text-[#FFFBEB] shadow-[inset_4px_4px_8px_#383531,inset_-3px_-3px_7px_#7e7870,0_0_8px_rgba(249,115,22,0.18)]'
                          : isCosmicOrange
                            ? 'border-[rgba(254,215,170,0.45)] bg-[#873512] font-bold text-[#FFFDF9] shadow-[inset_4px_4px_8px_#66250b,inset_-3px_-3px_7px_#cf6233]'
                            : 'border-emerald-400/30 bg-emerald-500/15 text-emerald-100'
                  : isNeu
                    ? 'border-amber-200 bg-amber-50 text-amber-700'
                    : isNavyOrange
                      ? 'border-amber-400/45 bg-[#1b2238] text-amber-200'
                      : isCement
                        ? 'border-[rgba(234,88,12,0.85)] bg-[#B0B7C0] font-semibold text-[#7C2D12] shadow-[inset_2px_2px_4px_#8d939a,inset_-2px_-2px_4px_#dce4ee]'
                        : isEarth
                          ? 'border-[rgba(249,115,22,0.85)] bg-[#4E4A44] font-bold text-[#FDBA74] shadow-[inset_4px_4px_8px_#383531,inset_-3px_-3px_7px_#7e7870,0_0_8px_rgba(249,115,22,0.18)]'
                          : isCosmicOrange
                            ? 'border-[rgba(254,215,170,0.6)] bg-[#873512] font-bold text-[#FDE68A] shadow-[inset_4px_4px_8px_#66250b,inset_-3px_-3px_7px_#cf6233]'
                            : 'border-amber-400/30 bg-amber-500/15 text-amber-100')
              }
            >
              {updateCheckNotice.text}
            </p>
          )}

          <div className="text-center">
            GIỌNG NÓI VIỆT · Nhà phát triển:{' '}
            <span
              className={
                'font-semibold ' +
                (isNeu
                  ? 'text-[#2456D3]'
                  : isNavyOrange
                    ? 'text-[#FB923C]'
                    : isCement
                      ? 'text-[#EA580C]'
                      : isEarth
                        ? 'font-bold text-[#FDBA74]'
                        : isCosmicOrange
                          ? 'font-bold text-[#FFFDF9]'
                          : 'text-sky-200')
              }
            >
              Tân Nguyễn
            </span>
          </div>
        </div>
      </aside>
    </div>
  );
};
