import { Box } from '@mui/material';
import React from 'react';
import { brandTokens } from '../../../theme/brandTokens';

const NAVY = brandTokens.secondary.main;
const BLUE = brandTokens.primary.main;
const BLUE_LIGHT = brandTokens.primary.light;
const GOLD = brandTokens.accent.main;
const TEAL = brandTokens.success.main;
const SKY = brandTokens.tint.primary;

/**
 * Decorative Rendasua vector motifs behind the signup card: soft colour
 * blobs, dashed delivery-route arcs, and small package / pin silhouettes
 * kept to the edges so they never compete with the form.
 */
export const SignupBackdrop: React.FC = () => (
  <Box
    aria-hidden
    data-testid="signup-backdrop"
    sx={{
      position: 'absolute',
      inset: 0,
      overflow: 'hidden',
      pointerEvents: 'none',
      zIndex: 0,
    }}
  >
    <Box
      component="svg"
      viewBox="0 0 390 844"
      preserveAspectRatio="xMidYMid slice"
      sx={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }}
    >
      {/* soft colour blobs */}
      <circle cx="-10" cy="110" r="130" fill={SKY} opacity="0.9" />
      <circle cx="380" cy="760" r="170" fill={brandTokens.accent.tint} opacity="0.7" />
      <circle cx="370" cy="90" r="70" fill={brandTokens.success.soft} opacity="0.6" />

      {/* dashed delivery route arcs */}
      <path
        d="M-20 250 C 90 170, 230 330, 420 190"
        fill="none"
        stroke={BLUE}
        strokeOpacity="0.22"
        strokeWidth="3"
        strokeDasharray="2 12"
        strokeLinecap="round"
      />
      <path
        d="M-30 640 C 110 560, 250 720, 420 600"
        fill="none"
        stroke={NAVY}
        strokeOpacity="0.18"
        strokeWidth="3"
        strokeDasharray="2 12"
        strokeLinecap="round"
      />

      {/* top-right: location pin */}
      <g transform="translate(326 128)" opacity="0.55">
        <path
          d="M18 0C8 0 0 8 0 18c0 13 18 30 18 30s18-17 18-30C36 8 28 0 18 0z"
          fill={BLUE}
        />
        <circle cx="18" cy="18" r="7" fill="#FFFFFF" />
      </g>

      {/* top-left: package */}
      <g transform="translate(26 196)" opacity="0.5">
        <rect x="0" y="8" width="44" height="36" rx="4" fill={GOLD} />
        <rect x="0" y="8" width="44" height="12" rx="3" fill={brandTokens.accent.dark} opacity="0.55" />
        <rect x="18" y="8" width="8" height="36" fill="#FFFFFF" opacity="0.7" />
      </g>

      {/* bottom-left: storefront */}
      <g transform="translate(22 690)" opacity="0.45">
        <rect x="4" y="20" width="52" height="34" rx="3" fill={BLUE_LIGHT} />
        <path d="M0 20 L8 4 H52 L60 20 Z" fill={NAVY} />
        <rect x="22" y="32" width="16" height="22" rx="2" fill="#FFFFFF" opacity="0.8" />
      </g>

      {/* bottom-right: paper plane / delivery */}
      <g transform="translate(318 676)" opacity="0.5">
        <path d="M0 22 L52 0 L38 46 L26 30 Z" fill={TEAL} />
        <path d="M26 30 L52 0 L30 34 Z" fill={brandTokens.success.dark} />
      </g>

      {/* sparkles */}
      <g fill={GOLD} opacity="0.8">
        <path d="M70 560 l3 8 8 3 -8 3 -3 8 -3 -8 -8 -3 8 -3z" />
        <path d="M330 300 l2.5 6.5 6.5 2.5 -6.5 2.5 -2.5 6.5 -2.5 -6.5 -6.5 -2.5 6.5 -2.5z" />
      </g>
      <g fill={BLUE} opacity="0.35">
        <circle cx="300" cy="560" r="4" />
        <circle cx="92" cy="330" r="3.5" />
        <circle cx="200" cy="790" r="4" />
      </g>
    </Box>
  </Box>
);

export default SignupBackdrop;
