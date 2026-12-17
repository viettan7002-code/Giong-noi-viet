export type AppTheme =
  | 'dark'
  | 'light-neu'
  | 'dark-neumorphism-orange'
  | 'cement-neumorphism';

export const THEME_STORAGE_KEY = 'giongnoiviet_theme_v1';

export function loadSavedTheme(): AppTheme {
  if (typeof window === 'undefined') return 'dark';
  try {
    const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === 'light-neu') return 'light-neu';
    if (saved === 'dark-neumorphism-orange') return 'dark-neumorphism-orange';
    if (saved === 'cement-neumorphism') return 'cement-neumorphism';
    return 'dark';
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
  } else if (theme === 'dark-neumorphism-orange') {
    html.classList.add('dark');
    html.setAttribute('data-theme', 'dark-neumorphism-orange');
    body.className =
      'bg-[#121418] text-[#F8FAFC] antialiased selection:bg-[#F97316]/30 selection:text-white';
  } else if (theme === 'cement-neumorphism') {
    html.classList.remove('dark');
    html.setAttribute('data-theme', 'cement-neumorphism');
    body.className =
      'bg-[#8E949C] text-[#111827] antialiased selection:bg-[#DC2626]/25 selection:text-[#111827]';
  } else {
    html.classList.add('dark');
    html.removeAttribute('data-theme');
    body.className =
      'bg-[#050814] text-slate-100 antialiased selection:bg-sky-400/35 selection:text-white';
  }
}
