export type AppTheme = 'dark' | 'light-neu';

export const THEME_STORAGE_KEY = 'giongnoiviet_theme_v1';

export function loadSavedTheme(): AppTheme {
  if (typeof window === 'undefined') return 'dark';
  try {
    const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
    return saved === 'light-neu' ? 'light-neu' : 'dark';
  } catch {
    return 'dark';
  }
}

export function saveThemePreference(theme: AppTheme): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // Ignore storage quota errors
  }
}

export function applyDocumentTheme(theme: AppTheme): void {
  if (typeof document === 'undefined') return;
  const html = document.documentElement;
  const body = document.body;

  if (theme === 'light-neu') {
    html.classList.remove('dark');
    html.setAttribute('data-theme', 'light-neu');
    body.className =
      'bg-[#E6ECF5] text-[#1E293B] antialiased selection:bg-[#2456D3]/20 selection:text-[#1E293B]';
  } else {
    html.classList.add('dark');
    html.removeAttribute('data-theme');
    body.className =
      'bg-[#050814] text-slate-100 antialiased selection:bg-sky-400/35 selection:text-white';
  }
}
