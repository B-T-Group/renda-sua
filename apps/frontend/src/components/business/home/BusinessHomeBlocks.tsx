import {
  AddAPhotoOutlined,
  AssignmentOutlined,
  AutoAwesome,
  ChevronLeft,
  ChevronRight,
  ErrorOutline,
  Inventory2Outlined,
  NotificationsActive,
  Rule,
  SyncAlt,
  VerifiedUserOutlined,
} from '@mui/icons-material';
import { Box, Button, ButtonBase, Card, CardActionArea, IconButton, Skeleton, Stack, Typography } from '@mui/material';
import type { TFunction } from 'i18next';
import React, { useMemo, useRef, useState } from 'react';
import {
  DEFAULT_HOME_STATS_RANGE,
  homeStatsForRange,
  type HomeStatsRange,
} from '../../../utils/businessHomeStats';
import type { DashboardAggregates } from '../../../hooks/useDashboardAggregates';
import { useTranslation } from 'react-i18next';
import type { BusinessOrder } from '../../../hooks/useBusinessOrders';
import BusinessActions from '../../orders/BusinessActions';
import type { OrderData } from '../../../hooks/useOrderById';
import { isCashAtPickupOrder } from '../../../utils/cashAtPickup';
import {
  HOME_NEEDS_YOU_LIMIT,
  HOME_NEEDS_YOU_LIMIT_WIDE,
  clockLabel,
  homeOrderCardFacts,
  homeOrderCtaKey,
  homeOrderStatusCopy,
  homeOrderTypeKey,
  isCashReconciliationOrder,
  splitHomeOrders,
  waitingDuration,
  waitingSinceLabel,
  type HomeOrder,
} from '../../../utils/businessHomeOrders';
import { earnMoney } from '../../../utils/agentHomeMode';
import { businessOrderItemsAmount } from '../../../utils/businessOrderAmount';
import type { BusinessAttentionItem, BusinessHomeTrack } from '../../../utils/businessHomeMode';
import { orderToPhaseInput, resolveOrderPhase, type OrderPhaseSource } from '../../../utils/orderPhase';
import { Money } from '../../common/Money';
import { swiftRadius } from '../../../theme/themeUtils';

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

const cardSx = { borderRadius: swiftRadius.card, mb: 1.5 } as const;

function OrderSectionLabel({ label, first = false }: { label: string; first?: boolean }) {
  return (
    <Typography
      variant="caption"
      component="div"
      color="text.secondary"
      sx={{ fontWeight: 700, letterSpacing: 0.6, textTransform: 'uppercase', mt: first ? 0 : 1.5, mb: 0.25 }}
    >
      {label}
    </Typography>
  );
}

function HomeOrderRow({
  order,
  last,
  onOpenOrder,
}: {
  order: HomeOrder;
  last: boolean;
  onOpenOrder: (order: HomeOrder) => void;
}) {
  const { t, i18n } = useTranslation();
  const status = homeOrderStatusCopy(order, waitingSinceLabel(order.created_at, i18n.language));
  const amount = earnMoney(businessOrderItemsAmount(order), order.currency || 'XAF', i18n.language);
  return (
    <Stack
      direction="row"
      spacing={1.5}
      alignItems="center"
      data-testid={`home-order-row-${order.id}`}
      sx={{ borderBottom: last ? 0 : 1, borderColor: 'divider' }}
    >
      <CardActionArea
        data-testid={`home-order-open-${order.id}`}
        onClick={() => onOpenOrder(order)}
        sx={{ flex: 1, minWidth: 0, borderRadius: 1, py: 1.25 }}
      >
        <Typography variant="subtitle2" fontWeight={700}>
          {t('business.home.orders.rowTitle', {
            number: order.order_number,
            type: t(homeOrderTypeKey(order)),
          })}
        </Typography>
        <Typography variant="body2" color="text.secondary">
          {[t(status.key, status.options), amount].join(' · ')}
        </Typography>
      </CardActionArea>
    </Stack>
  );
}

