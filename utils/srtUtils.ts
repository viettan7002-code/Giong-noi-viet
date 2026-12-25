import {
  ApkInstaller,
  isAndroidNativeAudioShareAvailable,
  isAndroidNativeFileSaveAvailable,
} from './apkInstaller';
import type { SavedFileResult } from './audioShare';

export interface SubtitleSegment {
  text: string;
  pauseAfterMs: number;
}

const MAX_CUE_CHARS = 78;

const pad = (n: number, len: number = 2): string => String(n).padStart(len, '0');

/**
 * Formats milliseconds into strict SRT timestamp format: HH:MM:SS,mmm
 */
export function formatSrtTimestamp(totalMs: number): string {
  const safeMs = Math.max(0, Math.round(Number.isFinite(totalMs) ? totalMs : 0));
  const hours = Math.floor(safeMs / 3_600_000);
  const minutes = Math.floor((safeMs % 3_600_000) / 60_000);
  const seconds = Math.floor((safeMs % 60_000) / 1000);
  const millis = safeMs % 1000;
  return `${pad(hours)}:${pad(minutes)}:${pad(seconds)},${pad(millis, 3)}`;
}

/**
 * Builds a clean UTF-8 CapCut-friendly .srt filename paired with the WAV timestamp.
 */
export function formatSrtFileName(timestamp: number = Date.now()): string {
  const date = new Date(Number.isFinite(timestamp) ? timestamp : Date.now());
  const year = date.getFullYear();
  const month = pad(date.getMonth() + 1);
  const day = pad(date.getDate());
  const hours = pad(date.getHours());
  const minutes = pad(date.getMinutes());
  return `GNV_${year}${month}${day}_${hours}${minutes}.srt`;
}

/**
 * Strips SSML tags from input text so subtitle cues only contain spoken words.
 */
function cleanTextForSubtitles(rawText: string, isSSML: boolean): string {
  let cleaned = rawText.replace(/\r\n?/g, '\n');
  if (isSSML) {
    cleaned = cleaned.replace(/<break[^>]*\/?>/gi, ' ');
    cleaned = cleaned.replace(/<[^>]+>/g, ' ');
  }
  return cleaned;
}

/**
 * Splits an overly long sentence into smaller, CapCut-readable chunks
 * without breaking words whenever possible.
 */
function wrapLongSentence(sentence: string, maxChars: number = MAX_CUE_CHARS): SubtitleSegment[] {
  const trimmed = sentence.trim();
  if (!trimmed) return [];
  if (trimmed.length <= maxChars) {
    return [{ text: trimmed, pauseAfterMs: 260 }];
  }

  // First try splitting on natural clause boundaries (comma, colon, em-dash).
  const clauses = trimmed
    .split(/(?<=[,:;–—])\s+/)
    .map((c) => c.trim())
    .filter(Boolean);

  const merged: string[] = [];
  let buffer = '';

  for (const clause of clauses) {
    if (!buffer) {
      buffer = clause;
    } else if ((buffer + ' ' + clause).length <= maxChars) {
      buffer = `${buffer} ${clause}`;
    } else {
      merged.push(buffer);
      buffer = clause;
    }
  }
  if (buffer) merged.push(buffer);

  const result: SubtitleSegment[] = [];
  for (let i = 0; i < merged.length; i++) {
    const part = merged[i];
    const isLastPart = i === merged.length - 1;
    if (part.length <= maxChars) {
      result.push({ text: part, pauseAfterMs: isLastPart ? 260 : 120 });
      continue;
    }

    // Fallback: wrap by words near maxChars.
    const words = part.split(/\s+/).filter(Boolean);
    let line = '';
    const subParts: string[] = [];
    for (const word of words) {
      if (!line) {
        line = word;
      } else if ((line + ' ' + word).length <= maxChars) {
        line = `${line} ${word}`;
      } else {
        subParts.push(line);
        line = word;
      }
    }
    if (line) subParts.push(line);

    subParts.forEach((sub, j) => {
      const isLastSub = j === subParts.length - 1;
      result.push({
        text: sub,
        pauseAfterMs: isLastPart && isLastSub ? 260 : isLastSub ? 120 : 60,
      });
    });
  }

  return result;
}

