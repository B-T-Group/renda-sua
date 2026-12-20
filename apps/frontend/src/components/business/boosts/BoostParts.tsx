import { Alert, Box, Button, CircularProgress, LinearProgress, Paper, Radio, Skeleton, Stack, Typography } from '@mui/material';
import OpenInNewIcon from '@mui/icons-material/OpenInNew';
import StorefrontOutlinedIcon from '@mui/icons-material/StorefrontOutlined';
import GroupsOutlinedIcon from '@mui/icons-material/GroupsOutlined';
import VisibilityOutlinedIcon from '@mui/icons-material/VisibilityOutlined';
import AdsClickIcon from '@mui/icons-material/AdsClick';
import PercentIcon from '@mui/icons-material/Percent';
import ScheduleIcon from '@mui/icons-material/Schedule';
import EmojiEventsOutlinedIcon from '@mui/icons-material/EmojiEventsOutlined';
import ImageOutlinedIcon from '@mui/icons-material/ImageOutlined';
import { buildBoostChartSlots, formatBoostChartDay, type BoostChartMetric } from '../../../utils/boostStatsView';
import { alpha, useTheme } from '@mui/material/styles';
import CampaignOutlinedIcon from '@mui/icons-material/CampaignOutlined';
import React, { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { BoostAdPreviewLink, BoostDailyStat, BoostPreviewProduct, BoostTopViewedItem } from '../../../hooks/useBusinessBoosts';
import { isSafeMetaPreviewUrl } from '../../../utils/metaAdPreview';
import { BoostMetaAdPreviewDialog } from './BoostMetaAdPreviewDialog';
import {
  BOOST_TIMELINE,
  boostTimelineState,
  formatBoostMoney,
  type BoostStage,
} from '../../../utils/businessBoosts';

/** Building blocks of the boost pages (business web app). */

export function useBoostStageCopy() {
  const { t } = useTranslation();
  return (stage: BoostStage): string => {
    switch (stage) {
      case 'awaiting_payment':
        return t('business.boosts.stage.awaiting_payment', 'Waiting for payment');
      case 'rendasua_review':
        return t('business.boosts.stage.rendasua_review', 'Rendasua review');
      case 'meta_review':
        return t('business.boosts.stage.meta_review', 'Meta review');
      case 'live':
        return t('business.boosts.stage.live', 'Live');
      case 'paused':
        return t('business.boosts.stage.paused', 'Paused');
      case 'completed':
        return t('business.boosts.stage.completed', 'Completed');
      case 'rejected':
        return t('business.boosts.stage.rejected', 'Rejected');
      case 'refunded':
        return t('business.boosts.stage.refunded', 'Refunded');
      case 'cancelled':
        return t('business.boosts.stage.cancelled', 'Cancelled');
      default:
        return t('business.boosts.stage.draft', 'Draft');
    }
  };
}

const ACCENT = { main: '#F5B91E', text: '#7A5200', tint: '#FBEFD0', ink: '#1B1300' };
export const BOOST_ACCENT = ACCENT;

export function BoostStatusPill({ stage, label }: { stage: BoostStage; label?: string }) {
  const theme = useTheme();
  const copy = useBoostStageCopy();
  const tone =
    stage === 'live'
      ? { bg: alpha(theme.palette.success.main, 0.12), fg: theme.palette.success.dark }
      : stage === 'rejected'
        ? { bg: alpha(theme.palette.error.main, 0.1), fg: theme.palette.error.main }
        : stage === 'rendasua_review' || stage === 'meta_review' || stage === 'awaiting_payment'
          ? { bg: alpha(theme.palette.primary.main, 0.1), fg: theme.palette.primary.main }
          : stage === 'draft' || stage === 'paused'
            ? { bg: ACCENT.tint, fg: ACCENT.text }
            : { bg: theme.palette.action.hover, fg: theme.palette.text.secondary };
  return (
    <Box
      component="span"
      data-testid={'boost-pill-' + stage}
      sx={{ bgcolor: tone.bg, color: tone.fg, borderRadius: 999, px: 1.25, py: 0.25, fontSize: 12, fontWeight: 600, whiteSpace: 'nowrap' }}
    >
      {label ?? copy(stage)}
    </Box>
  );
}

/**
 * The price of a boost as the business (or a superuser boosting it) sees it: the total only.
 * The ad budget / Rendasua fee split is not shown here.
 */
export function BoostTotalRow({ total, currency }: { total: number | string; currency: string }) {
  const { t, i18n } = useTranslation();
  return (
    <Stack direction="row" justifyContent="space-between" spacing={2} data-testid="boost-total">
      <Typography fontWeight={700}>{t('business.boosts.price.total', 'Total')}</Typography>
      <Typography fontWeight={700}>{formatBoostMoney(total, currency, i18n.language)}</Typography>
    </Stack>
  );
}

/** Shown on the boost pages when a superuser boosts another business. */
export function BoostOnBehalfBanner({ businessName }: { businessName: string }) {
  const { t } = useTranslation();
  return (
    <Alert severity="info" icon={<CampaignOutlinedIcon fontSize="inherit" />} data-testid="boost-on-behalf" sx={{ borderRadius: 2 }}>
      {businessName
        ? t('business.boosts.onBehalf.banner', 'Boosting for {{business}}', { business: businessName })
        : t('business.boosts.onBehalf.bannerNoName', 'Boosting for another business')}
    </Alert>
  );
}

/**
 * How the catalog ad reads: a neutral card (not a copy of Facebook's UI) with the business's
 * products as a scrollable carousel. Meta picks which products to show and in what order.
 */
export function BoostCatalogAdPreview({ products, businessName }: { products: BoostPreviewProduct[]; businessName: string }) {
  const { t } = useTranslation();
  const first = products[0]?.name ?? '';
  return (
    <Paper variant="outlined" data-testid="boost-ad-preview" sx={{ borderRadius: 3, overflow: 'hidden', maxWidth: 420 }}>
      <Stack direction="row" spacing={1} alignItems="center" sx={{ p: 1.25 }}>
        <Box sx={{ width: 32, height: 32, borderRadius: '50%', bgcolor: 'primary.main', color: '#fff', display: 'grid', placeItems: 'center', fontWeight: 700 }}>R</Box>
        <Box sx={{ minWidth: 0 }}>
          <Typography variant="body2" fontWeight={600} noWrap>Rendasua</Typography>
          <Typography variant="caption" color="text.secondary">{t('business.boosts.ad.sponsored', 'Sponsored')}</Typography>
        </Box>
      </Stack>
      <Typography variant="body2" sx={{ px: 1.25, pb: 1 }}>{first ? first + ' · ' + businessName : businessName}</Typography>
      <Stack direction="row" spacing={1} data-testid="boost-ad-carousel" sx={{ px: 1.25, overflowX: 'auto', pb: 1.25 }}>
        {products.map((p) => (
          <Paper key={p.inventory_id} variant="outlined" sx={{ flex: '0 0 170px', borderRadius: 2, overflow: 'hidden' }}>
            <Box component="img" src={p.image_url} alt={p.name} sx={{ width: '100%', height: 170, objectFit: 'cover', display: 'block' }} />
            <Typography variant="caption" fontWeight={600} sx={{ px: 1, pt: 0.75, display: 'block' }} noWrap>{p.name}</Typography>
            <Box sx={{ m: 1, border: 1, borderColor: 'primary.main', color: 'primary.main', borderRadius: 1.5, py: 0.5, fontSize: 12, fontWeight: 600, textAlign: 'center' }}>
              {t('business.boosts.ad.cta.ORDER_NOW', 'Order now')}
            </Box>
          </Paper>
        ))}
      </Stack>
    </Paper>
  );
}

/** A simple circle around the store: the area the ad targets. */
export function BoostRadiusCircle({ km, label }: { km: number; label: string }) {
  const theme = useTheme();
  const p = theme.palette.primary.main;
  const r = 30 + Math.min(1, Math.log10(Math.max(1, km)) / Math.log10(40)) * 42;
  return (
    <Box data-testid="boost-radius-circle" sx={{ borderRadius: 3, overflow: 'hidden', bgcolor: '#EEF2F7', maxWidth: 420 }}>
      <svg viewBox="0 0 260 170" width="100%" height="170" role="img" aria-label={km + ' km'}>
        <line x1="0" y1="40" x2="260" y2="22" stroke="#FFFFFF" strokeWidth="8" />
        <line x1="34" y1="0" x2="72" y2="170" stroke="#FFFFFF" strokeWidth="6" />
        <line x1="0" y1="124" x2="260" y2="142" stroke="#FFFFFF" strokeWidth="6" />
        <line x1="190" y1="0" x2="170" y2="170" stroke="#FFFFFF" strokeWidth="5" />
        <circle cx="130" cy="86" r={r} fill={p} fillOpacity="0.14" stroke={p} strokeWidth="2" />
        <circle cx="130" cy="86" r="6" fill={ACCENT.main} stroke={p} strokeWidth="2" />
        <text x="130" y={86 + r - 8} fontSize="12" fontWeight="700" fill={p} textAnchor="middle">{km + ' km'}</text>
        <text x="142" y="80" fontSize="11" fontWeight="600" fill={theme.palette.text.primary}>{label}</text>
      </svg>
    </Box>
  );
}

export function BoostTimeline({ stage, paidLabel }: { stage: BoostStage; paidLabel: string }) {
  const theme = useTheme();
  const copy = useBoostStageCopy();
  const rows = [
    { key: 'paid', label: paidLabel, state: 'done' as const },
    ...BOOST_TIMELINE.map((s) => ({ key: s, label: copy(s), state: boostTimelineState(stage, s) })),
  ];
  return (
    <Box data-testid="boost-timeline">
      {rows.map((row, i) => {
        const c = row.state === 'done' ? theme.palette.success.main : row.state === 'now' ? theme.palette.primary.main : theme.palette.divider;
        return (
          <Stack key={row.key} direction="row" spacing={1.25}>
            <Stack alignItems="center">
              <Box sx={{ width: 20, height: 20, borderRadius: '50%', border: '2px solid', borderColor: c, bgcolor: row.state === 'todo' ? 'background.paper' : c, color: '#fff', fontSize: 11, display: 'grid', placeItems: 'center', boxSizing: 'border-box' }}>
                {row.state === 'done' ? '✓' : ''}
              </Box>
              {i < rows.length - 1 ? <Box sx={{ width: 2, height: 18, bgcolor: row.state === 'done' ? 'success.main' : 'divider' }} /> : null}
            </Stack>
            <Typography variant="body2" fontWeight={row.state === 'now' ? 600 : 400} color={row.state === 'todo' ? 'text.secondary' : 'text.primary'}>
              {row.label}
            </Typography>
          </Stack>
        );
      })}
    </Box>
  );
}

export function BoostProgress({ percent }: { percent: number }) {
  return <LinearProgress variant="determinate" value={Math.max(0, Math.min(100, percent))} sx={{ height: 8, borderRadius: 999 }} />;
}

export function BoostStatTile({ value, label, testId }: { value: string; label: string; testId?: string }) {
  return (
    <Box data-testid={testId} sx={{ flex: 1, minWidth: 0, bgcolor: 'action.hover', borderRadius: 2, px: 1.5, py: 1.25 }}>
      <Typography variant="h6" component="p" sx={{ fontWeight: 700, lineHeight: 1.2 }}>{value}</Typography>
      <Typography variant="caption" color="text.secondary">{label}</Typography>
    </Box>
  );
}

export function BoostChoiceCard({
  selected,
  title,
  hint,
  onSelect,
  testId,
  children,
}: {
  selected: boolean;
  title: string;
  hint?: string;
  onSelect: () => void;
  testId?: string;
  children?: React.ReactNode;
}) {
  return (
    <Paper
      variant="outlined"
      data-testid={testId}
      role="radio"
      aria-checked={selected}
      tabIndex={0}
      onClick={onSelect}
      onKeyDown={(e: React.KeyboardEvent) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onSelect();
        }
      }}
      sx={{
        p: 1.5,
        borderRadius: 3,
        cursor: 'pointer',
        borderWidth: selected ? 2 : 1,
        borderColor: selected ? 'primary.main' : 'divider',
        bgcolor: (th) => (selected ? alpha(th.palette.primary.main, 0.06) : 'background.paper'),
        display: 'flex',
        gap: 1,
        alignItems: 'flex-start',
      }}
    >
      <Radio checked={selected} size="small" sx={{ p: 0.25 }} inputProps={{ tabIndex: -1, 'aria-hidden': true }} />
      <Box sx={{ flex: 1, minWidth: 0 }}>
        <Typography fontWeight={600}>{title}</Typography>
        {hint ? <Typography variant="body2" color="text.secondary">{hint}</Typography> : null}
        {children}
      </Box>
    </Paper>
  );
}

