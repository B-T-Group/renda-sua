import { Close, LocalOfferOutlined, ScheduleOutlined, ShareOutlined } from '@mui/icons-material';
import { Box, Button, ButtonBase, Card, Chip, IconButton, Stack, Typography } from '@mui/material';
import React, { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import type { BusinessVerificationStatus } from '../../../hooks/useBusinessVerification';
import type { DashboardAggregates } from '../../../hooks/useDashboardAggregates';
import {
  useBusinessTodoChecklist,
  type BusinessTodoChecklistInput,
} from '../../../hooks/useBusinessTodoChecklist';
import {
  isTipEligible,
  loadTipState,
  pendingApprovalCount,
  resolveHomeCelebration,
  saveTipState,
  withTipConverted,
  type HomeCelebrationId,
} from '../../../utils/businessTodoChecklist';
import { BusinessAttentionBlock } from './BusinessHomeBlocks';
import { swiftRadius } from '../../../theme/themeUtils';

/**
 * Small, self-contained Home additions: a one-time celebration, the To-do
 * summary, a quiet "waiting for approval" status, the promo chip, and a
 * persistent Share store link. Kept apart from the Home blocks on purpose.
 */

const CELEBRATION_COPY: Record<HomeCelebrationId, { key: string; title: string; body: string; cta: string }> = {
  first_order_congrats: {
    key: 'firstOrder',
    title: 'Your first order!',
    body: 'You are officially selling. Keep the catalog fresh so the next orders come easier.',
    cta: 'View orders',
  },
  catalog_10_congrats: {
    key: 'catalog10',
    title: '10 products — great start!',
    body: 'Your catalog is taking shape. Share your store so more buyers can find you.',
    cta: 'Share store',
  },
  views_10_congrats: {
    key: 'views10',
    title: 'Nice — 10 store views!',
    body: 'Shoppers are discovering you. Add more products so they have more to choose from.',
    cta: 'Add a product',
  },
};

/** A moment, not a task: shown once, then gone. */
export const BusinessHomeCelebration: React.FC<{
  userId?: string;
  aggregates: DashboardAggregates | null | undefined;
  mainInterest: string;
  setupMode: boolean;
  onShare: () => void;
}> = ({ userId, aggregates, mainInterest, setupMode, onShare }) => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [state, setState] = useState(() => loadTipState(userId));
  useEffect(() => setState(loadTipState(userId)), [userId]);
  const convert = useCallback(
    (id: HomeCelebrationId) => {
      setState((prev) => {
        const next = withTipConverted(prev, `merchant-tip:${id}`);
        saveTipState(userId, next);
        return next;
      });
    },
    [userId]
  );

  const id = setupMode
    ? null
    : resolveHomeCelebration({
        aggregates,
        mainInterest,
        tipsRemindersEnabled: aggregates?.tipsRemindersEnabled !== false,
        isNudgeEligible: (key) => isTipEligible(state, key),
      });

  // Seen once is enough: it is done when it leaves the screen, or when tapped.
  useEffect(() => {
    if (!id) return undefined;
    return () => {
      const seen = id;
      const stored = loadTipState(userId);
      saveTipState(userId, withTipConverted(stored, `merchant-tip:${seen}`));
    };
  }, [id, userId]);

  if (!id) return null;
  const copy = CELEBRATION_COPY[id];
  const act = () => {
    convert(id);
    if (id === 'first_order_congrats') navigate('/orders');
    else if (id === 'catalog_10_congrats') onShare();
    else navigate(mainInterest === 'rent_items' ? '/business/onboarding/add-rental-item' : '/business/onboarding/first-sale-item');
  };
  return (
    <Card
      variant="outlined"
      data-testid="home-celebration"
      sx={{ p: 2, mb: 1.5, borderRadius: swiftRadius.card, borderColor: 'success.main' }}
    >
      <Stack direction="row" alignItems="flex-start">
        <Typography variant="subtitle1" fontWeight={700} sx={{ flex: 1 }}>
          {t(`business.home.celebration.${copy.key}.title`, copy.title)}
        </Typography>
        <IconButton
          size="small"
          aria-label={t('common.dismiss', 'Dismiss')}
          data-testid="home-celebration-dismiss"
          onClick={() => convert(id)}
        >
          <Close fontSize="small" />
        </IconButton>
      </Stack>
      <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
        {t(`business.home.celebration.${copy.key}.body`, copy.body)}
      </Typography>
      <Button variant="contained" size="small" onClick={act} sx={{ mt: 1.5, fontWeight: 700 }}>
        {t(`business.home.celebration.${copy.key}.cta`, copy.cta)}
      </Button>
    </Card>
  );
};