/**
 * Splits script text into ordered subtitle segments with natural pause weights.
 */
export function splitTextIntoSubtitleSegments(
  rawText: string,
  isSSML: boolean = false
): SubtitleSegment[] {
  const cleaned = cleanTextForSubtitles(rawText, isSSML);
  const paragraphs = cleaned
    .split(/\n+/)
    .map((p) => p.replace(/[ \t]+/g, ' ').trim())
    .filter(Boolean);

  const segments: SubtitleSegment[] = [];

  for (let pIdx = 0; pIdx < paragraphs.length; pIdx++) {
    const paragraph = paragraphs[pIdx];
    // Split on sentence-ending punctuation followed by whitespace or end of paragraph.
    // Avoids splitting decimals like "3.5" or "1.000".
    const sentences = paragraph
      .split(/(?<=[.!?…;])\s+(?=\S)/)
      .map((s) => s.trim())
      .filter(Boolean);

    const paraSegments: SubtitleSegment[] = [];
    for (const sentence of sentences) {
      paraSegments.push(...wrapLongSentence(sentence));
    }

    if (paraSegments.length > 0 && pIdx < paragraphs.length - 1) {
      paraSegments[paraSegments.length - 1].pauseAfterMs = 420;
    }

    segments.push(...paraSegments);
  }

  if (segments.length > 0) {
    segments[segments.length - 1].pauseAfterMs = 0;
  }

  return segments;
}

/**
 * Parses the exact audio duration in seconds from a PCM WAV Blob header.
 * Falls back to Web Audio decoding if header chunks are unavailable.
 */
export async function getWavDurationSeconds(blob: Blob): Promise<number> {
  try {
    const arrayBuffer = await blob.arrayBuffer();
    if (arrayBuffer.byteLength >= 44) {
      const view = new DataView(arrayBuffer);
      const readFourCC = (offset: number): string =>
        String.fromCharCode(
          view.getUint8(offset),
          view.getUint8(offset + 1),
          view.getUint8(offset + 2),
          view.getUint8(offset + 3)
        );

      if (readFourCC(0) === 'RIFF' && readFourCC(8) === 'WAVE') {
        let byteRate = 0;
        let dataSize = 0;
        let offset = 12;

        while (offset + 8 <= view.byteLength) {
          const chunkId = readFourCC(offset);
          const chunkSize = view.getUint32(offset + 4, true);
          const chunkDataStart = offset + 8;

          if (chunkId === 'fmt ' && chunkDataStart + 12 <= view.byteLength) {
            byteRate = view.getUint32(chunkDataStart + 8, true);
          } else if (chunkId === 'data') {
            dataSize = Math.min(chunkSize, Math.max(0, view.byteLength - chunkDataStart));
          }

          if (byteRate > 0 && dataSize > 0) {
            const seconds = dataSize / byteRate;
            if (Number.isFinite(seconds) && seconds > 0) {
              return seconds;
            }
          }

          // Chunks are word-aligned (padded to an even byte count).
          const nextOffset = chunkDataStart + chunkSize + (chunkSize % 2);
          if (nextOffset <= offset) break;
          offset = nextOffset;
        }
      }
    }

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (AudioCtx) {
      const ctx = new AudioCtx();
      try {
        const decoded = await ctx.decodeAudioData(arrayBuffer.slice(0));
        if (Number.isFinite(decoded.duration) && decoded.duration > 0) {
          return decoded.duration;
        }
      } finally {
        ctx.close().catch(() => undefined);
      }
    }
  } catch {
    // Caller may fall back to HTMLAudioElement.duration
  }

  return 0;
}

/**
 * Generates standard UTF-8 SRT subtitle content synced proportionally to the WAV duration.
 */