export const BOOST_BAR_MAX_WIDTH = 32;

const tabular = { fontVariantNumeric: 'tabular-nums' } as const;

/** Status pill with a subtle live dot while the boost is running. */
export function BoostLiveStatusPill({ stage, label }: { stage: BoostStage; label?: string }) {
  const theme = useTheme();
  const copy = useBoostStageCopy();
  const live = stage === 'live';
  const bg = live ? alpha(theme.palette.success.main, 0.12) : stage === 'paused' ? BOOST_ACCENT.tint : theme.palette.action.hover;
  const fg = live ? theme.palette.success.dark : stage === 'paused' ? BOOST_ACCENT.text : theme.palette.text.secondary;
  return (
    <Box data-testid={'boost-pill-' + stage} sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.75, px: 1.25, py: 0.4, borderRadius: 999, bgcolor: bg, color: fg, alignSelf: 'flex-start' }}>
      {live ? <Box data-testid="boost-live-dot" sx={{ width: 7, height: 7, borderRadius: '50%', bgcolor: 'success.main' }} /> : null}
      <Typography variant="caption" sx={{ fontWeight: 600, color: 'inherit' }}>{label ?? copy(stage)}</Typography>
    </Box>
  );
}

/** Tinted hero: status, title, package, store and start date. */
export function BoostStatsHero({ stage, title, subtitle, meta }: { stage: BoostStage; title: string; subtitle?: string | null; meta?: string | null }) {
  return (
    <Box data-testid="boost-stats-hero" sx={{ borderRadius: 4, p: 2.5, bgcolor: (th) => alpha(th.palette.primary.main, 0.07), display: 'flex', flexDirection: 'column', gap: 0.75 }}>
      <BoostLiveStatusPill stage={stage} />
      <Typography variant="h5" component="h1" sx={{ fontWeight: 700, mt: 0.5 }}>{title}</Typography>
      {subtitle ? <Typography sx={{ fontWeight: 600 }}>{subtitle}</Typography> : null}
      {meta ? <Typography variant="body2" color="text.secondary">{meta}</Typography> : null}
    </Box>
  );
}

