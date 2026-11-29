import { Box, Rating as MuiRating, TextField, Typography } from '@mui/material';
import React from 'react';
import { useTranslation } from 'react-i18next';
import type { RatingEntry } from '../../hooks/useRatingSubmission';

export interface RatingStarsCommentProps {
  entry: RatingEntry;
  onChange: (patch: Partial<RatingEntry>) => void;
  commentPlaceholder: string;
  starSize?: 'medium' | 'large';
  disabled?: boolean;
}

const RatingStarsComment: React.FC<RatingStarsCommentProps> = ({
  entry,
  onChange,
  commentPlaceholder,
  starSize = 'large',
  disabled,
}) => {
  const { t } = useTranslation();
  return (
    <>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, mb: 2 }}>
        <MuiRating
          value={entry.rating}
          onChange={(_, value) => onChange({ rating: value || 0 })}
          size={starSize}
          disabled={disabled}
        />
        <Typography variant="body2" color="text.secondary">
          {entry.rating > 0 && `${entry.rating}/5`}
        </Typography>
      </Box>
      <TextField
        fullWidth
        multiline
        rows={3}
        label={t('rating.dialog.comment', 'Comment (optional)')}
        value={entry.comment}
        onChange={(e) => onChange({ comment: e.target.value })}
        placeholder={commentPlaceholder}
        disabled={disabled}
      />
    </>
  );
};

export default RatingStarsComment;