export function generateSrtContent(
  rawText: string,
  totalDurationSeconds: number,
  options?: { isSSML?: boolean }
): string {
  const segments = splitTextIntoSubtitleSegments(rawText, Boolean(options?.isSSML));
  if (segments.length === 0) return '';

  const fallbackSeconds = Math.max(1.5, segments.length * 2.2);
  const safeDurationSeconds =
    Number.isFinite(totalDurationSeconds) && totalDurationSeconds > 0
      ? totalDurationSeconds
      : fallbackSeconds;
  const totalMs = Math.max(segments.length * 200, Math.round(safeDurationSeconds * 1000));

  // Keep pause budget reasonable so short recordings still leave plenty of speaking time.
  const rawTotalPauseMs = segments.reduce((sum, seg) => sum + seg.pauseAfterMs, 0);
  const maxAllowedPauseMs = Math.round(totalMs * 0.28);
  const pauseScale =
    rawTotalPauseMs > maxAllowedPauseMs && rawTotalPauseMs > 0
      ? maxAllowedPauseMs / rawTotalPauseMs
      : 1;

  const scaledPauses = segments.map((seg, idx) =>
    idx === segments.length - 1 ? 0 : Math.round(seg.pauseAfterMs * pauseScale)
  );
  const totalPauseMs = scaledPauses.reduce((sum, p) => sum + p, 0);
  const speakingBudgetMs = Math.max(segments.length * 100, totalMs - totalPauseMs);

  // Weight speaking time by non-whitespace character count (minimum 1).
  const weights = segments.map((seg) => {
    const compact = seg.text.replace(/\s+/g, '');
    return Math.max(1, compact.length);
  });
  const totalWeight = weights.reduce((sum, w) => sum + w, 0);

  let cursorMs = 0;
  const blocks: string[] = [];

  for (let i = 0; i < segments.length; i++) {
    const isLast = i === segments.length - 1;
    const startMs = cursorMs;
    const allocatedSpeakMs = Math.max(
      100,
      Math.round((weights[i] / totalWeight) * speakingBudgetMs)
    );
    const endMs = isLast
      ? totalMs
      : Math.min(totalMs - (segments.length - 1 - i) * 100, startMs + allocatedSpeakMs);
    const safeEndMs = Math.max(startMs + 80, endMs);

    blocks.push(
      `${i + 1}\n${formatSrtTimestamp(startMs)} --> ${formatSrtTimestamp(safeEndMs)}\n${segments[i].text}`
    );

    cursorMs = isLast ? totalMs : Math.min(totalMs, safeEndMs + scaledPauses[i]);
  }

  return `${blocks.join('\n\n')}\n`;
}

/**
 * Saves UTF-8 .srt subtitles into Android public Download/GNV/ when running in Capacitor APK,
 * or triggers a standard UTF-8 Blob download in web browsers.
 */
export async function downloadSrtFile(
  srtContent: string,
  fileName: string
): Promise<SavedFileResult> {
  const mimeType = 'application/x-subrip';

  if (isAndroidNativeFileSaveAvailable()) {
    const saved = await ApkInstaller.saveFileToDownloads({
      textContent: srtContent,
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

  const utf8Blob = new Blob([srtContent], { type: 'application/x-subrip;charset=utf-8' });
  const downloadHref = URL.createObjectURL(utf8Blob);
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

/**
 * Shares a UTF-8 .srt subtitle file via Android native FileProvider chooser or Web Share API.
 */
export async function shareSrtContent(srtContent: string, fileName: string): Promise<void> {
  const mimeType = 'application/x-subrip';

  if (isAndroidNativeAudioShareAvailable()) {
    await ApkInstaller.shareFile({
      textContent: srtContent,
      fileName,
      mimeType,
    });
    return;
  }

  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      const srtFile = new File([srtContent], fileName, { type: 'application/x-subrip;charset=utf-8' });
      const canShareFiles =
        typeof navigator.canShare === 'function'
          ? navigator.canShare({ files: [srtFile] })
          : true;
      if (canShareFiles) {
        await navigator.share({ files: [srtFile], title: fileName });
        return;
      }
    } catch (err: unknown) {
      if ((err as { name?: string } | undefined)?.name === 'AbortError') {
        return;
      }
    }
  }

  await downloadSrtFile(srtContent, fileName);
}