function NeedsYouOrderCard({
  order,
  wide,
  onOpenOrder,
  onOrdersChanged,
}: {
  order: HomeOrder;
  wide: boolean;
  onOpenOrder: (order: HomeOrder) => void;
  onOrdersChanged?: () => void;
}) {
  const { t, i18n } = useTranslation();
  // Ready Cash at Pickup: the business either collected the cash (complete) or the customer never came (no-show).
  const cashReady =
    order.current_status === 'ready_for_pickup' &&
    order.fulfillment_method === 'pickup' &&
    isCashAtPickupOrder(order);
  const facts = homeOrderCardFacts(order);
  const waiting =
    order.current_status === 'pending' || isCashReconciliationOrder(order) || facts.dueAt == null
      ? t('business.home.orders.card.waiting', { duration: waitingDuration(order.created_at, i18n.language) })
      : null;
  const due = facts.dueAt ? t('business.home.orders.card.dueBy', { time: clockLabel(facts.dueAt, i18n.language) }) : null;
  const status = homeOrderStatusCopy(order, waitingSinceLabel(order.created_at, i18n.language));
  const where = [t(homeOrderTypeKey(order)), facts.area].filter(Boolean).join(' · ');
  const itemName = facts.itemName || t('business.home.orders.card.itemFallback');
  return (
    <Card
      variant="outlined"
      data-testid={`home-needs-card-${order.id}`}
      sx={{
        borderRadius: swiftRadius.card,
        width: wide ? 'auto' : { xs: '86%', sm: 360 },
        flex: wide ? undefined : '0 0 auto',
        scrollSnapAlign: 'start',
        display: 'flex',
        flexDirection: 'column',
        minWidth: 0,
      }}
    >
      <CardActionArea
        data-testid={`home-order-open-${order.id}`}
        onClick={() => onOpenOrder(order)}
        sx={{ p: 1.75, flex: 1, alignItems: 'flex-start', display: 'block' }}
      >
        <Stack direction="row" justifyContent="space-between" alignItems="center" spacing={1}>
          <Typography variant="caption" color="text.secondary" fontWeight={700} noWrap>
            {t('business.home.orders.card.number', { number: order.order_number })}
          </Typography>
          <Typography variant="caption" fontWeight={700} noWrap sx={{ color: 'warning.dark' }}>
            {waiting ?? t(status.key, status.options)}
          </Typography>
        </Stack>
        <Stack direction="row" spacing={1.5} sx={{ mt: 1.25 }}>
          {facts.imageUrl ? (
            <Box
              component="img"
              src={facts.imageUrl}
              alt=""
              data-testid={`home-needs-image-${order.id}`}
              sx={{ width: 72, height: 72, borderRadius: 2, objectFit: 'cover', flexShrink: 0, bgcolor: 'action.hover' }}
            />
          ) : (
            <Box
              data-testid={`home-needs-image-${order.id}`}
              sx={{ width: 72, height: 72, borderRadius: 2, flexShrink: 0, bgcolor: 'action.hover', display: 'grid', placeItems: 'center' }}
            >
              <Inventory2Outlined color="disabled" />
            </Box>
          )}
          <Box sx={{ minWidth: 0, flex: 1 }}>
            <Typography variant="subtitle1" fontWeight={700} sx={{ lineHeight: 1.25 }} noWrap>
              {itemName}
            </Typography>
            <Typography variant="body2" color="text.secondary" noWrap>
              {[
                t('business.home.orders.card.qty', { count: facts.quantity }),
                facts.moreItems > 0 ? t('business.home.orders.card.moreItems', { count: facts.moreItems }) : null,
              ]
                .filter(Boolean)
                .join(' · ')}
            </Typography>
            <Money
              data-testid={`home-needs-total-${order.id}`}
              amount={businessOrderItemsAmount(order)}
              currency={order.currency || 'XAF'}
              size="lg"
              sx={{ display: 'block', mt: 0.25 }}
            />
          </Box>
        </Stack>
        <Typography
          variant="body2"
          color="text.secondary"
          sx={{ mt: 1.25, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}
        >
          {[where, due].filter(Boolean).join(' · ')}
        </Typography>
        {facts.note ? (
          <Typography
            variant="body2"
            data-testid={`home-needs-note-${order.id}`}
            sx={{ mt: 0.75, fontStyle: 'italic', color: 'text.secondary', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}
          >
            “{facts.note}”
          </Typography>
        ) : null}
      </CardActionArea>
      {cashReady ? (
        <Box
          data-testid={'home-order-cash-actions-' + order.id}
          sx={{
            px: 1.75,
            pb: 1.75,
            // Stack the two cash actions full width so long EN/FR labels never truncate.
            '& > div:first-of-type': { flexDirection: 'column', alignItems: 'stretch', gap: 1 },
            '& > div:first-of-type .MuiButton-root': { width: '100%', whiteSpace: 'normal', textTransform: 'none' },
          }}
        >
          <BusinessActions order={order as unknown as OrderData} onActionComplete={onOrdersChanged} />
        </Box>
      ) : (
      <Box sx={{ px: 1.75, pb: 1.75 }}>
        <Button
          fullWidth
          variant="contained"
          disableElevation
          data-testid={`home-order-cta-${order.id}`}
          onClick={() => onOpenOrder(order)}
          sx={{ borderRadius: 2, fontWeight: 700, textTransform: 'none', minHeight: 40 }}
        >
          {t(homeOrderCtaKey(order))}
        </Button>
      </Box>
      )}
    </Card>
  );
}

/** Swipeable (scroll-snap) row with arrows below md; a two-column grid from md. */
function NeedsYouCards({
  orders,
  wide,
  onOpenOrder,
  onOrdersChanged,
}: {
  orders: HomeOrder[];
  wide: boolean;
  onOpenOrder: (order: HomeOrder) => void;
  onOrdersChanged?: () => void;
}) {
  const { t } = useTranslation();
  const scroller = useRef<HTMLDivElement | null>(null);
  const [index, setIndex] = useState(0);

  const syncIndex = () => {
    const el = scroller.current;
    const first = el?.firstElementChild as HTMLElement | null;
    if (!el || !first) return;
    const step = first.getBoundingClientRect().width + 12;
    setIndex(Math.min(orders.length - 1, Math.max(0, Math.round(el.scrollLeft / step))));
  };
  const go = (dir: -1 | 1) => {
    const el = scroller.current;
    const first = el?.firstElementChild as HTMLElement | null;
    if (!el || !first) return;
    el.scrollBy({ left: dir * (first.getBoundingClientRect().width + 12), behavior: 'smooth' });
  };

  return (
    <Box data-testid="home-needs-carousel">
      <Stack direction="row" alignItems="center" justifyContent="space-between" sx={{ mb: 0.75 }}>
        <OrderSectionLabel first label={t('business.home.orders.needsYouLabel')} />
        {!wide && orders.length > 1 ? (
          <Stack direction="row" alignItems="center" spacing={0.5}>
            <Typography variant="caption" color="text.secondary" fontWeight={700} data-testid="home-needs-indicator">
              {t('business.home.orders.card.indicator', { current: index + 1, total: orders.length })}
            </Typography>
            <IconButton size="small" aria-label={t('business.home.orders.card.previous')} data-testid="home-needs-prev" disabled={index === 0} onClick={() => go(-1)}>
              <ChevronLeft fontSize="small" />
            </IconButton>
            <IconButton size="small" aria-label={t('business.home.orders.card.next')} data-testid="home-needs-next" disabled={index >= orders.length - 1} onClick={() => go(1)}>
              <ChevronRight fontSize="small" />
            </IconButton>
          </Stack>
        ) : null}
      </Stack>
      <Box
        ref={scroller}
        onScroll={wide ? undefined : syncIndex}
        data-testid={wide ? 'home-needs-grid' : 'home-needs-row'}
        sx={
          wide
            ? { display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 1.5 }
            : {
                display: 'flex',
                gap: 1.5,
                overflowX: 'auto',
                scrollSnapType: 'x mandatory',
                scrollbarWidth: 'none',
                '&::-webkit-scrollbar': { display: 'none' },
                pb: 0.5,
              }
        }
      >
        {orders.map((order) => (
          <NeedsYouOrderCard key={order.id} order={order} wide={wide} onOpenOrder={onOpenOrder} onOrdersChanged={onOrdersChanged} />
        ))}
      </Box>
    </Box>
  );
}

/**
 * Block 1 (sell): "Needs you" as order cards (a scrolling row, or a grid when
 * wide), oldest first, then a compact read-only "In progress" list.
 */
export function BusinessOrdersBlock({
  orders,
  loading,
  wide = false,
  onHandleOrders,
  onOpenOrder,
  onOrdersChanged,
}: {
  orders: HomeOrder[];
  loading: boolean;
  wide?: boolean;
  onHandleOrders: () => void;
  onOpenOrder: (order: HomeOrder) => void;
  onOrdersChanged?: () => void;
}) {
  const { t } = useTranslation();
  const split = useMemo(
    () => splitHomeOrders(orders, wide ? HOME_NEEDS_YOU_LIMIT_WIDE : HOME_NEEDS_YOU_LIMIT),
    [orders, wide]
  );

  if (loading) {
    return (
      <Card variant="outlined" data-testid="home-orders-loading" sx={cardSx}>
        <Box sx={{ p: 2 }}>
          <Skeleton width={90} />
          <Skeleton variant="rounded" height={120} sx={{ mt: 1.5 }} />
        </Box>
      </Card>
    );
  }

  if (split.total === 0) {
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

  return (
    <Box data-testid="home-orders-block" sx={{ mb: 1.5 }}>
      {split.shownNeedsYou.length > 0 ? (
        <Box data-testid="home-orders-needs-you">
          <NeedsYouCards orders={split.shownNeedsYou} wide={wide} onOpenOrder={onOpenOrder} onOrdersChanged={onOrdersChanged} />
        </Box>
      ) : null}
      {split.shownInProgress.length > 0 ? (
        <Card variant="outlined" data-testid="home-orders-in-progress" sx={{ borderRadius: swiftRadius.card, mt: 1.5, px: 2, py: 1 }}>
          <OrderSectionLabel first label={t('business.home.orders.inProgressLabel')} />
          {split.shownInProgress.map((order, i) => (
            <HomeOrderRow key={order.id} order={order} last={i === split.shownInProgress.length - 1} onOpenOrder={onOpenOrder} />
          ))}
        </Card>
      ) : null}
      <Box sx={{ textAlign: 'center', mt: 0.5 }}>
        <Button
          data-testid="home-orders-handle"
          onClick={onHandleOrders}
          endIcon={<ChevronRight />}
          sx={{ fontWeight: 700, textTransform: 'none' }}
        >
          {t('business.home.orders.seeAllCount', { count: split.total })}
        </Button>
      </Box>
    </Box>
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

function StatsRangeSwitch({
  range,
  onChange,
}: {
  range: HomeStatsRange;
  onChange: (range: HomeStatsRange) => void;
}) {
  const { t } = useTranslation();
  const options: Array<{ value: HomeStatsRange; label: string }> = [
    { value: '7d', label: t('business.home.stats.range7d', '7 days') },
    { value: 'today', label: t('business.home.stats.rangeToday', 'Today') },
  ];
  return (
    <Box
      role="tablist"
      data-testid="home-stats-range"
      sx={{ display: 'inline-flex', bgcolor: 'action.hover', borderRadius: 999, p: '2px' }}
    >
      {options.map((o) => {
        const selected = o.value === range;
        return (
          <ButtonBase
            key={o.value}
            role="tab"
            aria-selected={selected}
            data-testid={`home-stats-range-${o.value}`}
            onClick={() => onChange(o.value)}
            sx={{
              px: 1.25,
              py: 0.25,
              borderRadius: 999,
              fontSize: 13,
              fontWeight: selected ? 700 : 500,
              color: selected ? 'primary.main' : 'text.secondary',
              bgcolor: selected ? 'background.paper' : 'transparent',
              boxShadow: selected ? 1 : 0,
            }}
          >
            {o.label}
          </ButtonBase>
        );
      })}
    </Box>
  );
}

/**
 * Block 3 (sell): Sales, Orders, Views and Likes for the last 7 days by default,
 * with a "7 days | Today" switch. Every tile is a button (chevron + hover/press
 * feedback) that opens the matching page for the selected range.
 */
export function BusinessTodayBlock({
  aggregates,
  salesToday,
  ordersToday,
  views7d,
  likes,
  currency,
  loading,
  onClick,
  onSalesClick,
  onOrdersClick,
  onViewsClick,
  onLikesClick,
}: {
  /** Home aggregates; when given, the card can switch between 7 days and today. */
  aggregates?: DashboardAggregates | null;
  salesToday?: number | null;
  ordersToday?: number | null;
  views7d?: number | null;
  likes?: number | null;
  currency: string;
  loading: boolean;
  onClick: () => void;
  /** Sales tile: opens Orders on the selected period, By item. */
  onSalesClick?: (range: HomeStatsRange) => void;
  /** Orders tile: opens Orders on the selected period, Orders. */
  onOrdersClick?: (range: HomeStatsRange) => void;
  /** Views tile: opens Analytics. Falls back to onClick. */
  onViewsClick?: () => void;
  /** Likes tile: opens the Items list, where each item shows its likes. Falls back to onClick. */
  onLikesClick?: () => void;
}) {
  const { t, i18n } = useTranslation();
  const [range, setRange] = useState<HomeStatsRange>(DEFAULT_HOME_STATS_RANGE);
  const stats = aggregates
    ? homeStatsForRange(aggregates, range)
    : {
        sales: salesToday ?? 0,
        orders: ordersToday ?? 0,
        views: views7d ?? 0,
        likes: likes ?? null,
        likesAllTime: likes != null,
      };
  const likesShown = stats.likes != null;
  const rangeLabel =
    range === 'today'
      ? t('business.home.stats.rangeToday', 'Today')
      : t('business.home.stats.range7d', '7 days');

  const tile = (
    label: string,
    value: string,
    onTileClick: () => void,
    testId: string,
    opts: { color?: string; right?: boolean; bottom?: boolean; top?: boolean }
  ) => (
    <ButtonBase
      data-testid={testId}
      aria-label={`${label}, ${rangeLabel}: ${value}`}
      onClick={onTileClick}
      sx={{
        flex: 1,
        display: 'block',
        textAlign: 'left',
        borderRadius: 1,
        px: 1,
        pt: opts.top ? 1.25 : 0.25,
        pb: opts.bottom ? 1.25 : 0.25,
        borderRight: opts.right ? 1 : 0,
        borderBottom: opts.bottom ? 1 : 0,
        borderColor: 'divider',
        cursor: 'pointer',
        transition: 'background-color 120ms',
        '&:hover': { bgcolor: 'action.hover' },
        '&.Mui-focusVisible': { bgcolor: 'action.hover' },
      }}
    >
      <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 0.5 }}>
        <Typography variant="caption" color="text.secondary" component="div" noWrap>
          {label}
        </Typography>
        <ChevronRight sx={{ fontSize: 18, color: 'text.secondary' }} />
      </Box>
      {loading ? (
        <Skeleton width={60} />
      ) : (
        <Typography
          variant="h6"
          fontWeight={700}
          noWrap
          sx={{ color: opts.color ?? 'text.primary', fontSize: { xs: 16, sm: 20 } }}
        >
          {value}
        </Typography>
      )}
    </ButtonBase>
  );

  const sales = (o: { right?: boolean; bottom?: boolean }) =>
    tile(
      t('business.home.today.sales', 'Sales'),
      earnMoney(stats.sales, currency, i18n.language),
      () => (onSalesClick ? onSalesClick(range) : onClick()),
      'home-today-sales',
      { ...o, color: 'success.dark' }
    );
  const orders = (o: { right?: boolean; bottom?: boolean }) =>
    tile(
      t('business.home.today.orders', 'Orders'),
      String(stats.orders),
      () => (onOrdersClick ? onOrdersClick(range) : onClick()),
      'home-today-orders',
      o
    );
  const views = (o: { right?: boolean; top?: boolean }) =>
    tile(
      t('business.home.stats.views', 'Views'),
      String(stats.views),
      onViewsClick ?? onClick,
      'home-today-views',
      o
    );
  const likesTile = () =>
    tile(
      stats.likesAllTime
        ? t('business.home.stats.likesAllTime', 'Likes, all time')
        : t('business.home.today.likes', 'Likes'),
      String(stats.likes ?? 0),
      onLikesClick ?? onClick,
      'home-today-likes',
      { top: true }
    );

  return (
    <Card variant="outlined" sx={cardSx} data-testid="home-today-block">
      <Box sx={{ p: 2 }}>
        <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1, mb: 1.25 }}>
          <Typography variant="subtitle2" color="text.secondary" fontWeight={600}>
            {t('business.home.stats.title', 'Stats')}
          </Typography>
          <StatsRangeSwitch range={range} onChange={setRange} />
        </Box>
        {likesShown ? (
          <>
            <Stack direction="row">
              {sales({ right: true, bottom: true })}
              {orders({ bottom: true })}
            </Stack>
            <Stack direction="row">
              {views({ right: true, top: true })}
              {likesTile()}
            </Stack>
          </>
        ) : (
          <Stack direction="row">
            {sales({ right: true })}
            {orders({ right: true })}
            {views({})}
          </Stack>
        )}
      </Box>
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

/** Orders card: section label, one needs-you card. */
function OrdersSkeleton() {
  return (
    <Card variant="outlined" sx={{ ...cardSx, p: 2 }}>
      <Skeleton width={90} />
      <Skeleton variant="rounded" height={148} sx={{ mt: 1.5 }} />
    </Card>
  );
}

/** "Add an item / rental" row: same height as the blue button, in grey. */
function AddBlockSkeleton() {
  return <Skeleton variant="rounded" height={104} sx={{ mb: 1.5, borderRadius: swiftRadius.card }} />;
}

/** Today card: title and three stat cells. */
function TodaySkeleton() {
  return (
    <Card variant="outlined" sx={{ ...cardSx, p: 2 }}>
      <Skeleton width="25%" sx={{ mb: 1 }} />
      <Stack direction="row" spacing={2}>
        {[1.5, 1, 1.2].map((flex) => (
          <Box key={flex} sx={{ flex, textAlign: 'center' }}>
            <Skeleton width="60%" sx={{ mx: 'auto' }} />
            <Skeleton width="50%" height={28} sx={{ mx: 'auto' }} />
          </Box>
        ))}
      </Stack>
    </Card>
  );
}

/** Rental requests card: title, count, link. */
function RequestsSkeleton() {
  return (
    <Card variant="outlined" sx={{ ...cardSx, p: 2 }}>
      <Stack direction="row" spacing={1.5} alignItems="center">
        <Skeleton variant="rounded" width={48} height={48} />
        <Box sx={{ flex: 1 }}>
          <Skeleton width="55%" />
          <Skeleton width="35%" />
        </Box>
        <Skeleton variant="rounded" width={28} height={36} />
      </Stack>
      <Skeleton width={120} sx={{ mx: 'auto', mt: 1.5 }} />
    </Card>
  );
}

/** Hand-overs and returns card: title and a line. */
function HandoversSkeleton() {
  return (
    <Card variant="outlined" sx={{ ...cardSx, p: 2 }}>
      <Skeleton width="50%" sx={{ mb: 1 }} />
      <Skeleton width={160} />
    </Card>
  );
}

/**
 * First-load placeholder for one Home tab, in the shape of the blocks that
 * replace it (sell: orders, add, today. rent: requests, add, hand-overs), so
 * the swap to content does not move the page. Banners that only sometimes
 * exist (to-do summary, attention) are not drawn.
 */
export function BusinessHomeTabSkeleton({ testId, track = 'sell' }: { testId?: string; track?: BusinessHomeTrack }) {
  return (
    <Box data-testid={testId} role="progressbar" aria-busy="true">
      {track === 'rent' ? (
        <>
          <RequestsSkeleton />
          <AddBlockSkeleton />
          <HandoversSkeleton />
        </>
      ) : (
        <>
          <OrdersSkeleton />
          <AddBlockSkeleton />
          <TodaySkeleton />
        </>
      )}
    </Box>
  );
}

/** Wide layout side column while Home loads: a Today-shaped card and the add row. */
export function BusinessHomeSideSkeleton({ testId }: { testId?: string }) {
  return (
    <Box data-testid={testId} role="progressbar" aria-busy="true">
      <TodaySkeleton />
      <AddBlockSkeleton />
    </Box>
  );
}