/** Highlighted "store views in the app since the boost started" card. */
export function BoostStoreViewsCard({ appViews, totalViews, language }: { appViews: number; totalViews: number; language: string }) {
  const { t } = useTranslation();
  const webViews = Math.max(0, totalViews - appViews);
  return (
    <Paper variant="outlined" data-testid="boost-store-views" sx={{ p: 2, borderRadius: 3, display: 'flex', alignItems: 'center', gap: 2 }}>
      <Box sx={{ width: 52, height: 52, borderRadius: 2.5, display: 'grid', placeItems: 'center', bgcolor: (th) => alpha(th.palette.primary.main, 0.08), color: 'primary.main', flexShrink: 0 }}>
        <StorefrontOutlinedIcon />
      </Box>
      <Box sx={{ minWidth: 0 }}>
        <Typography component="p" sx={{ fontWeight: 700, fontSize: 30, lineHeight: 1.15, ...tabular }}>{Math.round(appViews).toLocaleString(language)}</Typography>
        <Typography sx={{ fontWeight: 600 }}>{t('business.boosts.stats.storeAppViews', 'Store views in the app')}</Typography>
        <Typography variant="caption" color="text.secondary">
          {t('business.boosts.stats.sinceStart', 'Since boost started')}
          {webViews > 0 ? ' · ' + t('business.boosts.stats.totalOnRendasua', '{{count}} total on Rendasua', { count: Math.round(totalViews) }) : ''}
        </Typography>
      </Box>
    </Paper>
  );
}

