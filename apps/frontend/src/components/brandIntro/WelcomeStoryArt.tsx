import React from 'react';

export function WelcomeArt0({ size = 64 }: { size?: number }) {
  const accent = '#0A4FB5';
  const secondary = '#0A4FB5';
  const success = '#2E7D32';
  return (
<svg width={size} height={size} aria-hidden="true" style={{ display: 'block' }} viewBox="0 0 140 140">
        <circle cx="70" cy="70" r="64" fill={accent} opacity={0.08} />
        <rect x="28" y="48" width="36" height="44" rx="6" fill={`${accent}22`} stroke={accent} strokeWidth={2} />
        <path d="M28 56h36" stroke={accent} strokeWidth={2} />
        <rect x="36" y="64" width="10" height="10" rx="2" fill={accent} opacity={0.35} />
        <rect x="50" y="64" width="10" height="10" rx="2" fill={accent} opacity={0.35} />
        <rect x="76" y="42" width="40" height="50" rx="6" fill={`${secondary}18`} stroke={secondary} strokeWidth={2} />
        <circle cx="96" cy="62" r="8" fill={secondary} opacity={0.35} />
        <path
          d="M30 110c12-14 28-14 40 0 12-14 28-14 40 0"
          stroke={success}
          strokeWidth={2.5}
          fill="none"
          strokeLinecap="round"
        />
        <path
          d="M98 96l14 6-4 12"
          stroke={success}
          strokeWidth={2.5}
          fill="none"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx="108" cy="118" r="5" fill={success} opacity={0.4} />
      </svg>
);
}

export function WelcomeArt1({ size = 64 }: { size?: number }) {
  const accent = '#0A4FB5';
  const success = '#2E7D32';
  const info = '#0288D1';
  return (
<svg width={size} height={size} aria-hidden="true" style={{ display: 'block' }} viewBox="0 0 140 140">
        <circle cx="70" cy="70" r="64" fill={accent} opacity={0.08} />
        <rect
          x="48"
          y="28"
          width="44"
          height="72"
          rx="8"
          fill={`${accent}14`}
          stroke={accent}
          strokeWidth={2.5}
        />
        <rect x="56" y="40" width="28" height="40" rx="3" fill={accent} opacity={0.2} />
        <circle cx="70" cy="90" r="3" fill={accent} />
        <circle cx="34" cy="56" r="14" fill={`${success}22`} stroke={success} strokeWidth={2} />
        <path d="M28 56h12M34 50v12" stroke={success} strokeWidth={2} strokeLinecap="round" />
        <circle cx="106" cy="56" r="14" fill={`${info}22`} stroke={info} strokeWidth={2} />
        <path
          d="M98 56h16M106 48v16"
          stroke={info}
          strokeWidth={2}
          strokeLinecap="round"
          opacity={0}
        />
        <rect x="98" y="50" width="16" height="12" rx="2" fill={info} opacity={0.45} />
        <path
          d="M40 112h60"
          stroke={accent}
          strokeWidth={2}
          strokeLinecap="round"
          opacity={0.4}
        />
        <path
          d="M52 118c8-8 18-8 26 0s18 8 26 0"
          stroke={success}
          strokeWidth={2}
          fill="none"
          strokeLinecap="round"
        />
      </svg>
);
}

export function WelcomeArt2({ size = 64 }: { size?: number }) {
  const accent = '#0A4FB5';
  const warm = '#D99A00';
  return (
<svg width={size} height={size} aria-hidden="true" style={{ display: 'block' }} viewBox="0 0 140 140">
        <circle cx="70" cy="70" r="64" fill={accent} opacity={0.08} />
        <circle cx="70" cy="42" r="16" fill={`${accent}33`} stroke={accent} strokeWidth={2} />
        <path
          d="M42 118c4-28 16-40 28-40s24 12 28 40"
          stroke={accent}
          strokeWidth={2.5}
          fill={`${accent}14`}
          strokeLinejoin="round"
        />
        <rect
          x="78"
          y="58"
          width="28"
          height="44"
          rx="5"
          fill={`${warm}22`}
          stroke={warm}
          strokeWidth={2}
        />
        <rect x="84" y="66" width="16" height="22" rx="2" fill={warm} opacity={0.35} />
        <circle cx="92" cy="94" r="2" fill={warm} />
      </svg>
);
}
