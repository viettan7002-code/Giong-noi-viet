declare const __APP_VERSION__: string | undefined;
declare const __GITHUB_REPO__: string | undefined;

export function normalizeVersionString(raw: string): string {
  return raw.trim().replace(/^[vV]+/, '').trim();
}

const rawAppVersion =
  (typeof __APP_VERSION__ === 'string' && __APP_VERSION__.trim()) ||
  (typeof import.meta !== 'undefined' && import.meta.env?.VITE_APP_VERSION?.trim()) ||
  '1.0.0';

export const APP_VERSION: string = normalizeVersionString(rawAppVersion) || '1.0.0';

export const GITHUB_REPO: string =
  (typeof __GITHUB_REPO__ === 'string' && __GITHUB_REPO__.trim()) ||
  (typeof import.meta !== 'undefined' && import.meta.env?.VITE_GITHUB_REPO?.trim()) ||
  'viettan7002-code/App-m-i-';

export const DISMISSED_UPDATE_TAG_STORAGE_KEY = 'giongnoiviet_dismissed_update_tag_v1';

export interface ReleaseUpdateInfo {
  latestVersion: string;
  tagName: string;
  releaseName: string;
  body: string;
  publishedAt: string | null;
  apkDownloadUrl: string;
  apkFileName: string;
  apkSizeBytes: number | null;
  releasePageUrl: string;
}

export type UpdateCheckResult =
  | { status: 'update-available'; update: ReleaseUpdateInfo }
  | { status: 'up-to-date'; latestVersion: string; tagName: string }
  | { status: 'no-release'; reason: 'private-or-missing' | 'empty' | 'unknown'; message: string }
  | { status: 'error'; message: string };

interface GitHubReleaseAssetApi {
  name?: unknown;
  browser_download_url?: unknown;
  size?: unknown;
}

interface GitHubReleaseApiResponse {
  tag_name?: unknown;
  name?: unknown;
  body?: unknown;
  html_url?: unknown;
  published_at?: unknown;
  draft?: unknown;
  prerelease?: unknown;
  assets?: unknown;
}

export function compareVersions(aRaw: string, bRaw: string): number {
  const aClean = normalizeVersionString(aRaw);
  const bClean = normalizeVersionString(bRaw);
  if (!aClean && !bClean) return 0;
  if (!aClean) return -1;
  if (!bClean) return 1;

  const [aMain, aPre] = aClean.split('-', 2);
  const [bMain, bPre] = bClean.split('-', 2);

  const aParts = aMain.split('.').map((p) => {
    const num = Number.parseInt(p.replace(/[^0-9]/g, ''), 10);
    return Number.isFinite(num) ? num : 0;
  });
  const bParts = bMain.split('.').map((p) => {
    const num = Number.parseInt(p.replace(/[^0-9]/g, ''), 10);
    return Number.isFinite(num) ? num : 0;
  });

  const maxLen = Math.max(aParts.length, bParts.length);
  for (let i = 0; i < maxLen; i++) {
    const av = aParts[i] ?? 0;
    const bv = bParts[i] ?? 0;
    if (av > bv) return 1;
    if (av < bv) return -1;
  }

  if (!aPre && bPre) return 1;
  if (aPre && !bPre) return -1;
  if (aPre && bPre) return aPre.localeCompare(bPre);
  return 0;
}

