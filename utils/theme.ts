export type AppTheme =
  | 'dark'
  | 'light-neu'
  | 'cement-neumorphism'
  | 'navy-neumorphism-orange'
  | 'earth-grey-high-relief'
  | 'cosmic-orange-neumorphism';

export const THEME_STORAGE_KEY = 'giongnoiviet_theme_v1';

export function loadSavedTheme(): AppTheme {
  if (typeof window === 'undefined') return 'dark';
  try {
    const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === 'light-neu') return 'light-neu';
    if (saved === 'cement-neumorphism') return 'cement-neumorphism';
    if (saved === 'navy-neumorphism-orange') return 'navy-neumorphism-orange';
    if (saved === 'earth-grey-high-relief') return 'earth-grey-high-relief';
    if (saved === 'cosmic-orange-neumorphism') return 'cosmic-orange-neumorphism';
    if (saved === 'dark-neumorphism-orange') {
      window.localStorage.setItem(THEME_STORAGE_KEY, 'navy-neumorphism-orange');
      return 'navy-neumorphism-orange';
    }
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
  } else if (theme === 'cement-neumorphism') {
    html.classList.remove('dark');
    html.setAttribute('data-theme', 'cement-neumorphism');
    body.className =
      'bg-[#B0B7C0] text-[#7C2D12] antialiased selection:bg-[#EA580C]/25 selection:text-[#7C2D12]';
  } else if (theme === 'navy-neumorphism-orange') {
    html.classList.add('dark');
    html.setAttribute('data-theme', 'navy-neumorphism-orange');
    body.className =
      'bg-[#0F172A] text-[#F8FAFC] antialiased selection:bg-[#F97316]/30 selection:text-white';
  } else if (theme === 'earth-grey-high-relief') {
    html.classList.add('dark');
    html.setAttribute('data-theme', 'earth-grey-high-relief');
    body.className =
      'bg-[#58544E] text-[#FFFBEB] font-semibold antialiased selection:bg-[#F97316]/35 selection:text-white';
  } else if (theme === 'cosmic-orange-neumorphism') {
    html.classList.add('dark');
    html.setAttribute('data-theme', 'cosmic-orange-neumorphism');
    body.className =
      'bg-[#8F3814] [background-image:linear-gradient(145deg,#B85226,#8F3814)] min-h-screen text-[#FFFDF9] font-semibold antialiased selection:bg-[#18181B]/60 selection:text-[#FDBA74]';
  } else {
    html.classList.add('dark');
    html.removeAttribute('data-theme');
    body.className =
      'bg-[#050814] text-slate-100 antialiased selection:bg-sky-400/35 selection:text-white';
  }
}
