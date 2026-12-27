import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import { Alert, Box, Button, CircularProgress, Container, Paper, Stack, Typography } from '@mui/material';
import React, { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useSearchParams } from 'react-router-dom';
import SEOHead from '../seo/SEOHead';
import { BoostOnBehalfBanner, BoostProgress, BoostStatusPill } from '../business/boosts/BoostParts';
import { useBoostEligibility, useBoostList, useBoostPackages, useBoostTarget, type BusinessBoost } from '../../hooks/useBusinessBoosts';
import { BoostUnavailable } from '../business/boosts/BoostUnavailable';
import {
  boostOffersUnspentChoice,
  boostScopeBusinessId,
  boostScopedPath,
  boostSpentPercent,
  boostStage,
  formatBoostMoney,
} from '../../utils/businessBoosts';

export function boostPackageName(
  boost: Pick<BusinessBoost, 'package_id'>,
  packages: Array<{ package_id: string; name_en: string; name_fr: string }> | null,
  language: string,
  fallback: string
): string {
  const p = packages?.find((x) => x.package_id === boost.package_id);
  if (p) return language.startsWith('fr') ? p.name_fr : p.name_en;
  return fallback;
}

const BoostRow: React.FC<{ boost: BusinessBoost; packageName: string; onOpen: () => void }> = ({ boost, packageName, onOpen }) => {
  const { t, i18n } = useTranslation();
  const stage = boostStage(boost.status);
  const date = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString(i18n.language, { day: 'numeric', month: 'short' }) : '');
  let hint = '';
  if (stage === 'draft') hint = t('business.boosts.list.draftHint', 'Not paid yet. Tap to continue.');
  else if (stage === 'awaiting_payment') hint = t('business.boosts.list.awaitingHint', 'Waiting for your payment');
  else if (stage === 'rendasua_review' || stage === 'meta_review')
    hint = t('business.boosts.list.reviewHint', 'Paid {{date}} · usually within 24 hours', { date: date(boost.paid_at) });
  else if (stage === 'rejected') hint = t('business.boosts.list.rejectedHint', 'Needs a fix, or get a full refund');
  else if (stage === 'refunded')
    hint = t('business.boosts.list.refundedHint', '{{amount}} refunded to your wallet', {
      amount: formatBoostMoney(boost.refund_amount ?? 0, boost.currency, i18n.language),
    });
  else if (stage === 'completed')
    hint = boostOffersUnspentChoice(boost)
      ? t('business.boosts.list.unspentHint', 'Budget left: choose what to do')
      : t('business.boosts.list.ranHint', '{{start}} – {{end}}', { start: date(boost.starts_at ?? boost.activated_at), end: date(boost.ends_at) });
  const showProgress = stage === 'live' || stage === 'paused';
  const spent = boostSpentPercent(boost.meta_spend_to_date_cad, boost.meta_spend_cad);
  return (
    <Paper
      variant="outlined"
      data-testid={'boost-row-' + boost.id}
      role="button"
      tabIndex={0}
      onClick={onOpen}
      onKeyDown={(e: React.KeyboardEvent) => {
        if (e.key === 'Enter') onOpen();
      }}
      sx={{ p: 2, borderRadius: 3, cursor: 'pointer', '&:hover': { borderColor: 'primary.main' } }}
    >
      <Stack direction="row" justifyContent="space-between" alignItems="center" spacing={1}>
        <Typography fontWeight={600} noWrap>{packageName}</Typography>
        <BoostStatusPill stage={stage} />
      </Stack>
      {showProgress ? (
        <Stack spacing={0.75} sx={{ mt: 0.75 }}>
          <BoostProgress percent={spent} />
          <Typography variant="body2" color="text.secondary">
            {stage === 'paused'
              ? t('business.boosts.list.pausedSpent', '{{percent}}% of ad budget spent · Paused', { percent: spent })
              : t('business.boosts.list.spent', '{{percent}}% of ad budget spent', { percent: spent })}
          </Typography>
        </Stack>
      ) : hint ? (
        <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>{hint}</Typography>
      ) : null}
    </Paper>
  );
};

