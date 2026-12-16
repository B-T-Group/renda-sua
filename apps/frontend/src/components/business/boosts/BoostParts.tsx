import { Box, LinearProgress, Paper, Radio, Stack, Typography } from '@mui/material';
import { alpha, useTheme } from '@mui/material/styles';
import React from 'react';
import { useTranslation } from 'react-i18next';
import type { BoostCreative, BoostDailyStat } from '../../../hooks/useBusinessBoosts';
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
          : stage === 'draft'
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

export function BoostPriceRows({
  adBudget,
  fee,
  total,
  currency,
  feePercent,
  compact,
}: {
  adBudget: number | string;
  fee: number | string;
  total: number | string;
  currency: string;
  feePercent: number;
  compact?: boolean;
}) {
  const { t, i18n } = useTranslation();
  const money = (v: number | string) => formatBoostMoney(v, currency, i18n.language);
  const variant = compact ? 'caption' : 'body2';
  return (
    <Stack spacing={compact ? 0.25 : 0.75}>
      <Stack direction="row" justifyContent="space-between" spacing={2}>
        <Typography variant={variant} color="text.secondary">{t('business.boosts.price.adBudget', 'Ad budget')}</Typography>
        <Typography variant={variant} color="text.secondary">{money(adBudget)}</Typography>
      </Stack>
      <Stack direction="row" justifyContent="space-between" spacing={2}>
        <Typography variant={variant} color="text.secondary">
          {t('business.boosts.price.fee', 'Rendasua fee ({{percent}}%, tax included)', { percent: feePercent })}
        </Typography>
        <Typography variant={variant} color="text.secondary">{money(fee)}</Typography>
      </Stack>
      {compact ? null : (
        <Stack direction="row" justifyContent="space-between" spacing={2} sx={{ borderTop: 1, borderColor: 'divider', pt: 0.75 }}>
          <Typography fontWeight={700}>{t('business.boosts.price.total', 'Total')}</Typography>
          <Typography fontWeight={700}>{money(total)}</Typography>
        </Stack>
      )}
    </Stack>
  );
}

function ctaKey(cta: string): [string, string] {
  if (cta === 'SHOP_NOW') return ['business.boosts.ad.cta.SHOP_NOW', 'Shop now'];
  if (cta === 'LEARN_MORE') return ['business.boosts.ad.cta.LEARN_MORE', 'Learn more'];
  return ['business.boosts.ad.cta.ORDER_NOW', 'Order now'];
}

/** A neutral ad card: how the ad reads, not a copy of Facebook's UI. */
export function BoostAdPreview({ creative, businessName }: { creative: BoostCreative; businessName: string }) {
  const { t } = useTranslation();
  const lng = creative.language;
  const media = creative.media ?? [];
  const carousel = creative.format === 'carousel' && media.length > 1;
  const [ctaK, ctaD] = ctaKey(creative.call_to_action);
  return (
    <Paper variant="outlined" data-testid="boost-ad-preview" sx={{ borderRadius: 3, overflow: 'hidden', maxWidth: 420 }}>
      <Stack direction="row" spacing={1} alignItems="center" sx={{ p: 1.25 }}>
        <Box sx={{ width: 32, height: 32, borderRadius: '50%', bgcolor: 'primary.main', color: '#fff', display: 'grid', placeItems: 'center', fontWeight: 700 }}>R</Box>
        <Box sx={{ minWidth: 0 }}>
          <Typography variant="body2" fontWeight={600} noWrap>
            {t('business.boosts.ad.onRendasua', '{{name}} on Rendasua', { name: businessName, lng })}
          </Typography>
          <Typography variant="caption" color="text.secondary">{t('business.boosts.ad.sponsored', 'Sponsored', { lng })}</Typography>
        </Box>
      </Stack>
      <Typography variant="body2" sx={{ px: 1.25, pb: 1, whiteSpace: 'pre-line' }}>{creative.primary_text}</Typography>
      {carousel ? (
        <Stack direction="row" spacing={1} sx={{ px: 1.25, overflowX: 'auto', pb: 0.5 }}>
          {media.map((m, i) => (
            <Paper key={(m.inventory_id ?? '') + i} variant="outlined" sx={{ flex: '0 0 180px', borderRadius: 2, overflow: 'hidden' }}>
              <Box component="img" src={m.image_url} alt={m.item_name ?? ''} sx={{ width: '100%', height: 140, objectFit: 'cover', display: 'block' }} />
              {m.item_name ? <Typography variant="caption" sx={{ p: 0.75, display: 'block' }} noWrap>{m.item_name}</Typography> : null}
            </Paper>
          ))}
        </Stack>
      ) : media[0] ? (
        <Box component="img" src={media[0].image_url} alt={media[0].item_name ?? ''} sx={{ width: '100%', height: 220, objectFit: 'cover', display: 'block' }} />
      ) : null}
      <Stack direction="row" alignItems="center" spacing={1} sx={{ p: 1.25, mt: 1, bgcolor: 'action.hover' }}>
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <Typography variant="caption" color="text.secondary">RENDASUA.COM</Typography>
          <Typography variant="body2" fontWeight={600} noWrap>{creative.headline}</Typography>
        </Box>
        <Box sx={{ bgcolor: 'primary.main', color: '#fff', borderRadius: 1.5, px: 1.5, py: 0.75, fontSize: 12, fontWeight: 600, whiteSpace: 'nowrap' }}>
          {t(ctaK, ctaD, { lng })}
        </Box>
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

export function BoostDailyBars({ daily, language }: { daily: BoostDailyStat[]; language: string }) {
  const rows = daily.slice(-14);
  const max = Math.max(1, ...rows.map((d) => Number(d.clicks) || 0));
  return (
    <Stack direction="row" alignItems="flex-end" spacing={0.5} sx={{ height: 120, pt: 0.5 }} data-testid="boost-daily-bars">
      {rows.map((d, i) => {
        const v = Number(d.clicks) || 0;
        return (
          <Stack key={d.snapshot_date} alignItems="center" justifyContent="flex-end" spacing={0.25} sx={{ flex: 1, height: '100%' }}>
            <Typography variant="caption" color="text.secondary" sx={{ fontSize: 10 }}>{v}</Typography>
            <Box sx={{ width: '70%', height: Math.max(3, (v / max) * 76), borderRadius: 1, bgcolor: 'primary.main', opacity: i === rows.length - 1 ? 1 : 0.5 }} />
            <Typography variant="caption" color="text.secondary" sx={{ fontSize: 10 }}>
              {new Date(d.snapshot_date + 'T12:00:00Z').toLocaleDateString(language, { day: 'numeric', timeZone: 'UTC' })}
            </Typography>
          </Stack>
        );
      })}
    </Stack>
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
