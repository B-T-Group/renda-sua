import { Box, Typography, keyframes, useTheme } from '@mui/material';
import { useTranslation } from 'react-i18next';
import type { RoleIntroSlide } from './roleIntroSlides';

const float = keyframes`
  0%, 100% { transform: translateY(0); }
  50% { transform: translateY(-6px); }
`;

const rise = keyframes`
  from { opacity: 0; transform: translateY(14px) scale(0.96); }
  to { opacity: 1; transform: none; }
`;

/** Where chips sit around the hero circle, in hero-circle units from its centre. */
const CHIP_SPOTS = [
  { x: -0.98, y: -0.78 },
  { x: 0.62, y: 0.74 },
  { x: 0.7, y: -0.98 },
];

/** Bold, code-built illustration for one role intro slide. Decorative except the chip words. */
export function RoleIntroArt({ slide }: { slide: RoleIntroSlide }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const accent = theme.palette.accent;
  const Hero = slide.Icon;
  return (
    <Box
      sx={{
        position: 'relative',
        width: '100%',
        height: '100%',
        overflow: 'hidden',
        bgcolor: 'primary.main',
        '@media (prefers-reduced-motion: reduce)': {
          '& *': { animation: 'none !important' },
        },
      }}
    >
      <Box
        component="svg"
        viewBox="0 0 400 400"
        preserveAspectRatio="xMidYMid slice"
        aria-hidden
        sx={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }}
      >
        <circle cx="360" cy="48" r="150" fill="#FFFFFF" opacity="0.07" />
        <circle cx="30" cy="120" r="70" fill="#FFFFFF" opacity="0.06" />
        <circle cx="200" cy="210" r="140" fill="#FFFFFF" opacity="0.08" />
        <path
          d="M 10 392 C 70 260, 120 350, 130 230"
          stroke={accent.main}
          strokeWidth="3"
          strokeDasharray="2 9"
          strokeLinecap="round"
          fill="none"
        />
      </Box>

      <Box
        key={slide.id}
        sx={{
          position: 'absolute',
          left: '50%',
          top: '52%',
          width: { xs: 160, md: 200 },
          height: { xs: 160, md: 200 },
          ml: { xs: '-80px', md: '-100px' },
          mt: { xs: '-80px', md: '-100px' },
          animation: `${rise} 420ms cubic-bezier(0.2,0,0,1) both`,
          '@media (max-height: 699px)': { width: 112, height: 112, ml: '-56px', mt: '-56px' },
        }}
      >
        <Box
          aria-hidden
          sx={{
            position: 'absolute',
            right: 'calc(100% + 12px)',
            top: '50%',
            transform: 'translateY(-50%)',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'flex-end',
            gap: '8px',
          }}
        >
          {[{ w: 64, o: 1 }, { w: 45, o: 0.6 }, { w: 29, o: 0.35 }].map((l) => (
            <Box key={l.w} sx={{ width: l.w, height: 5, borderRadius: 5, bgcolor: '#FFFFFF', opacity: l.o }} />
          ))}
        </Box>
        <Box
          sx={{
            width: '100%',
            height: '100%',
            borderRadius: '50%',
            bgcolor: '#FFFFFF',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            boxShadow: '0 18px 40px rgba(0,0,0,0.25)',
            animation: `${float} 3.2s ease-in-out infinite`,
          }}
        >
          <Hero sx={{ fontSize: { xs: 84, md: 104 }, color: 'primary.main', '@media (max-height: 699px)': { fontSize: 60 } }} />
        </Box>
        {slide.chips.map((c, i) => {
          const spot = CHIP_SPOTS[i % CHIP_SPOTS.length];
          const ChipIcon = c.Icon;
          return (
            <Box
              key={`${slide.id}-${c.key}`}
              sx={{
                position: 'absolute',
                left: {
                  xs: `calc(50% + ${spot.x * (spot.x > 0 ? 62 : 85)}% - 50px)`,
                  md: `calc(50% + ${spot.x * 95}% - 50px)`,
                },
                top: `calc(50% + ${spot.y * 72}% - 18px)`,
                whiteSpace: 'nowrap',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 0.75,
                px: 1.5,
                py: 1,
                borderRadius: '14px 6px 14px 6px',
                bgcolor: c.accent ? accent.main : '#FFFFFF',
                color: c.accent ? accent.contrastText : 'primary.dark',
                boxShadow: '0 6px 16px rgba(0,0,0,0.18)',
                animation: `${rise} 420ms ${120 + i * 90}ms cubic-bezier(0.2,0,0,1) both, ${float} 3.2s ${
                  400 + i * 250
                }ms ease-in-out infinite`,
              }}
            >
              <ChipIcon sx={{ fontSize: 18 }} />
              <Typography component="span" sx={{ fontSize: 13, fontWeight: 600, lineHeight: 1.2 }}>
                {t(c.key, c.label)}
              </Typography>
            </Box>
          );
        })}
      </Box>
    </Box>
  );
}

export default RoleIntroArt;
