import {
  AddAPhotoOutlined,
  AssignmentOutlined,
  AutoAwesome,
  ChevronRight,
  ErrorOutline,
  Inventory2Outlined,
  NotificationsActive,
  Rule,
  SyncAlt,
  VerifiedUserOutlined,
} from '@mui/icons-material';
import { Box, Button, Card, CardActionArea, Skeleton, Stack, Typography } from '@mui/material';
import type { TFunction } from 'i18next';
import React, { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import type { BusinessOrder } from '../../../hooks/useBusinessOrders';
import { earnMoney } from '../../../utils/agentHomeMode';
import type { BusinessAttentionItem, BusinessHomeTrack } from '../../../utils/businessHomeMode';
import { orderToPhaseInput, resolveOrderPhase, type OrderPhaseSource } from '../../../utils/orderPhase';

/** BusinessOrder rows carry the phase fields; the list type just doesn't declare all of them. */
function phaseOf(order: BusinessOrder) {
  return resolveOrderPhase(orderToPhaseInput(order as unknown as OrderPhaseSource), 'business');
}

const PRIMARY_TINT = 'rgba(10,79,181,0.08)';
const WARNING_TINT = 'rgba(237,108,2,0.12)';

/** Orders the business has to act on now (accept, prepare, hand over). */
export function ordersNeedingAction(orders: BusinessOrder[]): BusinessOrder[] {
  return orders.filter((order) => phaseOf(order).hubGroup === 'action_needed');
}

function BlockIcon({ icon, tone = 'primary' }: { icon: React.ReactNode; tone?: 'primary' | 'warning' | 'muted' }) {
  return (
    <Box
      aria-hidden
      sx={{
        width: 48,
        height: 48,
        borderRadius: 2,
        flexShrink: 0,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        bgcolor: tone === 'warning' ? WARNING_TINT : tone === 'muted' ? 'action.hover' : PRIMARY_TINT,
        color: tone === 'warning' ? 'warning.dark' : tone === 'muted' ? 'text.secondary' : 'primary.main',
      }}
    >
      {icon}
    </Box>
  );
}

const cardSx = { borderRadius: 3, mb: 1.5 } as const;

/** Block 1 (sell): orders that need the business, newest first. */
export function BusinessOrdersBlock({
  orders,
  loading,
  onHandleOrders,
  onOpenOrder,
}: {
  orders: BusinessOrder[];
  loading: boolean;
  onHandleOrders: () => void;
  onOpenOrder: (order: BusinessOrder) => void;
}) {
  const { t, i18n } = useTranslation();
  const needing = useMemo(() => ordersNeedingAction(orders), [orders]);
  const newest = needing[0] ?? orders[0] ?? null;

  if (!loading && orders.length === 0) {
    return (
      <Card variant="outlined" data-testid="home-orders-empty" sx={{ ...cardSx, borderStyle: 'dashed', bgcolor: 'action.hover' }}>
        <Stack direction="row" spacing={1.5} alignItems="center" sx={{ p: 2 }}>
          <BlockIcon icon={<AssignmentOutlined />} tone="muted" />
          <Box>
            <Typography variant="subtitle1" fontWeight={700}>
              {t('business.home.orders.emptyTitle')}
            </Typography>
            <Typography variant="body2" color="text.secondary">
              {t('business.home.orders.emptyBody')}
            </Typography>
          </Box>
        </Stack>
      </Card>
    );
  }

  const phase = newest ? phaseOf(newest) : null;
  return (
    <Card variant="outlined" data-testid="home-orders-block" sx={{ ...cardSx, borderWidth: 2, borderColor: 'primary.main' }}>
      <Box sx={{ p: 2 }}>
        <Stack direction="row" spacing={1.5} alignItems="center">
          <BlockIcon icon={<AssignmentOutlined />} />
          <Box sx={{ flex: 1, minWidth: 0 }}>
            <Typography variant="h6" fontWeight={700}>
              {t('business.home.orders.title')}
            </Typography>
            {loading ? (
              <Skeleton width={140} />
            ) : (
              <Typography variant="body2" color="text.secondary">
                {needing.length > 0 ? (
                  <>
                    <Box component="span" sx={{ color: 'warning.dark', fontWeight: 700 }}>
                      {needing.length}
                    </Box>{' '}
                    {t('business.home.orders.needYou', { count: needing.length })}
                  </>
                ) : (
                  t('business.home.orders.activeNone', { count: orders.length })
                )}
              </Typography>
            )}
          </Box>
          {!loading ? (
            <Typography sx={{ fontSize: 36, fontWeight: 800, lineHeight: 1, color: 'primary.main' }}>
              {needing.length}
            </Typography>
          ) : null}
        </Stack>
        {loading ? (
          <Skeleton variant="rounded" height={56} sx={{ mt: 1.5 }} />
        ) : newest && phase ? (
          <CardActionArea
            data-testid="home-orders-newest"
            onClick={() => onOpenOrder(newest)}
            sx={{ mt: 1.5, p: 1.5, borderRadius: 2, bgcolor: 'background.default', display: 'flex', gap: 1 }}
          >
            <Box sx={{ flex: 1, minWidth: 0 }}>
              <Typography variant="caption" color="text.secondary" noWrap component="div">
                {t('business.home.orders.newest', { number: newest.order_number })}
              </Typography>
              <Typography variant="subtitle2" fontWeight={700} noWrap>
                {[t(phase.labelKey), earnMoney(newest.total_amount ?? 0, newest.currency || 'XAF', i18n.language)].join(' · ')}
              </Typography>
            </Box>
            <ChevronRight color="action" />
          </CardActionArea>
        ) : null}
        <Button
          fullWidth
          variant="contained"
          size="large"
          data-testid="home-orders-handle"
          onClick={onHandleOrders}
          sx={{ mt: 1.5, py: 1.25, fontWeight: 700, borderRadius: 2 }}
        >
          {needing.length > 0
            ? t('business.home.orders.handleCount', { count: needing.length })
            : t('business.home.orders.seeAll')}
        </Button>
      </Box>
    </Card>
  );
}

/** Block 2: start a new item or rental from a photo. */
export function BusinessAddBlock({ track, onClick }: { track: BusinessHomeTrack; onClick: () => void }) {
  const { t } = useTranslation();
  const rent = track === 'rent';
  return (
    <Card sx={{ ...cardSx, bgcolor: 'primary.main', color: '#fff' }} elevation={0}>
      <CardActionArea
        data-testid={rent ? 'home-add-rental' : 'home-add-item'}
        onClick={onClick}
        sx={{ p: 2.5, display: 'flex', alignItems: 'center', gap: 1.5 }}
      >
        <HeroIcon />
        <Box sx={{ flex: 1 }}>
          <Typography color="inherit" variant="h6" fontWeight={700}>
            {rent ? t('business.home.add.rentalTitle') : t('business.home.add.itemTitle')}
          </Typography>
          <Typography color="inherit" variant="body2" sx={{ opacity: 0.88 }}>
            {rent ? t('business.home.add.rentalBody') : t('business.home.add.itemBody')}
          </Typography>
        </Box>
        <ChevronRight />
      </CardActionArea>
    </Card>
  );
}

function HeroIcon() {
  return (
    <Box
      aria-hidden
      sx={{
        width: 56,
        height: 56,
        borderRadius: 2,
        flexShrink: 0,
        bgcolor: 'rgba(255,255,255,0.18)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <AddAPhotoOutlined />
    </Box>
  );
}

/** Blocks 1+2 for an empty catalog: three steps and one button. */
export function BusinessFirstListingHero({ track, onClick }: { track: BusinessHomeTrack; onClick: () => void }) {
  const { t } = useTranslation();
  const rent = track === 'rent';
  const prefix = rent ? 'business.home.empty.rent' : 'business.home.empty.sell';
  const steps = [t(`${prefix}Step1`), t(`${prefix}Step2`), t(`${prefix}Step3`)];
  return (
    <Card
      elevation={0}
      data-testid={rent ? 'home-first-rental' : 'home-first-item'}
      sx={{ ...cardSx, bgcolor: 'primary.main', color: '#fff', p: 3 }}
    >
      <Stack direction="row" spacing={1.5} alignItems="center" sx={{ mb: 2 }}>
        <HeroIcon />
        <Box>
          <Typography color="inherit" variant="h6" fontWeight={700}>
            {t(`${prefix}Title`)}
          </Typography>
          <Typography color="inherit" variant="body2" sx={{ opacity: 0.88 }}>
            {t('business.home.empty.subtitle')}
          </Typography>
        </Box>
      </Stack>
      <Stack spacing={1.25} sx={{ mb: 2.5 }}>
        {steps.map((label, i) => (
          <Stack key={label} direction="row" spacing={1.5} alignItems="center">
            <Box
              sx={{
                width: 30,
                height: 30,
                borderRadius: '50%',
                bgcolor: 'rgba(255,255,255,0.22)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontWeight: 700,
                flexShrink: 0,
              }}
            >
              {i + 1}
            </Box>
            <Typography color="inherit" variant="body1">{label}</Typography>
          </Stack>
        ))}
      </Stack>
      <Button
        fullWidth
        variant="contained"
        size="large"
        data-testid={rent ? 'home-first-rental-cta' : 'home-first-item-cta'}
        onClick={onClick}
        sx={{ bgcolor: '#fff', color: 'primary.main', fontWeight: 700, py: 1.25, '&:hover': { bgcolor: 'rgba(255,255,255,0.92)' } }}
      >
        {t(`${prefix}Cta`)}
      </Button>
    </Card>
  );
}

function Cell({
  label,
  value,
  loading,
  color,
  last,
  flex = 1,
}: {
  label: string;
  value: string;
  loading: boolean;
  color?: string;
  last?: boolean;
  flex?: number;
}) {
  return (
    <Box sx={{ flex, textAlign: 'center', px: 0.5, borderRight: last ? 0 : 1, borderColor: 'divider', minWidth: 0 }}>
      <Typography variant="caption" color="text.secondary" component="div">
        {label}
      </Typography>
      {loading ? (
        <Skeleton width={60} sx={{ mx: 'auto' }} />
      ) : (
        <Typography variant="h6" fontWeight={700} sx={{ color, whiteSpace: 'nowrap', fontSize: { xs: 16, sm: 20 } }}>
          {value}
        </Typography>
      )}
    </Box>
  );
}

/** Block 3 (sell): today's sales and orders (rentals excluded), and views over 7 days. */
export function BusinessTodayBlock({
  salesToday,
  ordersToday,
  views7d,
  currency,
  loading,
  onClick,
}: {
  salesToday: number | null | undefined;
  ordersToday: number | null | undefined;
  views7d: number | null | undefined;
  currency: string;
  loading: boolean;
  onClick: () => void;
}) {
  const { t, i18n } = useTranslation();
  return (
    <Card variant="outlined" sx={cardSx}>
      <CardActionArea data-testid="home-today-block" onClick={onClick} sx={{ p: 2 }}>
        <Typography variant="subtitle2" color="text.secondary" fontWeight={600} sx={{ mb: 1 }}>
          {t('business.home.today.title')}
        </Typography>
        <Stack direction="row">
          <Cell
            label={t('business.home.today.sales')}
            value={earnMoney(salesToday ?? 0, currency, i18n.language)}
            loading={loading}
            color="success.dark"
            flex={1.5}
          />
          <Cell label={t('business.home.today.orders')} value={String(ordersToday ?? 0)} loading={loading} />
          <Cell label={t('business.home.today.views7d')} value={String(views7d ?? 0)} loading={loading} last />
        </Stack>
      </CardActionArea>
    </Card>
  );
}

/** Block 3 (rent): hand-overs and returns due today; return confirmations below. */
export function BusinessHandoversBlock({
  handovers,
  returns,
  loading,
  onClick,
  children,
}: {
  handovers: number | null | undefined;
  returns: number | null | undefined;
  loading: boolean;
  onClick: () => void;
  children?: React.ReactNode;
}) {
  const { t } = useTranslation();
  return (
    <Card variant="outlined" sx={cardSx} data-testid="home-handovers-block">
      <CardActionArea onClick={onClick} sx={{ p: 2, display: 'flex', alignItems: 'center', gap: 1.5 }}>
        <BlockIcon icon={<SyncAlt />} />
        <Box sx={{ flex: 1 }}>
          <Typography variant="subtitle1" fontWeight={700}>
            {t('business.home.handovers.title')}
          </Typography>
          {loading ? (
            <Skeleton width={160} />
          ) : (
            <Typography variant="body2" color="text.secondary">
              {t('business.home.handovers.handovers', { count: handovers ?? 0 })} ·{' '}
              {t('business.home.handovers.returns', { count: returns ?? 0 })}
            </Typography>
          )}
        </Box>
        <ChevronRight color="action" />
      </CardActionArea>
      {children ? <Box sx={{ px: 2, pb: 1 }}>{children}</Box> : null}
    </Card>
  );
}

const ATTENTION_ICON: Record<BusinessAttentionItem['kind'], React.ReactNode> = {
  setup: <Rule />,
  verification: <VerifiedUserOutlined />,
  catalog: <ErrorOutline />,
  ai_ready: <AutoAwesome />,
  actions: <NotificationsActive />,
  health: <Inventory2Outlined />,
};

/** Block 4: the single most important thing to fix, or nothing. */
export function BusinessAttentionBlock({
  item,
  track,
  setupStepsLeft,
  total,
  onClick,
}: {
  item: BusinessAttentionItem;
  track: BusinessHomeTrack;
  setupStepsLeft: number;
  total: number;
  onClick: () => void;
}) {
  const { t } = useTranslation();
  const { title, body, cta } = attentionCopy(item, track, setupStepsLeft, total, t);
  const tone = item.kind === 'setup' || item.kind === 'ai_ready' ? 'primary' : 'warning';
  return (
    <Card variant="outlined" sx={cardSx}>
      <CardActionArea
        data-testid={`home-attention-${item.kind}`}
        onClick={onClick}
        sx={{ p: 2, display: 'flex', alignItems: 'center', gap: 1.5 }}
      >
        <BlockIcon icon={ATTENTION_ICON[item.kind]} tone={tone} />
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <Typography variant="subtitle1" fontWeight={700}>
            {title}
          </Typography>
          <Typography variant="body2" color="text.secondary">
            {body}
          </Typography>
        </Box>
        <Typography variant="button" color="primary" fontWeight={700}>
          {cta}
        </Typography>
      </CardActionArea>
    </Card>
  );
}

export function attentionCopy(
  item: BusinessAttentionItem,
  track: BusinessHomeTrack,
  stepsLeft: number,
  total: number,
  t: TFunction
): { title: string; body: string; cta: string } {
  const more = total > 1 ? ' ' + t('business.home.attention.more', { count: total - 1 }) : '';
  const see = t('business.home.attention.see');
  switch (item.kind) {
    case 'setup':
      return {
        title: t('business.home.attention.setupTitle'),
        body: t('business.home.attention.setupBody', { count: Math.max(1, stepsLeft) }),
        cta: t('business.home.attention.continue'),
      };
    case 'verification':
      return {
        title: t('business.home.attention.verificationTitle'),
        body: t('business.home.attention.verificationBody') + more,
        cta: see,
      };
    case 'catalog': {
      const parts: string[] = [];
      if ((item.rejected ?? 0) > 0) parts.push(t('business.home.attention.declined', { count: item.rejected }));
      if ((item.pending ?? 0) > 0) parts.push(t('business.home.attention.pending', { count: item.pending }));
      return {
        title:
          track === 'rent'
            ? t('business.home.attention.rentalsTitle', { count: item.count })
            : t('business.home.attention.itemsTitle', { count: item.count }),
        body: parts.join(' · ') + more,
        cta: (item.rejected ?? 0) > 0 ? t('business.home.attention.fix') : see,
      };
    }
    case 'ai_ready':
      return {
        title: t('business.home.attention.aiTitle', { count: item.count }),
        body: t('business.home.attention.aiBody') + more,
        cta: see,
      };
    case 'actions': {
      const named = (item.headlines ?? []).filter(Boolean);
      const shown = named.slice(0, 2);
      const extra = Math.max(0, named.length - shown.length);
      const body = shown.length
        ? shown.join(' · ') + (extra > 0 ? ' ' + t('business.home.attention.more', { count: extra }) : '')
        : t('business.home.attention.actionsBody');
      return {
        title: t('business.home.attention.actionsTitle', { count: item.count }),
        body,
        cta: see,
      };
    }
    default:
      return {
        title: t('business.home.attention.healthTitle'),
        body: t('business.home.attention.healthBody') + more,
        cta: see,
      };
  }
}

/** First-load placeholder for one Home tab: the four block shapes, no flash of empty states. */
export function BusinessHomeTabSkeleton({ testId }: { testId?: string }) {
  return (
    <Box data-testid={testId} role="progressbar" aria-busy="true">
      <Card variant="outlined" sx={{ ...cardSx, p: 2 }}>
        <Stack direction="row" spacing={1.5} alignItems="center">
          <Skeleton variant="rounded" width={48} height={48} />
          <Box sx={{ flex: 1 }}>
            <Skeleton width="55%" />
            <Skeleton width="35%" />
          </Box>
        </Stack>
        <Skeleton variant="rounded" height={96} sx={{ mt: 1.5 }} />
      </Card>
      <Skeleton variant="rounded" height={88} sx={{ mb: 1.5, borderRadius: 3 }} />
      <Card variant="outlined" sx={{ ...cardSx, p: 2 }}>
        <Skeleton width="30%" />
        <Skeleton width="80%" height={32} />
      </Card>
      <Skeleton variant="rounded" height={72} sx={{ borderRadius: 3 }} />
    </Box>
  );
}
