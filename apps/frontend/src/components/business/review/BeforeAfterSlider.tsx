import { Box, Typography } from '@mui/material';
import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';

export interface BeforeAfterSliderProps {
  beforeUrl: string;
  afterUrl: string;
  height?: number;
  /** Start position of the divider, 0 to 100. */
  initial?: number;
}

/** Drag (or use the arrow keys) to compare the original and the cleaned photo in place. */
const BeforeAfterSlider: React.FC<BeforeAfterSliderProps> = ({
  beforeUrl,
  afterUrl,
  height = 320,
  initial = 50,
}) => {
  const { t } = useTranslation();
  const [pos, setPos] = useState(initial);
  return (
    <Box
      sx={{
        position: 'relative',
        height,
        width: '100%',
        overflow: 'hidden',
        borderRadius: '22px 8px 22px 8px',
        border: 1,
        borderColor: 'divider',
        bgcolor: '#EEEAE3',
        userSelect: 'none',
      }}
    >
      <Box
        component="img"
        src={afterUrl}
        alt={t('business.reviewQueue.photo.after', 'After')}
        sx={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }}
      />
      <Box
        component="img"
        src={beforeUrl}
        alt={t('business.reviewQueue.photo.before', 'Before')}
        sx={{
          position: 'absolute',
          inset: 0,
          width: '100%',
          height: '100%',
          objectFit: 'cover',
          clipPath: `inset(0 ${100 - pos}% 0 0)`,
        }}
      />
      <Box
        sx={{
          position: 'absolute',
          top: 0,
          bottom: 0,
          left: `${pos}%`,
          width: 3,
          ml: '-1.5px',
          bgcolor: '#fff',
          pointerEvents: 'none',
        }}
      >
        <Box
          sx={{
            position: 'absolute',
            top: '50%',
            left: -15,
            mt: '-17px',
            width: 34,
            height: 34,
            borderRadius: '50%',
            bgcolor: '#fff',
            boxShadow: 3,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: 'primary.main',
            fontWeight: 700,
          }}
        >
          ↔
        </Box>
      </Box>
      <Box
        component="input"
        type="range"
        min={0}
        max={100}
        value={pos}
        aria-label={t('business.reviewQueue.photo.compareA11y', 'Compare before and after')}
        onChange={(e: React.ChangeEvent<HTMLInputElement>) => setPos(Number(e.target.value))}
        sx={{
          position: 'absolute',
          inset: 0,
          width: '100%',
          height: '100%',
          opacity: 0,
          cursor: 'ew-resize',
          m: 0,
        }}
      />
      <Typography
        variant="caption"
        sx={{ position: 'absolute', left: 10, bottom: 10, px: 1.25, py: 0.5, borderRadius: 99, bgcolor: 'rgba(15,23,42,.72)', color: '#fff', fontWeight: 600 }}
      >
        {t('business.reviewQueue.photo.before', 'Before')}
      </Typography>
      <Typography
        variant="caption"
        sx={{ position: 'absolute', right: 10, bottom: 10, px: 1.25, py: 0.5, borderRadius: 99, bgcolor: 'primary.main', color: '#fff', fontWeight: 600 }}
      >
        {t('business.reviewQueue.photo.after', 'After')}
      </Typography>
    </Box>
  );
};

export default BeforeAfterSlider;
