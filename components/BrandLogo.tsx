import React, { useId } from 'react';
import type { AppTheme } from '../utils/theme';

interface BrandLogoProps {
  theme: AppTheme;
  size?: 'header' | 'menu';
}

interface SvgPalette {
  gradTop: string;
  gradMid: string;
  gradBottom: string;
  ringStroke: string;
  innerGlow: string;
  accentOpacity: string;
}

const SVG_PALETTES: Record<Exclude<AppTheme, 'dark'>, SvgPalette> = {
  'light-neu': {
    gradTop: '#3B6AE0',
    gradMid: '#2456D3',
    gradBottom: '#1D4ED8',
    ringStroke: 'rgba(36, 86, 211, 0.55)',
    innerGlow: 'rgba(36, 86, 211, 0.08)',
    accentOpacity: '0.68',
  },
  'cement-neumorphism': {
    gradTop: '#F97316',
    gradMid: '#EA580C',
    gradBottom: '#C2410C',
    ringStroke: 'rgba(234, 88, 12, 0.78)',
    innerGlow: 'rgba(234, 88, 12, 0.1)',
    accentOpacity: '0.72',
  },
  'navy-neumorphism-orange': {
    gradTop: '#FED7AA',
    gradMid: '#FB923C',
    gradBottom: '#EA580C',
    ringStroke: 'rgba(249, 115, 22, 0.85)',
    innerGlow: 'rgba(249, 115, 22, 0.12)',
    accentOpacity: '0.75',
  },
  'earth-grey-high-relief': {
    gradTop: '#FFFBEB',
    gradMid: '#FDBA74',
    gradBottom: '#F97316',
    ringStroke: 'rgba(249, 115, 22, 0.85)',
    innerGlow: 'rgba(253, 186, 116, 0.12)',
    accentOpacity: '0.78',
  },
  'cosmic-orange-neumorphism': {
    gradTop: '#FEF3C7',
    gradMid: '#FDBA74',
    gradBottom: '#EA580C',
    ringStroke: 'rgba(254, 215, 170, 0.72)',
    innerGlow: 'rgba(253, 186, 116, 0.14)',
    accentOpacity: '0.8',
  },
};

const HEADER_CONTAINER_CLASSES: Record<AppTheme, string> = {
  dark:
    'rounded-[20px] sm:rounded-[24px] border border-t-white/55 border-white/25 bg-white/10 p-1 sm:p-1.5 shadow-[0_14px_34px_rgba(14,165,233,0.42)] shrink-0',
  'light-neu':
    'rounded-[20px] sm:rounded-[24px] border border-white/85 bg-[#E6ECF5] p-1 sm:p-1.5 shadow-[6px_6px_12px_#c8d0e0,-6px_-6px_12px_#ffffff] shrink-0',
  'cement-neumorphism':
    'rounded-[20px] sm:rounded-[24px] border border-[#EA580C]/85 bg-[#B0B7C0] p-1 sm:p-1.5 shadow-[6px_6px_12px_#8d939a,-6px_-6px_12px_#dce4ee] shrink-0',
  'navy-neumorphism-orange':
    'rounded-[20px] sm:rounded-[24px] border border-[#F97316]/85 bg-[#162447] p-1 sm:p-1.5 shadow-[6px_6px_12px_#091022,-4px_-4px_10px_#1f3363,0_0_12px_rgba(249,115,22,0.2)] shrink-0',
  'earth-grey-high-relief':
    'rounded-[20px] sm:rounded-[24px] border border-[#F97316]/90 bg-[#635E57] p-1 sm:p-1.5 shadow-[8px_8px_16px_#383531,-5px_-5px_12px_#7e7870,0_0_12px_rgba(249,115,22,0.22)] shrink-0',
  'cosmic-orange-neumorphism':
    'rounded-[20px] sm:rounded-[24px] border border-[rgba(254,215,170,0.65)] bg-[#18181B] p-1 sm:p-1.5 shadow-[7px_7px_15px_#5a2008,-4px_-4px_11px_#cf6233] shrink-0',
};

const MENU_CONTAINER_CLASSES: Record<AppTheme, string> = {
  dark:
    'rounded-[14px] border border-white/30 bg-white/10 p-0.5 shadow-[0_6px_18px_rgba(14,165,233,0.3)] shrink-0',
  'light-neu':
    'rounded-[14px] border border-white/85 bg-[#E6ECF5] p-0.5 shadow-[3px_3px_6px_#c8d0e0,-3px_-3px_6px_#ffffff] shrink-0',
  'cement-neumorphism':
    'rounded-[14px] border border-[#EA580C]/80 bg-[#B0B7C0] p-0.5 shadow-[4px_4px_8px_#8d939a,-4px_-4px_8px_#dce4ee] shrink-0',
  'navy-neumorphism-orange':
    'rounded-[14px] border border-[#F97316]/80 bg-[#162447] p-0.5 shadow-[3px_3px_8px_#091022,-2px_-2px_6px_#1f3363,0_0_10px_rgba(249,115,22,0.18)] shrink-0',
  'earth-grey-high-relief':
    'rounded-[14px] border border-[#F97316]/85 bg-[#635E57] p-0.5 shadow-[5px_5px_10px_#383531,-4px_-4px_8px_#7e7870,0_0_8px_rgba(249,115,22,0.2)] shrink-0',
  'cosmic-orange-neumorphism':
    'rounded-[14px] border border-[rgba(254,215,170,0.6)] bg-[#18181B] p-0.5 shadow-[4px_4px_9px_#66250b,-3px_-3px_7px_#cf6233] shrink-0',
};