function sanitizeHttpsUrl(raw: unknown): string | null {
  if (typeof raw !== 'string' || !raw.trim()) return null;
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export function formatApkSize(bytes: number | null): string | null {
  if (bytes === null || !Number.isFinite(bytes) || bytes <= 0) return null;
  const mb = bytes / (1024 * 1024);
  if (mb >= 1) {
    return `${mb.toFixed(1)} MB`;
  }
  const kb = Math.max(1, Math.round(bytes / 1024));
  return `${kb} KB`;
}

function buildUpdateCheckResultFromRelease(
  data: GitHubReleaseApiResponse,
  repo: string
): UpdateCheckResult | null {
  if (!data || data.draft === true) {
    return null;
  }

  const tagName = typeof data.tag_name === 'string' ? data.tag_name.trim() : '';
  if (!tagName) {
    return null;
  }

  const latestVersion = normalizeVersionString(tagName);
  if (compareVersions(latestVersion, APP_VERSION) <= 0) {
    return {
      status: 'up-to-date',
      latestVersion,
      tagName,
    };
  }

  const rawAssets = Array.isArray(data.assets)
    ? (data.assets as GitHubReleaseAssetApi[])
    : [];

  const apkAsset =
    rawAssets.find(
      (asset) =>
        typeof asset?.name === 'string' &&
        asset.name.toLowerCase().endsWith('.apk') &&
        sanitizeHttpsUrl(asset.browser_download_url) !== null
    ) ??
    rawAssets.find((asset) => sanitizeHttpsUrl(asset?.browser_download_url) !== null);

  const releasePageUrl =
    sanitizeHttpsUrl(data.html_url) ?? `https://github.com/${repo}/releases/latest`;
  const apkDownloadUrl =
    sanitizeHttpsUrl(apkAsset?.browser_download_url) ?? releasePageUrl;

  const apkFileName =
    typeof apkAsset?.name === 'string' && apkAsset.name.trim()
      ? apkAsset.name.trim()
      : 'app-debug.apk';
  const apkSizeBytes =
    typeof apkAsset?.size === 'number' && Number.isFinite(apkAsset.size)
      ? apkAsset.size
      : null;

  const releaseName =
    typeof data.name === 'string' && data.name.trim()
      ? data.name.trim()
      : `Giọng Nói Việt v${latestVersion}`;

  const body =
    typeof data.body === 'string' && data.body.trim()
      ? data.body.trim()
      : 'Bản cập nhật mới đã sẵn sàng với các cải tiến hiệu năng và độ ổn định.';

  const publishedAt =
    typeof data.published_at === 'string' && data.published_at.trim()
      ? data.published_at.trim()
      : null;

  return {
    status: 'update-available',
    update: {
      latestVersion,
      tagName,
      releaseName,
      body,
      publishedAt,
      apkDownloadUrl,
      apkFileName,
      apkSizeBytes,
      releasePageUrl,
    },
  };
}

export async function checkForAppUpdate(options?: {
  signal?: AbortSignal;
  repo?: string;
  diagnose?: boolean;
}): Promise<UpdateCheckResult> {
  const repo = (options?.repo ?? GITHUB_REPO).trim();
  if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repo)) {
    return {
      status: 'error',
      message: 'Cấu hình tên repository GitHub chưa hợp lệ.',
    };
  }

  const cacheBust = Date.now();
  const apiUrl = `https://api.github.com/repos/${repo}/releases/latest?t=${cacheBust}`;

  try {
    const response = await fetch(apiUrl, {
      method: 'GET',
      headers: {
        Accept: 'application/vnd.github+json',
      },
      cache: 'no-store',
      signal: options?.signal,
    });

    if (response.status === 404) {
      if (options?.diagnose) {
        try {
          const repoRes = await fetch(
            `https://api.github.com/repos/${repo}?t=${Date.now()}`,
            {
              method: 'GET',
              headers: { Accept: 'application/vnd.github+json' },
              cache: 'no-store',
              signal: options?.signal,
            }
          );

          if (repoRes.status === 404) {
            return {
              status: 'no-release',
              reason: 'private-or-missing',
              message: `Không tìm thấy bản Release — hãy đảm bảo kho GitHub (${repo}) ở chế độ Công khai (Public).`,
            };
          }

          if (repoRes.ok) {
            const listRes = await fetch(
              `https://api.github.com/repos/${repo}/releases?per_page=10&t=${Date.now()}`,
              {
                method: 'GET',
                headers: { Accept: 'application/vnd.github+json' },
                cache: 'no-store',
                signal: options?.signal,
              }
            );

            if (listRes.ok) {
              const releases = (await listRes.json()) as unknown;
              if (Array.isArray(releases)) {
                const published = releases.filter(
                  (item): item is GitHubReleaseApiResponse =>
                    Boolean(item) &&
                    typeof item === 'object' &&
                    (item as GitHubReleaseApiResponse).draft !== true &&
                    typeof (item as GitHubReleaseApiResponse).tag_name === 'string'
                );

                if (published.length > 0) {
                  published.sort((a, b) =>
                    compareVersions(
                      String(b.tag_name ?? ''),
                      String(a.tag_name ?? '')
                    )
                  );
                  const fallbackResult = buildUpdateCheckResultFromRelease(published[0], repo);
                  if (fallbackResult) {
                    return fallbackResult;
                  }
                }
              }
            }

            return {
              status: 'no-release',
              reason: 'empty',
              message: `Chưa có bản Release nào trên GitHub (${repo}) — hãy kiểm tra bước tạo Release trên GitHub Actions.`,
            };
          }
        } catch {
          // Fall through to standard no-release diagnostic message
        }
      }

      return {
        status: 'no-release',
        reason: 'unknown',
        message: `Không tìm thấy bản Release trên ${repo} — hãy đảm bảo kho GitHub ở chế độ Công khai (Public) và đã có bản phát hành.`,
      };
    }

    if (response.status === 403 || response.status === 429) {
      return {
        status: 'error',
        message: 'GitHub API tạm thời giới hạn lượt kiểm tra. Vui lòng thử lại sau ít phút.',
      };
    }

    if (!response.ok) {
      return {
        status: 'error',
        message: `Không thể kiểm tra cập nhật (HTTP ${response.status}).`,
      };
    }

    const data = (await response.json()) as GitHubReleaseApiResponse;
    const parsed = buildUpdateCheckResultFromRelease(data, repo);
    if (!parsed) {
      return {
        status: 'no-release',
        reason: 'empty',
        message: `Không tìm thấy bản Release hợp lệ trên ${repo} — hãy đảm bảo bản phát hành không ở trạng thái Nháp (Draft).`,
      };
    }

    return parsed;
  } catch (err: unknown) {
    if ((err as { name?: string } | undefined)?.name === 'AbortError') {
      return { status: 'error', message: 'Đã hủy kiểm tra cập nhật.' };
    }
    return {
      status: 'error',
      message: 'Không có kết nối mạng hoặc không thể kết nối tới GitHub Releases.',
    };
  }
}