/** Items of the list that are worth showing: valid rows with views > 0, at most 5. */
export function visibleTopViewedItems(items: BoostTopViewedItem[] | null | undefined): BoostTopViewedItem[] {
  if (!Array.isArray(items)) return [];
  return items
    .filter((it) => it && typeof it.inventory_item_id === 'string' && Number(it.views_since_start) > 0)
    .slice(0, 5);
}

/**
 * "Most viewed items" since the boost started (rank, thumbnail, name, views).
 * Renders nothing when the list is missing or empty, so a new boost or an older backend stays clean.
 */
export function BoostTopViewedItemsCard({ items, language }: { items: BoostTopViewedItem[] | null | undefined; language: string }) {
  const { t } = useTranslation();
  const rows = visibleTopViewedItems(items);
  if (rows.length === 0) return null;
  return (
    <Paper variant="outlined" data-testid="boost-top-viewed-items" sx={{ p: 2, borderRadius: 3, display: 'flex', flexDirection: 'column', gap: 1.5 }}>
      <Stack direction="row" alignItems="center" spacing={1}>
        <EmojiEventsOutlinedIcon sx={{ fontSize: 19, color: 'primary.main' }} />
        <Typography sx={{ fontWeight: 600 }}>{t('business.boosts.stats.topViewedTitle', 'Most viewed items')}</Typography>
      </Stack>
      <Stack component="ol" spacing={1.25} sx={{ listStyle: 'none', m: 0, p: 0 }}>
        {rows.map((it, i) => {
          const views = Math.round(Number(it.views_since_start));
          const url = (it.image_url ?? '').trim();
          return (
            <Stack component="li" key={it.inventory_item_id} data-testid={`boost-top-viewed-${i + 1}`} direction="row" alignItems="center" spacing={1.25}>
              <Typography variant="body2" color="text.secondary" sx={{ width: 16, textAlign: 'center', fontWeight: 600, ...tabular }}>{i + 1}</Typography>
              {url ? (
                <Box component="img" src={url} alt="" loading="lazy" sx={{ width: 44, height: 44, borderRadius: 1.5, objectFit: 'cover', flexShrink: 0 }} />
              ) : (
                <Box data-testid={`boost-top-viewed-fallback-${i + 1}`} sx={{ width: 44, height: 44, borderRadius: 1.5, display: 'grid', placeItems: 'center', flexShrink: 0, bgcolor: (th) => alpha(th.palette.primary.main, 0.08), color: 'primary.main' }}>
                  <ImageOutlinedIcon sx={{ fontSize: 20 }} />
                </Box>
              )}
              <Typography sx={{ flex: 1, minWidth: 0, fontSize: 14, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{it.name}</Typography>
              <Typography variant="body2" color="text.secondary" sx={{ fontWeight: 600, whiteSpace: 'nowrap', ...tabular }}>
                {views.toLocaleString(language)}{' '}
                {views === 1 ? t('business.boosts.stats.topViewedView', 'view') : t('business.boosts.stats.topViewedViews', 'views')}
              </Typography>
            </Stack>
          );
        })}
      </Stack>
    </Paper>
  );
}

/** KPI card: tinted icon chip, bold figure, muted label. */
export function BoostKpiCard({ icon, value, label, testId }: { icon: 'reach' | 'impressions' | 'clicks' | 'ctr'; value: string; label: string; testId?: string }) {
  const Icon = icon === 'reach' ? GroupsOutlinedIcon : icon === 'impressions' ? VisibilityOutlinedIcon : icon === 'clicks' ? AdsClickIcon : PercentIcon;
  return (
    <Paper variant="outlined" data-testid={testId} sx={{ flex: 1, minWidth: 0, p: 1.5, borderRadius: 3 }}>
      <Box sx={{ width: 28, height: 28, borderRadius: 1.5, display: 'grid', placeItems: 'center', bgcolor: (th) => alpha(th.palette.primary.main, 0.08), color: 'primary.main', mb: 0.75 }}>
        <Icon sx={{ fontSize: 17 }} />
      </Box>
      <Typography component="p" noWrap sx={{ fontWeight: 700, fontSize: 22, lineHeight: 1.2, ...tabular }}>{value}</Typography>
      <Typography variant="caption" color="text.secondary" noWrap sx={{ display: 'block' }}>{label}</Typography>
    </Paper>
  );
}

/** Budget pacing: spent / total, percent, remaining, rounded bar. */
export function BoostBudgetCard({ spent, budget, remaining, percent, money, language, running }: {
  spent: number; budget: number; remaining: number; percent: number; money: (v: unknown) => string; language: string; running: boolean;
}) {
  const { t } = useTranslation();
  const pctLabel = percent.toLocaleString(language) + (language.startsWith('fr') ? '\u00A0%' : '%');
  return (
    <Paper variant="outlined" data-testid="boost-budget-spent" sx={{ p: 2, borderRadius: 3, display: 'flex', flexDirection: 'column', gap: 1 }}>
      <Stack direction="row" justifyContent="space-between" alignItems="center" spacing={2}>
        <Typography color="text.secondary">{t('business.boosts.stats.budgetSpent', 'Ad budget spent')}</Typography>
        <Typography data-testid="boost-budget-percent" sx={{ fontWeight: 700, color: 'primary.main' }}>{pctLabel}</Typography>
      </Stack>
      <Stack direction="row" alignItems="baseline" spacing={0.5}>
        <Typography component="p" sx={{ fontWeight: 700, fontSize: 22, ...tabular }}>{money(spent)}</Typography>
        <Typography color="text.secondary">{'/ ' + money(budget)}</Typography>
      </Stack>
      <LinearProgress variant="determinate" value={Math.max(0, Math.min(100, percent))} sx={{ height: 10, borderRadius: 999 }} />
      <Stack direction="row" justifyContent="space-between" spacing={2}>
        <Typography variant="caption" color="text.secondary">{t('business.boosts.stats.remaining', '{{amount}} remaining', { amount: money(remaining) })}</Typography>
        {running ? <Typography variant="caption" color="text.secondary" textAlign="right">{t('business.boosts.stats.runsUntilSpent', 'Runs until budget is spent')}</Typography> : null}
      </Stack>
    </Paper>
  );
}

const CHART_HEIGHT = 110;

/**
 * Daily bars over the campaign days. Bars are capped at BOOST_BAR_MAX_WIDTH and centered,
 * so one day of data never stretches into a block. Days without data are faint placeholders.
 */
export function BoostDailyBars({ daily, language, storeViewsDaily, startIso, durationDays, endIso }: {
  daily: BoostDailyStat[];
  language: string;
  storeViewsDaily?: Array<{ date: string; store_views?: number | string; store_app_views?: number | string }> | null;
  startIso?: string | null;
  durationDays?: number | null;
  endIso?: string | null;
}) {
  const { t } = useTranslation();
  const [metric, setMetric] = useState<BoostChartMetric>(('clicks'));
  const slots = useMemo(
    () => buildBoostChartSlots({ metric, daily: daily as unknown as Array<Record<string, unknown>>, storeViewsDaily, startIso, durationDays, endIso }),
    [metric, daily, storeViewsDaily, startIso, durationDays, endIso]
  );
  const max = Math.max(1, ...slots.map((s) => s.value));
  const dense = slots.length > 10;
  const options: Array<{ key: BoostChartMetric; label: string }> = [
    { key: 'clicks', label: t('business.boosts.stats.clicks', 'Clicks') },
    { key: 'impressions', label: t('business.boosts.stats.impressions', 'Impressions') },
    { key: 'store_views', label: t('business.boosts.stats.storeViewsTab', 'Store views') },
  ];
  return (
    <Box data-testid="boost-daily-chart">
      <Box role="tablist" sx={{ display: 'flex', gap: 0.25, p: 0.4, borderRadius: 999, bgcolor: 'action.hover', mb: 1.5 }}>
        {options.map((o) => {
          const on = o.key === metric;
          return (
            <Box
              key={o.key}
              component="button"
              type="button"
              role="tab"
              aria-selected={on}
              data-testid={'boost-chart-tab-' + o.key}
              onClick={() => setMetric(o.key)}
              sx={{
                flex: 1, border: 0, cursor: 'pointer', borderRadius: 999, py: 0.75, px: 0.75, font: 'inherit', fontSize: 12,
                fontWeight: on ? 600 : 400, bgcolor: on ? 'background.paper' : 'transparent', color: on ? 'primary.main' : 'text.secondary',
                boxShadow: on ? '0 1px 2px rgba(15,23,42,0.08)' : 'none',
              }}
            >
              {o.label}
            </Box>
          );
        })}
      </Box>
      <Stack direction="row" alignItems="flex-end" spacing={0.5} sx={{ height: CHART_HEIGHT + 20 }} data-testid="boost-daily-bars">
        {slots.map((s) => (
          <Stack key={s.date} alignItems="center" justifyContent="flex-end" spacing={0.25} sx={{ flex: 1, minWidth: 0 }} data-testid={'boost-bar-' + s.date}>
            <Typography variant="caption" color="text.secondary" sx={{ fontSize: 10, ...tabular }}>{s.value > 0 ? s.value.toLocaleString(language) : '\u00A0'}</Typography>
            <Box
              data-testid={'boost-bar-fill-' + s.date}
              sx={{
                width: '64%', maxWidth: BOOST_BAR_MAX_WIDTH,
                height: s.placeholder && s.value === 0 ? 4 : Math.max(4, (s.value / max) * CHART_HEIGHT),
                borderRadius: '6px 6px 2px 2px',
                bgcolor: s.value > 0 ? 'primary.main' : 'divider',
              }}
            />
          </Stack>
        ))}
      </Stack>
      <Box sx={{ height: '1px', bgcolor: 'divider' }} />
      <Stack direction="row" spacing={0.5} sx={{ mt: 0.5 }}>
        {slots.map((s, i) => (
          <Typography key={s.date} variant="caption" color="text.secondary" align="center" noWrap sx={{ flex: 1, minWidth: 0, fontSize: 10 }}>
            {!dense || i % 2 === 0 || i === slots.length - 1 ? formatBoostChartDay(s.date, language) : '\u00A0'}
          </Typography>
        ))}
      </Stack>
    </Box>
  );
}

/** Quiet "updated every 2 hours" line with a small clock icon. */
export function BoostSyncNote({ text }: { text: string }) {
  return (
    <Stack direction="row" spacing={0.5} alignItems="center" justifyContent="center">
      <ScheduleIcon sx={{ fontSize: 14, color: 'text.secondary' }} />
      <Typography variant="caption" color="text.secondary" textAlign="center">{text}</Typography>
    </Stack>
  );
}

/** Skeleton matching the stats layout while stats load. */
export function BoostStatsSkeleton() {
  return (
    <Stack spacing={1.5} data-testid="boost-stats-skeleton">
      <Skeleton variant="rounded" height={110} sx={{ borderRadius: 3 }} />
      <Stack direction="row" spacing={1.25}>
        <Skeleton variant="rounded" height={96} sx={{ flex: 1, borderRadius: 3 }} />
        <Skeleton variant="rounded" height={96} sx={{ flex: 1, borderRadius: 3 }} />
      </Stack>
      <Stack direction="row" spacing={1.25}>
        <Skeleton variant="rounded" height={96} sx={{ flex: 1, borderRadius: 3 }} />
        <Skeleton variant="rounded" height={96} sx={{ flex: 1, borderRadius: 3 }} />
      </Stack>
      <Skeleton variant="rounded" height={120} sx={{ borderRadius: 3 }} />
      <Skeleton variant="rounded" height={200} sx={{ borderRadius: 3 }} />
    </Stack>
  );
}

/**
 * "Your ad" section: the in-app catalog ad preview, a hint, and (once the ad is on Meta) an
 * on-demand button that opens Meta's live preview link. The Meta link is only requested on tap.
 */
export function BoostYourAdSection({
  products,
  businessName,
  showMetaLink,
  loadMetaPreview,
}: {
  products: BoostPreviewProduct[];
  businessName: string;
  showMetaLink: boolean;
  loadMetaPreview: () => Promise<BoostAdPreviewLink>;
}) {
  const { t } = useTranslation();
  const [loading, setLoading] = useState(false);
  const [unavailable, setUnavailable] = useState(false);
  const [metaPreview, setMetaPreview] = useState<{ url: string; width?: number | null; height?: number | null } | null>(null);
  if (products.length === 0) return null;

  const openMetaPreview = async () => {
    if (loading) return;
    setLoading(true);
    setUnavailable(false);
    try {
      const res = await loadMetaPreview();
      const url = (res?.preview_url ?? '').trim();
      if (res?.available && isSafeMetaPreviewUrl(url)) {
        setMetaPreview({ url, width: res.width, height: res.height });
      } else {
        setUnavailable(true);
      }
    } catch {
      setUnavailable(true);
    } finally {
      setLoading(false);
    }
  };

  return (
    <Stack spacing={1} data-testid="boost-your-ad" sx={{ mt: 1 }}>
      <Typography variant="subtitle1" component="h2" fontWeight={700}>
        {t('business.boosts.ad.yourAd', 'Your ad')}
      </Typography>
      <BoostCatalogAdPreview products={products} businessName={businessName} />
      <Typography variant="caption" color="text.secondary">
        {t('business.boosts.ad.productsHint', 'Facebook and Instagram choose which of your products to show.')}
      </Typography>
      {showMetaLink ? (
        <Box>
          <Button
            size="small"
            variant="text"
            data-testid="boost-meta-preview"
            startIcon={loading ? <CircularProgress size={14} /> : <OpenInNewIcon fontSize="small" />}
            disabled={loading}
            onClick={() => void openMetaPreview()}
          >
            {t('business.boosts.ad.viewOnMeta', 'View live ad on Meta')}
          </Button>
        </Box>
      ) : null}
      <BoostMetaAdPreviewDialog
        open={metaPreview !== null}
        url={metaPreview?.url ?? null}
        width={metaPreview?.width}
        height={metaPreview?.height}
        onClose={() => setMetaPreview(null)}
      />
      {showMetaLink && unavailable ? (
        <Typography variant="caption" color="text.secondary" data-testid="boost-meta-preview-unavailable">
          {t('business.boosts.ad.metaUnavailable', 'Live preview isn’t available right now — see the preview above.')}
        </Typography>
      ) : null}
    </Stack>
  );
}