export const BrandLogo: React.FC<BrandLogoProps> = ({ theme, size = 'header' }) => {
  const reactId = useId();
  const safeId = reactId.replace(/[^a-zA-Z0-9_-]/g, '');
  const mainGradId = `gnv-logo-main-${safeId}`;
  const barGradId = `gnv-logo-bar-${safeId}`;
  const ringGradId = `gnv-logo-ring-${safeId}`;
  const containerClass =
    size === 'menu' ? MENU_CONTAINER_CLASSES[theme] : HEADER_CONTAINER_CLASSES[theme];
  const innerSizeClass =
    size === 'menu'
      ? 'h-10 w-10 rounded-[11px]'
      : 'h-14 w-14 sm:h-24 sm:w-24 rounded-[16px] sm:rounded-[18px]';

  if (theme === 'dark') {
    return (
      <div className={containerClass}>
        <img
          src="./app-icon.png"
          alt="Biểu tượng ứng dụng GIỌNG NÓI VIỆT"
          className={`${innerSizeClass} object-cover`}
        />
      </div>
    );
  }

  const palette = SVG_PALETTES[theme];

  return (
    <div className={containerClass}>
      <div className={`${innerSizeClass} flex items-center justify-center`}>
        <svg
          viewBox="0 0 100 100"
          className="h-full w-full"
          role="img"
          aria-label="Biểu tượng ứng dụng GIỌNG NÓI VIỆT"
        >
          <defs>
            <linearGradient id={mainGradId} x1="20%" y1="10%" x2="85%" y2="90%">
              <stop offset="0%" stopColor={palette.gradTop} />
              <stop offset="52%" stopColor={palette.gradMid} />
              <stop offset="100%" stopColor={palette.gradBottom} />
            </linearGradient>
            <linearGradient id={barGradId} x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor={palette.gradTop} />
              <stop offset="65%" stopColor={palette.gradMid} />
              <stop offset="100%" stopColor={palette.gradBottom} />
            </linearGradient>
            <linearGradient id={ringGradId} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor={palette.gradTop} />
              <stop offset="100%" stopColor={palette.gradBottom} />
            </linearGradient>
          </defs>

          {/* Subtle recessed emblem circle matching the original app icon silhouette */}
          <circle
            cx="50"
            cy="50"
            r="43"
            fill={palette.innerGlow}
            stroke={`url(#${ringGradId})`}
            strokeWidth="3.2"
          />

          {/* 3 Ascending Soundwave Bars on the left */}
          <rect x="23.5" y="42.5" width="7.2" height="17" rx="2.4" fill={`url(#${barGradId})`} />
          <rect x="33.5" y="33" width="7.2" height="23" rx="2.4" fill={`url(#${barGradId})`} />
          <rect x="43.5" y="23.5" width="7.2" height="30.5" rx="2.4" fill={`url(#${barGradId})`} />

          {/* Stylized Flowing 'S' Soundwave Ribbon on the right */}
          <path
            d="M72.5 34.5C70.8 27.8 63.8 25.8 58.6 29.8C53.4 33.8 53.2 41.2 58.8 45.4C64.2 49.5 73.2 51.6 74.2 59.8C75.2 68.5 67.2 76.5 56.5 74.8C48.8 73.6 43.2 68 39.2 64.5"
            fill="none"
            stroke={`url(#${mainGradId})`}
            strokeWidth="6.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          {/* Outer Dynamic Accent Arc echoing the upper-right swirl of 'S' */}
          <path
            d="M62.5 23.2C70.8 22.8 77.6 28.4 78.2 35.8"
            fill="none"
            stroke={palette.gradTop}
            strokeWidth="2.4"
            strokeLinecap="round"
            opacity={palette.accentOpacity}
          />
          <path
            d="M79.2 53.5C81 60 79.4 66.5 75.6 70.6"
            fill="none"
            stroke={palette.gradMid}
            strokeWidth="2.1"
            strokeLinecap="round"
            opacity={palette.accentOpacity}
          />

          {/* Primary Bottom Wave arching underneath the 3 bars into the 'S' */}
          <path
            d="M20.5 69C28.8 58.5 41.2 58.2 50.2 65.8C56.8 71.4 64.8 70.8 69.2 63.8"
            fill="none"
            stroke={`url(#${mainGradId})`}
            strokeWidth="5.4"
            strokeLinecap="round"
          />

          {/* Secondary Subtle Echo Wave below */}
          <path
            d="M23.5 74.8C30.8 67.6 40.6 67.8 48.2 73.4C52.6 76.6 58.2 77.4 63.5 75.6"
            fill="none"
            stroke={palette.gradTop}
            strokeWidth="2.5"
            strokeLinecap="round"
            opacity={palette.accentOpacity}
          />
        </svg>
      </div>
    </div>
  );
};
