import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  Container,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Paper,
  Stack,
  Typography,
} from '@mui/material';
import React, { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useSearchParams } from 'react-router-dom';
import SEOHead from '../seo/SEOHead';
import PhoneInput from '../common/PhoneInput';
import { useUserProfileContext } from '../../contexts/UserProfileContext';
import { pickMobileMoneyDefaultCountry } from '../../utils/mobileMoneyCountry';
import { BoostAreaSelector } from '../business/boosts/BoostAreaSelector';
import { BoostUnavailable } from '../business/boosts/BoostUnavailable';
import { eligibilityFromBoostError } from '../../utils/boostEligibility';
import { getCountryStateCity } from '../../utils/countryStateCityLoader';
import {
  BoostCatalogAdPreview,
  BoostChoiceCard,
  BoostOnBehalfBanner,
  BoostTotalRow,
} from '../business/boosts/BoostParts';
import { boostLocationIsEmpty, resolveBoostLocationSelection } from '../../utils/boostLocationChoice';
import {
  boostErrorMessage,
  boostErrorStatus,
  boostTargetLocations,
  invalidateBoost,
  locationCanBoost,
  storeBoost,
  storeBoostEligibility,
  useBoost,
  useBoostEligibility,
  useBoostApi,
  useBoostCatalogPreview,
  useBoostPackages,
  useBoostTarget,
} from '../../hooks/useBusinessBoosts';
import {
  BOOST_DEFAULT_RADIUS_KM,
  boostIsCityTarget,
  normalizeBoostCountryCode,
  normalizeCitySearch,
  uniqueSortedCityNames,
  type BoostTargetMode,
  boostCanCancel,
  boostCancelNeedsMomoNote,
  boostOnBehalfBusinessId,
  boostScopeBusinessId,
  boostScopedPath,
  formatBoostMoney,
} from '../../utils/businessBoosts';

type Step = 'package' | 'area' | 'preview' | 'pay';
const NEW_STEPS: Step[] = ['package', 'area', 'preview', 'pay'];
/** Ads are written by Meta from the catalog in both languages; the draft keeps both. */
const BOOST_LANGUAGES = ['fr', 'en'];

/**
 * New boost, in short steps: package → area → preview (the business's products as the ad
 * carousel) → pay. The draft is created when the business leaves the area step. ?boost=<id>
 * resumes a draft at the preview (or ?step=pay); &mode=fix shows the ad after a rejection and
 * sends it back for review (the business fixes its products, not ad text).
 */
