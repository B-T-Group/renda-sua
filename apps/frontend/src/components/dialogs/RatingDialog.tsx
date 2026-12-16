import { Close } from '@mui/icons-material';
import {
  Alert,
  Box,
  Button,
  CircularProgress,
  Container,
  Dialog,
  IconButton,
  Paper,
  Stack,
  Toolbar,
  Typography,
} from '@mui/material';
import React from 'react';
import { useTranslation } from 'react-i18next';
import type { OrderRatingEligibility } from '../../hooks/useOrderRatingEligibility';
import {
  EMPTY_RATING_ENTRY,
  useRatingSubmission,
  type RatingMode,
} from '../../hooks/useRatingSubmission';
import RatingAgentHeader from '../common/RatingAgentHeader';
import RatingStarsComment from '../common/RatingStarsComment';

export type RatingDialogMode = RatingMode;

export interface RatingDialogProps {
  open: boolean;
  onClose: () => void;
  orderId: string;
  orderNumber: string;
  mode: RatingDialogMode;
  eligibility: OrderRatingEligibility | null;
  onRatingSubmitted?: () => void;
}

/**
 * Fullscreen rating flow. Rating the delivery agent leads with the agent's
 * photo and name so the client knows who they are rating.
 */
const RatingDialog: React.FC<RatingDialogProps> = ({
  open,
  onClose,
  orderId,
  orderNumber,
  mode,
  eligibility,
  onRatingSubmitted,
}) => {
  const { t } = useTranslation();
  const rating = useRatingSubmission({
    orderId,
    mode,
    eligibility,
    onClose,
    onRatingSubmitted,
  });

  const titleByMode: Record<RatingDialogMode, string> = {
    agent: t('rating.dialog.rateAgent', 'Rate the Delivery Agent'),
    item: t('rating.dialog.rateItems', 'Rate Your Items'),
    client: t('rating.dialog.rateClient', 'Rate the Client'),
  };

  const renderItems = () => {
    if (rating.unratedItems.length === 0) {
      return (
        <Alert severity="info">
          {t(
            'rating.dialog.allItemsRated',
            'You have already rated all items in this order.'
          )}
        </Alert>
      );
    }
    return rating.unratedItems.map((item) => (
      <Box key={item.id}>
        <Typography variant="subtitle1" fontWeight={600} gutterBottom>
          {item.name}
        </Typography>
        <RatingStarsComment
          entry={rating.itemEntries[item.id] ?? EMPTY_RATING_ENTRY}
          onChange={(patch) => rating.setItemEntry(item.id, patch)}
          commentPlaceholder={t(
            'rating.dialog.itemCommentPlaceholder',
            'Share your thoughts about the item quality...'
          )}
          disabled={rating.loading}
        />
      </Box>
    ));
  };

  const renderSingle = () => (
    <RatingStarsComment
      entry={rating.singleEntry}
      onChange={(patch) => rating.setSingleEntry((prev) => ({ ...prev, ...patch }))}
      disabled={rating.loading}
      commentPlaceholder={
        mode === 'agent'
          ? t(
              'rating.dialog.agentCommentPlaceholder',
              'Share your experience with the delivery agent...'
            )
          : t(
              'rating.dialog.clientCommentPlaceholder',
              'Share your experience with the client...'
            )
      }
    />
  );

  return (
    <Dialog fullScreen open={open} onClose={rating.close}>
      <Toolbar sx={{ borderBottom: 1, borderColor: 'divider', gap: 1 }}>
        <IconButton
          edge="start"
          onClick={rating.close}
          disabled={rating.loading}
          aria-label={t('common.close', 'Close')}
        >
          <Close />
        </IconButton>
        <Typography variant="h6" fontWeight={600} noWrap>
          {titleByMode[mode]} — #{orderNumber}
        </Typography>
      </Toolbar>

      <Container maxWidth="sm" sx={{ flex: 1, overflowY: 'auto', py: 4 }}>
        <Stack spacing={3}>
          {mode === 'agent' && <RatingAgentHeader agent={eligibility?.agent} />}
          {rating.error && <Alert severity="error">{rating.error}</Alert>}
          {rating.success && (
            <Alert severity="success">
              {t('rating.dialog.success', 'Rating submitted successfully!')}
            </Alert>
          )}
          {mode === 'item' ? renderItems() : renderSingle()}
        </Stack>
      </Container>

      <Paper
        square
        elevation={3}
        sx={{ p: 2, borderTop: 1, borderColor: 'divider' }}
      >
        <Container maxWidth="sm" disableGutters>
          <Button
            fullWidth
            size="large"
            variant="contained"
            onClick={rating.submit}
            disabled={rating.loading || rating.success || !rating.canSubmit}
            startIcon={rating.loading ? <CircularProgress size={20} /> : null}
          >
            {rating.loading
              ? t('rating.dialog.submitting', 'Submitting...')
              : t('rating.dialog.submit', 'Submit Rating')}
          </Button>
        </Container>
      </Paper>
    </Dialog>
  );
};

export default RatingDialog;