/** "N things need you": the same count and names as the To-do page. */
export const BusinessHomeTodoCard: React.FC<{ input: BusinessTodoChecklistInput; onClick: () => void }> = ({
  input,
  onClick,
}) => {
  const checklist = useBusinessTodoChecklist(input);
  if (checklist.summaryCount <= 0) return null;
  return (
    <BusinessAttentionBlock
      item={{ kind: 'actions', count: checklist.summaryCount, headlines: checklist.headlines }}
      track="sell"
      setupStepsLeft={0}
      total={1}
      onClick={onClick}
    />
  );
};

/** Listings waiting for approval are out of the merchant's hands: a status line. */
export const BusinessHomePendingStatus: React.FC<{
  aggregates: DashboardAggregates | null | undefined;
  mainInterest: string;
}> = ({ aggregates, mainInterest }) => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const pending = pendingApprovalCount(aggregates, mainInterest);
  if (pending.total <= 0) return null;
  const both = pending.sell > 0 && pending.rent > 0;
  const text = both
    ? t('business.home.pending.listings', '{{count}} listings waiting for approval', { count: pending.total })
    : pending.rent > 0
      ? t('business.home.pending.rentals', '{{count}} rentals waiting for approval', { count: pending.total })
      : t('business.home.pending.items', '{{count}} items waiting for approval', { count: pending.total });
  return (
    <ButtonBase
      data-testid="home-pending-status"
      aria-label={text}
      onClick={() => navigate(pending.sell === 0 ? '/business/rentals/catalog' : '/business/items')}
      sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.75, color: 'text.secondary', borderRadius: 1 }}
    >
      <ScheduleOutlined sx={{ fontSize: 16 }} />
      <Typography variant="body2" color="text.secondary">
        {text}
      </Typography>
    </ButtonBase>
  );
};

const hasActivePromo = (status: BusinessVerificationStatus | null | undefined) => {
  const promo = status?.launchPromo;
  return !!promo && promo.status !== 'released' && promo.ordersRemaining > 0;
};

/** "N free orders left" is status, so it is a chip rather than a banner. */
export const BusinessHomePromoChip: React.FC<{ status: BusinessVerificationStatus | null | undefined }> = ({
  status,
}) => {
  const { t } = useTranslation();
  if (!hasActivePromo(status)) return null;
  return (
    <Chip
      data-testid="home-promo-chip"
      size="small"
      icon={<LocalOfferOutlined />}
      label={t('business.home.promoChip', '{{count}} free orders left', {
        count: status?.launchPromo?.ordersRemaining ?? 0,
      })}
      sx={{
        bgcolor: 'rgba(15,118,110,0.10)',
        color: 'success.main',
        fontWeight: 700,
        '& .MuiChip-icon': { color: 'success.main' },
      }}
    />
  );
};

/** Quiet status line: pending approval and the promo chip, only when either applies. */
export const BusinessHomeStatusRow: React.FC<{
  aggregates: DashboardAggregates | null | undefined;
  mainInterest: string;
  status: BusinessVerificationStatus | null | undefined;
}> = ({ aggregates, mainInterest, status }) => {
  if (pendingApprovalCount(aggregates, mainInterest).total <= 0 && !hasActivePromo(status)) return null;
  return (
    <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 1.5, mb: 1.5 }}>
      <BusinessHomePromoChip status={status} />
      <BusinessHomePendingStatus aggregates={aggregates} mainInterest={mainInterest} />
    </Box>
  );
};

/** Persistent, in the same quiet style as Preview store. */
export const BusinessHomeShareStore: React.FC<{ onShare: () => void }> = ({ onShare }) => {
  const { t } = useTranslation();
  return (
    <Button
      data-testid="home-share-store"
      startIcon={<ShareOutlined />}
      onClick={onShare}
      sx={{ fontWeight: 700, mb: 1 }}
    >
      {t('business.home.shareStore', 'Share store')}
    </Button>
  );
};