const BusinessBoostCreatePage: React.FC = () => {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const resumeId = params.get('boost');
  const fixMode = params.get('mode') === 'fix';
  // Set when a superuser boosts another business (/admin/boosts → Boost a business).
  const routeBusinessId = boostScopeBusinessId(params.get('businessId'));
  const { profile, loading: profileLoading } = useUserProfileContext();
  const api = useBoostApi();

  const [boostId, setBoostId] = useState<string | null>(resumeId);
  const [step, setStep] = useState<Step>(resumeId ? (params.get('step') === 'pay' && !fixMode ? 'pay' : 'preview') : 'package');
  const boostQ = useBoost(boostId);
  const boost = boostQ.data;
  // A resumed draft opened without ?businessId= (e.g. back from Stripe Checkout) is on behalf when it
  // belongs to a business that is not the caller's own. Unknown until the boost and profile load.
  const scopeKnown = !!routeBusinessId || !resumeId || (!!boost && !profileLoading);
  const forBusinessId = routeBusinessId ?? (scopeKnown && resumeId ? boostOnBehalfBusinessId(null, boost?.business_id, profile?.business?.id) : null);
  const onBehalf = !!forBusinessId;
  // Stores to promote, for the own business and for another business (superuser), from
  // GET /business-boosts/target: one request that also says which stores have active items
  // and whether the business can boost. Packages and products load only when it can.
  const target = useBoostTarget(forBusinessId, scopeKnown, true);
  const eligibilityQ = useBoostEligibility(forBusinessId, 'passive');
  const eligibility = scopeKnown ? (eligibilityQ.data ?? target.data?.eligibility ?? null) : null;
  const canPromote = eligibility?.eligible === true;
  const packages = useBoostPackages(scopeKnown && canPromote, forBusinessId);
  const previewQ = useBoostCatalogPreview(step === 'preview' && scopeKnown && canPromote, forBusinessId);

  const [locationId, setLocationId] = useState<string | null>(params.get('location'));
  const [packageId, setPackageId] = useState<string | null>(null);
  const [targetMode, setTargetMode] = useState<BoostTargetMode>('area');
  const [radius, setRadius] = useState<number>(BOOST_DEFAULT_RADIUS_KM);
  const [selectedCity, setSelectedCity] = useState<string | null>(null);
  const [countryCities, setCountryCities] = useState<string[]>([]);
  const [citiesLoading, setCitiesLoading] = useState(false);
  const [draftKey, setDraftKey] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [payMethod, setPayMethod] = useState<'rail' | 'wallet'>('rail');
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [momoPhone, setMomoPhone] = useState(profile?.phone_number || '');

  const rows = useMemo(() => boostTargetLocations(target.data), [target.data]);
  const locationsLoading = target.loading;
  const selection = useMemo(
    () => resolveBoostLocationSelection(rows, target.data ? target.data.default_location_id : undefined),
    [rows, target.data]
  );
  const noneAdvertisable = selection.noneAdvertisable;
  const location =
    rows.find((l) => l.id === (boost?.business_location_id ?? locationId)) ??
    rows.find((l) => l.id === selection.defaultId) ??
    (rows.length === 1 ? rows[0] : null);
  useEffect(() => {
    if (!locationId && selection.defaultId) setLocationId(selection.defaultId);
  }, [locationId, selection.defaultId]);
  // A route param or a resumed draft can point at a store with no active items: fall back to the default.
  useEffect(() => {
    if (resumeId || !locationId || !selection.defaultId) return;
    const chosen = rows.find((l) => l.id === locationId);
    if (!chosen || boostLocationIsEmpty(chosen)) setLocationId(selection.defaultId);
  }, [resumeId, locationId, rows, selection.defaultId]);
  const locationEmpty = !resumeId && boostLocationIsEmpty(location);
  const noActiveItemsLabel = t('business.boosts.create.noActiveItems', 'No active items');
  const pkgs = useMemo(() => packages.data ?? [], [packages.data]);
  useEffect(() => {
    if (!packageId && pkgs.length > 0) setPackageId((pkgs.find((p) => p.package_id === 'boost_7d') ?? pkgs[0]).package_id);
  }, [packageId, pkgs]);
  const pkg = pkgs.find((p) => p.package_id === (boost?.package_id ?? packageId)) ?? null;
  const pkgName = (p: { name_en: string; name_fr: string } | null) => (p ? (lang.startsWith('fr') ? p.name_fr : p.name_en) : '');

  const products = previewQ.data?.products ?? [];
  const businessName = (onBehalf ? target.data?.name || location?.name || '' : profile?.business?.name || location?.name || '').trim();
  const bannerName = (target.data?.name || '').trim();
  const detailPath = (id: string) => boostScopedPath('/business/boosts/' + id, forBusinessId);

  const currency = boost?.currency ?? pkg?.currency ?? 'XAF';
  const quoteTotal = boost ? boost.total_amount : pkg ? pkg.total_amount : null;
  const money = (v: number | string) => formatBoostMoney(v, currency, lang);
  const merchantCountry = useMemo(
    () =>
      normalizeBoostCountryCode(location?.address?.country) ??
      normalizeBoostCountryCode(rows.find((l) => l.is_primary)?.address?.country) ??
      normalizeBoostCountryCode(profile?.addresses?.[0]?.country),
    [location, rows, profile]
  );

  useEffect(() => {
    if (step !== 'area' || targetMode !== 'city' || !merchantCountry) return;
    let cancelled = false;
    setCitiesLoading(true);
    getCountryStateCity()
      .then((m) => {
        if (cancelled) return;
        const list = uniqueSortedCityNames(m.City.getCitiesOfCountry(merchantCountry) ?? []);
        setCountryCities(list);
        setSelectedCity((prev) => {
          if (prev && list.includes(prev)) return prev;
          const storeCity = location?.address?.city?.trim();
          if (storeCity) {
            const key = normalizeCitySearch(storeCity);
            const match = list.find((c) => normalizeCitySearch(c) === key);
            if (match) return match;
          }
          return null;
        });
      })
      .catch(() => {
        if (!cancelled) setCountryCities([]);
      })
      .finally(() => {
        if (!cancelled) setCitiesLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [step, targetMode, merchantCountry, location?.address?.city]);

  const isCitySummary = boost ? boostIsCityTarget(boost) : targetMode === 'city' && !!selectedCity;
  const summaryCity = boost?.target_city ?? selectedCity ?? '';
  const radiusKm = boost?.target_radius_km ?? radius;
  const genericError = t('business.boosts.error', 'Something went wrong. Please try again.');

  const inputKey = useMemo(
    () => JSON.stringify([locationId, packageId, targetMode, targetMode === 'city' ? selectedCity : radius]),
    [locationId, packageId, targetMode, selectedCity, radius]
  );
  const steps: Step[] = resumeId ? (fixMode ? ['preview'] : ['preview', 'pay']) : NEW_STEPS;
  const stepIndex = steps.indexOf(step);

  const run = async (key: string, fn: () => Promise<void>) => {
    setError(null);
    setBusy(key);
    try {
      await fn();
    } catch (e) {
      const blocked = eligibilityFromBoostError(e);
      if (blocked) storeBoostEligibility(blocked, forBusinessId);
      setError(boostErrorMessage(e, genericError));
    } finally {
      setBusy(null);
    }
  };

  const createDraft = () =>
    run('write', async () => {
      if (!api || !location || !packageId) return;
      if (boostId && draftKey === inputKey) {
        setStep('preview');
        return;
      }
      const created = await api.create({
        ...(forBusinessId ? { businessId: forBusinessId } : {}),
        businessLocationId: location.id,
        packageId,
        languages: BOOST_LANGUAGES,
        targetMode,
        ...(targetMode === 'city' ? { targetCity: selectedCity ?? undefined } : { targetRadiusKm: radius }),
      });
      storeBoost(created);
      setDraftKey(inputKey);
      setBoostId(created.id);
      setStep('preview');
    });

  const fromPreview = () =>
    run('next', async () => {
      if (!api || !boostId) return;
      if (fixMode) {
        await api.resubmit(boostId);
        invalidateBoost(boostId);
        navigate(detailPath(boostId), { replace: true });
        return;
      }
      setStep('pay');
    });

  const pay = () =>
    run('pay', async () => {
      if (!api || !boostId) return;
      // Web keeps Stripe Checkout (same as web orders).
      let result;
      try {
        result = await api.pay(boostId, {
          method: payMethod,
          phone_number: payMethod === 'rail' && currency === 'XAF' ? momoPhone || undefined : undefined,
          stripe_payment_method: 'checkout',
        });
      } catch (e) {
        if (boostErrorStatus(e) === 409) {
          setError(t('business.boosts.pay.processing', 'Your card payment is still processing. Please wait a moment.'));
          return;
        }
        throw e;
      }
      invalidateBoost(boostId);
      if (result?.payment_rail === 'stripe' && result.paymentUrl && !result.already_paid) {
        window.location.href = result.paymentUrl;
        return;
      }
      navigate(detailPath(boostId), { replace: true });
    });

  // Drafts are resumed in this flow (My boosts opens a draft here), so cancelling is offered here too.
  const canCancel = !!boostId && !!boost && boostCanCancel(boost.status) && !fixMode;
  const doCancel = async () => {
    if (!api || !boostId) return;
    setConfirmCancel(false);
    setError(null);
    setCancelling(true);
    try {
      await api.cancel(boostId);
      invalidateBoost(boostId);
      navigate(detailPath(boostId), { replace: true, state: { cancelled: true } });
    } catch (e) {
      const status = boostErrorStatus(e);
      if (status === 409) {
        setError(t('business.boosts.pay.processing', 'Your card payment is still processing. Please wait a moment.'));
      } else if (status === 400) {
        // Already paid (or no longer cancellable): show where the boost is now.
        invalidateBoost(boostId);
        navigate(detailPath(boostId), { replace: true });
      } else {
        setError(boostErrorMessage(e, genericError));
      }
    } finally {
      setCancelling(false);
    }
  };
  const momoCancelNote = boost && boostCancelNeedsMomoNote(boost);

  const targetPending = !target.data && !target.error;
  const loading = !scopeKnown || targetPending || (resumeId ? boostQ.loading : canPromote && (packages.loading || locationsLoading)) || (onBehalf && target.loading && !target.data);
  const canBoostLocation = locationCanBoost(location);
  let primary: { label: string; onClick: () => void; disabled?: boolean; testId: string } | null = null;
  let body: React.ReactNode = null;

  if (step === 'package') {
    body = (
      <>
        <Typography variant="h5" component="h1">{t('business.boosts.create.package.title', 'Choose a package')}</Typography>
        <Typography color="text.secondary">{t('business.boosts.create.package.subtitle', 'Pick a budget package. Your ad runs until its budget is spent.')}</Typography>
        {rows.length > 1 ? (
          <Box>
            <Typography variant="body2" color="text.secondary" sx={{ mb: 0.75 }}>{t('business.boosts.create.store', 'Store to promote')}</Typography>
            <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap">
              {rows.map((l) => {
                const empty = boostLocationIsEmpty(l);
                const selected = !empty && l.id === location?.id;
                return (
                  <Chip
                    key={l.id}
                    data-testid={'boost-store-' + l.id}
                    label={empty ? l.name + ' · ' + noActiveItemsLabel : l.name}
                    disabled={empty}
                    color={selected ? 'primary' : 'default'}
                    variant={selected ? 'filled' : 'outlined'}
                    onClick={() => setLocationId(l.id)}
                  />
                );
              })}
            </Stack>
            {rows.some((l) => boostLocationIsEmpty(l)) && !noneAdvertisable ? (
              <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.75 }} data-testid="boost-store-empty-hint">
                {t('business.boosts.create.storeEmptyHint', 'A store with no active items can’t be boosted. Add items to it first.')}
              </Typography>
            ) : null}
          </Box>
        ) : null}
        {noneAdvertisable ? (
          <Alert severity="info" data-testid="boost-no-active-items">
            <Typography fontWeight={600}>{t('business.boosts.create.noActiveItemsTitle', 'Add active items to boost your store')}</Typography>
            {t('business.boosts.create.noActiveItemsBody', 'None of your stores has active items right now. Add items or restock them, then come back to create your ad.')}
          </Alert>
        ) : null}
        {pkgs.map((p) => (
          <BoostChoiceCard key={p.package_id} testId={'boost-package-' + p.package_id} selected={p.package_id === packageId} title={pkgName(p) + ' · ' + money(p.total_amount)} hint={t('business.boosts.create.package.paceHint', 'Est. {{count}} days · Runs until budget is spent', { count: p.duration_days })} onSelect={() => setPackageId(p.package_id)} />
        ))}
      </>
    );
    primary = { label: t('business.boosts.create.continue', 'Continue'), onClick: () => setStep('area'), disabled: !packageId || !location || locationEmpty || noneAdvertisable, testId: 'boost-next' };
  } else if (step === 'area') {
    const canContinueArea = targetMode === 'city' ? !!merchantCountry && !!selectedCity : canBoostLocation;
    body = (
      <>
        <Typography variant="h5" component="h1">{t('business.boosts.create.area.title', 'Where your ad shows')}</Typography>
        <BoostAreaSelector
          mode={targetMode}
          onModeChange={setTargetMode}
          locationName={location?.name ?? ''}
          locationCity={location?.address?.city}
          radius={radius}
          onRadiusChange={setRadius}
          canBoostLocation={canBoostLocation}
          countryCode={merchantCountry}
          cities={countryCities}
          citiesLoading={citiesLoading}
          selectedCity={selectedCity}
          onCityChange={setSelectedCity}
        />
        {busy === 'write' ? (
          <Stack direction="row" spacing={1} alignItems="center">
            <CircularProgress size={18} />
            <Typography color="text.secondary">{t('business.boosts.create.preparing', 'Preparing your ad…')}</Typography>
          </Stack>
        ) : null}
      </>
    );
    primary = { label: t('business.boosts.create.seeAd', 'See my ad'), onClick: () => void createDraft(), disabled: !canContinueArea || !!busy || locationEmpty || noneAdvertisable, testId: 'boost-create-ad' };
  } else if (step === 'preview') {
    const empty = !previewQ.loading && !previewQ.error && products.length === 0;
    body = (
      <>
        <Typography variant="h5" component="h1">{t('business.boosts.create.preview.title', 'Preview your ad')}</Typography>
        <Typography>{t('business.boosts.create.preview.catalogIntro', 'Your ad shows your products in a carousel that people can swipe.')}</Typography>
        {previewQ.loading && products.length === 0 ? (
          <Stack direction="row" spacing={1} alignItems="center">
            <CircularProgress size={18} />
            <Typography color="text.secondary">{t('business.boosts.create.preview.loading', 'Loading your products…')}</Typography>
          </Stack>
        ) : null}
        {products.length > 0 ? <BoostCatalogAdPreview products={products} businessName={businessName} /> : null}
        {empty ? (
          <Alert severity="info" data-testid="boost-no-products">
            <Typography fontWeight={600}>{t('business.boosts.create.preview.emptyTitle', 'Add products to boost')}</Typography>
            {t('business.boosts.create.preview.emptyBody', 'Your ad shows your products. Add at least one product with a photo, then come back.')}
          </Alert>
        ) : null}
        {products.length > 0 ? (
          <Typography variant="caption" color="text.secondary">
            {t('business.boosts.create.preview.catalogHint', 'Facebook and Instagram choose which of your products to show. Tapping one opens it in the Rendasua app, or on rendasua.com.')}
          </Typography>
        ) : null}
        {fixMode && boost?.rejection_reason ? (
          <Alert severity="error" icon={false} data-testid="boost-fix-reason">
            <Typography variant="caption" fontWeight={600} display="block">{t('business.boosts.rejected.reason', 'Reason')}</Typography>
            {boost.rejection_reason}
          </Alert>
        ) : null}
        {fixMode && products.length > 0 ? (
          <Typography variant="caption" color="text.secondary">
            {t('business.boosts.create.preview.fixHint', 'Fix the products named in the review reason (photos, names, descriptions), then send the ad for review again.')}
          </Typography>
        ) : null}
      </>
    );
    primary = {
      label: fixMode ? t('business.boosts.create.resubmit', 'Send for review again') : t('business.boosts.create.continueToPay', 'Continue to payment'),
      onClick: () => void fromPreview(),
      disabled: products.length === 0 || !!busy,
      testId: 'boost-preview-next',
    };
  } else {
    body = (
      <>
        <Typography variant="h5" component="h1">{t('business.boosts.create.pay.title', 'Review and pay')}</Typography>
        <Paper variant="outlined" sx={{ p: 2, borderRadius: 3 }}>
          <Typography fontWeight={600} sx={{ mb: 1 }}>
            {isCitySummary
              ? t('business.boosts.create.pay.summaryCity', '{{package}} · Whole city ({{city}})', { package: pkgName(pkg), city: summaryCity })
              : t('business.boosts.create.pay.summary', '{{package}} · {{km}} km around {{name}}', { package: pkgName(pkg), km: radiusKm, name: location?.name ?? '' })}
          </Typography>
          {quoteTotal != null ? <BoostTotalRow total={quoteTotal} currency={currency} /> : null}
        </Paper>
        <Typography variant="body2" color="text.secondary">{t('business.boosts.create.pay.with', 'Pay with')}</Typography>
        <BoostChoiceCard
          testId="boost-pay-rail"
          selected={payMethod === 'rail'}
          title={currency === 'XAF' ? t('business.boosts.create.pay.momo', 'Mobile Money') : t('business.boosts.create.pay.card', 'Card')}
          hint={currency === 'XAF' ? undefined : t('business.boosts.create.pay.cardHint', 'You’ll pay on a secure Stripe page.')}
          onSelect={() => setPayMethod('rail')}
        />
        {payMethod === 'rail' && currency === 'XAF' ? (
          <PhoneInput
            value={momoPhone}
            onChange={(v) => setMomoPhone(v || '')}
            label={t('business.boosts.create.pay.momoPhone', 'Mobile Money number')}
            defaultCountry={pickMobileMoneyDefaultCountry(profile?.country, ['CM', 'GA'])}
            onlyCountries={['CM', 'GA']}
            fullWidth
          />
        ) : null}
        <BoostChoiceCard
          testId="boost-pay-wallet"
          selected={payMethod === 'wallet'}
          title={
            onBehalf
              ? t('business.boosts.create.pay.walletBusiness', 'Business Rendasua wallet')
              : t('business.boosts.create.pay.wallet', 'Rendasua wallet')
          }
          hint={
            onBehalf
              ? bannerName
                ? t('business.boosts.create.pay.walletBusinessHint', 'Paid from the Rendasua wallet of {{business}}.', { business: bannerName })
                : t('business.boosts.create.pay.walletBusinessHintNoName', 'Paid from the business’s Rendasua wallet.')
              : t('business.boosts.create.pay.walletHint', 'Paid from your Rendasua balance.')
          }
          onSelect={() => setPayMethod('wallet')}
        />
      </>
    );
    primary = {
      label: t('business.boosts.create.pay.payAmount', 'Pay {{amount}}', { amount: quoteTotal != null ? money(quoteTotal) : '' }),
      onClick: () => void pay(),
      disabled: !!busy || (payMethod === 'rail' && currency === 'XAF' && !momoPhone),
      testId: 'boost-pay',
    };
  }

  return (
    <Container maxWidth="sm" sx={{ mt: 3, mb: 4 }}>
      <SEOHead title={fixMode ? t('business.boosts.nav.fix', 'Fix your ad') : t('business.boosts.nav.create', 'New boost')} description={t('business.boosts.home.body', 'Show your store to more people nearby on Facebook.')} />
      <Button
        startIcon={<ArrowBackIcon />}
        disabled={!!busy}
        onClick={() => {
          setError(null);
          if (stepIndex > 0) setStep(steps[stepIndex - 1]);
          else navigate(-1);
        }}
        sx={{ mb: 1 }}
      >
        {t('business.boosts.create.back', 'Back')}
      </Button>
      {loading ? (
        <Box sx={{ display: 'flex', justifyContent: 'center', py: 4 }}><CircularProgress /></Box>
      ) : !canPromote ? (
        <>
          {onBehalf ? <BoostOnBehalfBanner businessName={bannerName} /> : null}
          <BoostUnavailable
            eligibility={target.error && !target.data ? null : eligibility}
            onBehalf={onBehalf}
            showBack={false}
            onRetry={() => void target.reload({ force: true })}
          >
            {boostId ? (
              <Button variant="outlined" data-testid="boost-unavailable-existing" onClick={() => navigate(boostScopedPath('/business/boosts/' + boostId, forBusinessId), { replace: true })}>
                {t('business.boosts.list.viewExisting', 'View this boost')}
              </Button>
            ) : null}
          </BoostUnavailable>
        </>
      ) : (
        <Stack spacing={2}>
          {onBehalf ? <BoostOnBehalfBanner businessName={bannerName} /> : null}
          {steps.length > 1 ? (
            <Typography variant="caption" color="text.secondary" data-testid="boost-step">
              {t('business.boosts.create.stepOf', 'Step {{n}} of {{total}}', { n: stepIndex + 1, total: steps.length })}
            </Typography>
          ) : null}
          {body}
          {error ? <Alert severity="error" data-testid="boost-error">{error}</Alert> : null}
          {primary ? (
            <Button variant="contained" size="large" data-testid={primary.testId} disabled={primary.disabled} onClick={primary.onClick}>
              {busy && busy !== 'edit' && busy !== 'regen' ? <CircularProgress size={22} color="inherit" /> : primary.label}
            </Button>
          ) : null}
          {canCancel ? (
            <Button color="error" data-testid="boost-cancel" disabled={!!busy || cancelling} onClick={() => setConfirmCancel(true)}>
              {cancelling ? <CircularProgress size={22} color="inherit" /> : t('business.boosts.cancel.action', 'Cancel boost')}
            </Button>
          ) : null}
        </Stack>
      )}
      <Dialog open={confirmCancel} onClose={() => setConfirmCancel(false)} data-testid="boost-cancel-dialog">
        <DialogTitle>{t('business.boosts.cancel.action', 'Cancel boost')}</DialogTitle>
        <DialogContent>
          <Typography>
            {t('business.boosts.cancel.confirm', "Cancel this boost? You haven't been charged.")}
            {momoCancelNote
              ? ' ' +
                t(
                  'business.boosts.cancel.momoNote',
                  'If you already approved the Mobile Money payment, it will be credited to your Rendasua wallet.'
                )
              : ''}
          </Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setConfirmCancel(false)}>{t('business.boosts.cancel.keep', 'Keep boost')}</Button>
          <Button color="error" variant="contained" data-testid="boost-cancel-confirm" onClick={() => void doCancel()}>
            {t('business.boosts.cancel.action', 'Cancel boost')}
          </Button>
        </DialogActions>
      </Dialog>
    </Container>
  );
};

export default BusinessBoostCreatePage;