/** My boosts: every boost with its status; a click opens its page. */
const BusinessBoostsPage: React.FC = () => {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  // Set when a superuser opens another business's boosts.
  const forBusinessId = boostScopeBusinessId(params.get('businessId'));
  const target = useBoostTarget(forBusinessId);
  const list = useBoostList(forBusinessId);
  const eligibilityQ = useBoostEligibility(forBusinessId, list.data && !list.refreshing ? 'missing' : 'passive');
  const eligibility = eligibilityQ.data;
  const canPromote = eligibility?.eligible === true;
  const packages = useBoostPackages(canPromote, forBusinessId);
  const reload = list.reload;

  useEffect(() => {
    void reload();
  }, [reload]);

  const rows = list.data ?? [];
  return (
    <Container maxWidth="sm" sx={{ mt: 3, mb: 4 }}>
      <SEOHead title={t('business.boosts.nav.list', 'My boosts')} description={t('business.boosts.home.body', 'Show your store to more people nearby on Facebook.')} />
      <Button startIcon={<ArrowBackIcon />} onClick={() => navigate(forBusinessId ? '/admin/boosts' : '/dashboard')} sx={{ mb: 1 }}>
        {forBusinessId
          ? t('admin.boostBusiness.backToReview', 'Back to boost review')
          : t('business.dashboard.backToDashboard', 'Back to dashboard')}
      </Button>
      {forBusinessId ? (
        <Box sx={{ mb: 2 }}>
          <BoostOnBehalfBanner businessName={(target.data?.name || '').trim()} />
        </Box>
      ) : null}
      <Stack direction="row" alignItems="center" justifyContent="space-between" sx={{ mb: 2 }}>
        <Typography variant="h4" component="h1">
          {forBusinessId ? t('business.boosts.onBehalf.listTitle', 'Boosts') : t('business.boosts.nav.list', 'My boosts')}
        </Typography>
        {canPromote ? (
          <Button variant="contained" data-testid="boost-list-new" onClick={() => navigate(boostScopedPath('/business/boosts/new', forBusinessId))}>
            {t('business.boosts.list.new', 'New boost')}
          </Button>
        ) : null}
      </Stack>
      {(list.loading && rows.length === 0) || (!eligibility && !list.error && !eligibilityQ.error) ? (
        <Box sx={{ display: 'flex', justifyContent: 'center', py: 4 }}><CircularProgress /></Box>
      ) : list.error && rows.length === 0 ? (
        <Alert severity="error">{t('business.boosts.error', 'Something went wrong. Please try again.')}</Alert>
      ) : !canPromote && rows.length === 0 ? (
        <BoostUnavailable
          eligibility={eligibility}
          onBehalf={!!forBusinessId}
          showBack={false}
          onRetry={() => void reload({ force: true })}
        />
      ) : rows.length === 0 ? (
        <Typography color="text.secondary">{t('business.boosts.list.empty', 'No boosts yet. A boost shows your store in a Facebook ad to people nearby.')}</Typography>
      ) : (
        <Stack spacing={1.5} data-testid="boost-list">
          {!canPromote ? (
            <BoostUnavailable
              eligibility={eligibility}
              onBehalf={!!forBusinessId}
              showHistory
              showBack={false}
              onRetry={() => void reload({ force: true })}
            />
          ) : null}
          {rows.map((b) => (
            <BoostRow
              key={b.id}
              boost={b}
              packageName={boostPackageName(b, packages.data, i18n.language, t('business.boosts.list.daysName', '{{count}} days', { count: b.duration_days }))}
              onOpen={() =>
                navigate(
                  b.status === 'draft'
                    ? boostScopedPath('/business/boosts/new', forBusinessId, { boost: b.id })
                    : boostScopedPath('/business/boosts/' + b.id, forBusinessId)
                )
              }
            />
          ))}
        </Stack>
      )}
    </Container>
  );
};

export default BusinessBoostsPage;
