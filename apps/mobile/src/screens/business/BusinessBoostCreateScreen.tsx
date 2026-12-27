import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { ActivityIndicator, Button, Text } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { CountryCode } from 'libphonenumber-js';
import { useTheme } from '../../contexts/ThemeContext';
import { fontFamily } from '../../theme/fonts';
import { useProfileMe } from '../../hooks/useProfileMe';
import PhoneNumberInput from '../../components/PhoneNumberInput';
import { nationalDigitsToE164, seedPhoneInputFromE164 } from '../../utils/phoneLoginUsername';
import { pickMobileMoneyDefaultCountry } from '../../utils/placeOrderPhoneValidation';
import type { BusinessRootStackParamList } from '../../navigation/types';
import { businessBoostsApi } from '../../services/businessBoostsApi';
import { boostLocationIsEmpty, resolveBoostLocationSelection } from '../../utils/boostLocationChoice';
import {
  boostTargetLocations,
  invalidateBoost,
  locationCanBoost,
  storeBoost,
  storeBoostEligibility,
  useBoost,
  useBoostEligibility,
  useBoostCatalogPreview,
  useBoostPackages,
  useBoostTarget,
} from '../../hooks/business/useBusinessBoosts';
import {
  BoostCatalogAdPreview,
  BoostChoiceCard,
  BoostOnBehalfBanner,
  BoostTotalRow,
} from '../../components/business/boosts/BoostParts';
import { BoostAreaSelector } from '../../components/business/boosts/BoostAreaSelector';
import { BoostCancelDialog } from '../../components/business/boosts/BoostCancelDialog';
import { BoostUnavailable } from '../../components/business/boosts/BoostUnavailable';
import { eligibilityFromBoostError } from '../../utils/boostEligibility';
import { getCountryStateCity } from '../../utils/countryStateCityLoader';
import { useOrderStripePayment } from '../../hooks/useOrderStripePayment';
import { boostErrorStatus, pollBoostAfterCardPayment } from '../../utils/boostPayment';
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
  formatBoostMoney,
} from '../../utils/businessBoosts';

type Route = RouteProp<BusinessRootStackParamList, 'BusinessBoostCreate'>;
type Nav = NativeStackNavigationProp<BusinessRootStackParamList>;
type Step = 'package' | 'area' | 'preview' | 'pay';
const NEW_STEPS: Step[] = ['package', 'area', 'preview', 'pay'];
/** Ads are written by Meta from the catalog in both languages; the draft keeps both. */
const BOOST_LANGUAGES = ['fr', 'en'];

function errorText(e: unknown, fallback: string): string {
  return e instanceof Error && e.message ? e.message : fallback;
}

function Chip({
  label,
  selected,
  onPress,
  testID,
  disabled = false,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
  testID?: string;
  disabled?: boolean;
}) {
  const { colors } = useTheme();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityState={{ selected, disabled }}
      disabled={disabled}
      onPress={onPress}
      style={[
        styles.chip,
        {
          borderColor: selected ? colors.primary.main : colors.divider,
          backgroundColor: selected ? colors.primaryTint : colors.surface,
          borderWidth: selected ? 2 : 1,
          opacity: disabled ? 0.55 : 1,
        },
      ]}
    >
      <Text style={{ color: disabled ? colors.text.secondary : selected ? colors.primary.main : colors.text.primary, fontFamily: selected ? fontFamily.semibold : fontFamily.regular }}>
        {label}
      </Text>
    </Pressable>
  );
}

/**
 * New boost, in short steps: package → area → preview (the business's products as the ad
 * carousel) → pay. The draft is created when the business leaves the area step. Opening a draft
 * resumes at the preview; mode "fix" shows the ad again after a rejection and sends it back for
 * review instead of paying (the business fixes its products, not ad text).
 */
export default function BusinessBoostCreateScreen() {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const { colors, spacing, borderRadius } = useTheme();
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<Nav>();
  const route = useRoute<Route>();
  const resumeId = route.params?.boostId ?? null;
  const fixMode = route.params?.mode === 'fix';
  // Set when a superuser boosts another business (Admin hub → Boost a business).
  const routeBusinessId = boostScopeBusinessId(route.params?.businessId);
  const routeBusinessName = route.params?.businessName;
  const { me, loading: meLoading } = useProfileMe();

  const [boostId, setBoostId] = useState<string | null>(resumeId);
  const [step, setStep] = useState<Step>(resumeId ? (route.params?.step === 'pay' && !fixMode ? 'pay' : 'preview') : 'package');
  const boostQ = useBoost(boostId);
  const boost = boostQ.data;
  // A resumed draft opened without businessId (e.g. a notification) is on behalf when it belongs to
  // a business that is not the caller's own. Unknown until the boost and profile load.
  const scopeKnown = !!routeBusinessId || !resumeId || (!!boost && !meLoading);
  const forBusinessId = routeBusinessId ?? (scopeKnown && resumeId ? boostOnBehalfBusinessId(null, boost?.business_id, me?.business?.id) : null);
  const onBehalf = !!forBusinessId;
  const scopeParams = forBusinessId ? { businessId: forBusinessId, businessName: routeBusinessName } : {};
  // Stores to promote, for the own business and for another business (superuser), from
  // GET /business-boosts/target: one request that also says which stores have active items
  // and whether the business can boost. Packages and products load only when it can.
  const target = useBoostTarget(forBusinessId, scopeKnown, true);
  const eligibilityQ = useBoostEligibility(forBusinessId, 'passive');
  const eligibility = scopeKnown ? (eligibilityQ.data ?? target.data?.eligibility ?? null) : null;
  const canPromote = eligibility?.eligible === true;
  const packages = useBoostPackages(scopeKnown && canPromote, forBusinessId);
  const previewQ = useBoostCatalogPreview(step === 'preview' && scopeKnown && canPromote, forBusinessId);

  const [locationId, setLocationId] = useState<string | null>(route.params?.locationId ?? null);
  const [packageId, setPackageId] = useState<string | null>(null);
  const [targetMode, setTargetMode] = useState<BoostTargetMode>('area');
  const [radius, setRadius] = useState<number>(BOOST_DEFAULT_RADIUS_KM);
  const [selectedCity, setSelectedCity] = useState<string | null>(null);
  const [countryCities, setCountryCities] = useState<string[]>([]);
  const [citiesLoading, setCitiesLoading] = useState(false);
  const [draftKey, setDraftKey] = useState<string | null>(null);

  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  const { pay: payWithCardSheet } = useOrderStripePayment();
  const [cancelling, setCancelling] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [payMethod, setPayMethod] = useState<'rail' | 'wallet'>('rail');
  const [momoIso, setMomoIso] = useState<CountryCode>(() => pickMobileMoneyDefaultCountry(me?.country));
  const [momoDigits, setMomoDigits] = useState('');

  useEffect(() => {
    if (momoDigits || !me?.phone_number) return;
    const seeded = seedPhoneInputFromE164(me.phone_number, pickMobileMoneyDefaultCountry(me.country));
    setMomoIso(seeded.countryIso);
    setMomoDigits(seeded.nationalDigits);
  }, [me?.phone_number, me?.country, momoDigits]);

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

  const pkgs = packages.data ?? [];
  useEffect(() => {
    if (!packageId && pkgs.length > 0) setPackageId((pkgs.find((p) => p.package_id === 'boost_7d') ?? pkgs[0]).package_id);
  }, [packageId, pkgs]);
  const pkg = pkgs.find((p) => p.package_id === (boost?.package_id ?? packageId)) ?? null;
  const pkgName = (p: { name_en: string; name_fr: string } | null) => (p ? (lang.startsWith('fr') ? p.name_fr : p.name_en) : '');

  const products = previewQ.data?.products ?? [];
  const businessName = (onBehalf ? target.data?.name || routeBusinessName || location?.name || '' : me?.business?.name || location?.name || '').trim();
  const bannerName = (target.data?.name || routeBusinessName || '').trim();

  const currency = boost?.currency ?? pkg?.currency ?? 'XAF';
  const quoteTotal = boost ? boost.total_amount : pkg ? pkg.total_amount : null;
  const money = (v: number | string) => formatBoostMoney(v, currency, lang);
  const merchantCountry = useMemo(
    () =>
      normalizeBoostCountryCode(location?.address?.country) ??
      normalizeBoostCountryCode(rows.find((l) => l.is_primary)?.address?.country) ??
      normalizeBoostCountryCode(me?.country),
    [location, rows, me?.country]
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
  const momoE164 = nationalDigitsToE164(momoIso, momoDigits);

  const inputKey = useMemo(
    () => JSON.stringify([locationId, packageId, targetMode, targetMode === 'city' ? selectedCity : radius]),
    [locationId, packageId, targetMode, selectedCity, radius]
  );

  const steps = resumeId ? (fixMode ? (['preview'] as Step[]) : (['preview', 'pay'] as Step[])) : NEW_STEPS;
  const stepIndex = steps.indexOf(step);

  useEffect(() => {
    navigation.setOptions({
      title: fixMode ? t('business.boosts.nav.fix', 'Fix your ad') : t('business.boosts.nav.create', 'New boost'),
    });
  }, [navigation, fixMode, t]);

  const goBackStep = () => {
    setError(null);
    if (stepIndex > 0) setStep(steps[stepIndex - 1]);
    else navigation.goBack();
  };

  const createDraft = async () => {
    if (!location || !packageId) return;
    setError(null);
    if (boostId && draftKey === inputKey) {
      setStep('preview');
      return;
    }
    setBusy('write');
    try {
      const created = await businessBoostsApi.create({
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
    } catch (e) {
      const blocked = eligibilityFromBoostError(e);
      if (blocked) storeBoostEligibility(blocked, forBusinessId);
      setError(errorText(e, t('business.boosts.error', 'Something went wrong. Please try again.')));
    } finally {
      setBusy(null);
    }
  };

  const fromPreview = async () => {
    if (!boostId) return;
    setError(null);
    setBusy('next');
    try {
      if (fixMode) {
        await businessBoostsApi.resubmit(boostId);
        invalidateBoost(boostId);
        navigation.replace('BusinessBoostDetail', { boostId, ...scopeParams });
        return;
      }
      setStep('pay');
    } catch (e) {
      const blocked = eligibilityFromBoostError(e);
      if (blocked) storeBoostEligibility(blocked, forBusinessId);
      setError(errorText(e, t('business.boosts.error', 'Something went wrong. Please try again.')));
    } finally {
      setBusy(null);
    }
  };

  const goToDetail = () => navigation.replace('BusinessBoostDetail', { boostId: boostId as string, ...scopeParams });

  const pay = async () => {
    if (!boostId) return;
    setError(null);
    setInfo(null);
    setBusy('pay');
    try {
      const card = payMethod === 'rail' && currency !== 'XAF';
      const result = await businessBoostsApi.pay(boostId, {
        method: payMethod,
        phone_number: payMethod === 'rail' && currency === 'XAF' ? momoE164 ?? undefined : undefined,
        // Card: pay in the app with the Stripe PaymentSheet (same flow as orders), never the browser.
        stripe_payment_method: card ? 'payment_sheet' : undefined,
      });
      invalidateBoost(boostId);
      if (card && !result?.already_paid) {
        const clientSecret = result?.payment_intent_client_secret;
        if (!clientSecret) {
          setError(t('business.boosts.create.pay.cardStartFailed', 'Card payment could not be started. Please try again.'));
          return;
        }
        // No transactionId: the boost itself is polled below, not the Stripe transaction status.
        const outcome = await payWithCardSheet({ clientSecret });
        if (outcome.status === 'cancelled') {
          // Dismissed: stay on the pay step so the business can tap Pay again right away.
          setInfo(t('business.boosts.create.pay.cardCancelled', 'Payment not completed. You can try again.'));
          return;
        }
        if (outcome.status === 'failed') {
          setError(outcome.message || t('business.boosts.create.pay.cardFailed', 'Card payment failed. Please try again.'));
          return;
        }
        setBusy('confirm');
        const latest = await pollBoostAfterCardPayment(boostId, businessBoostsApi.get);
        if (latest) storeBoost(latest);
      }
      goToDetail();
    } catch (e) {
      const blocked = eligibilityFromBoostError(e);
      if (blocked) storeBoostEligibility(blocked, forBusinessId);
      if (boostErrorStatus(e) === 409) {
        setError(t('business.boosts.pay.processing', 'Your card payment is still processing. Please wait a moment.'));
      } else {
        setError(errorText(e, t('business.boosts.error', 'Something went wrong. Please try again.')));
      }
    } finally {
      setBusy(null);
    }
  };

  // Drafts are resumed in this flow (My boosts opens a draft here), so cancelling is offered here too.
  const canCancel = !!boostId && !!boost && boostCanCancel(boost.status) && !fixMode;
  const confirmCancel = () => {
    if (!boostId || !boost) return;
    setCancelOpen(true);
  };
  const doCancel = async () => {
    if (!boostId) return;
    setError(null);
    setCancelling(true);
    try {
      await businessBoostsApi.cancel(boostId);
      invalidateBoost(boostId);
      navigation.replace('BusinessBoostDetail', { boostId, cancelled: true, ...scopeParams });
    } catch (e) {
      const status = boostErrorStatus(e);
      if (status === 409) {
        setError(t('business.boosts.pay.processing', 'Your card payment is still processing. Please wait a moment.'));
      } else if (status === 400) {
        // Already paid (or no longer cancellable): show where the boost is now.
        invalidateBoost(boostId);
        goToDetail();
      } else {
        setError(errorText(e, t('business.boosts.error', 'Something went wrong. Please try again.')));
      }
    } finally {
      setCancelling(false);
    }
  };

  const targetPending = !target.data && !target.error;
  const loading = !scopeKnown || targetPending || (canPromote && !resumeId && (packages.loading || locationsLoading)) || (resumeId && boostQ.loading) || (onBehalf && target.loading && !target.data);
  if (loading) {
    return (
      <View style={[styles.center, { backgroundColor: colors.pageBackground }]}>
        <ActivityIndicator />
      </View>
    );
  }
  if (!canPromote) {
    return (
      <View style={[styles.flex, { backgroundColor: colors.pageBackground, padding: spacing.md, gap: spacing.sm }]}>
        {onBehalf ? <BoostOnBehalfBanner businessName={bannerName} /> : null}
        <BoostUnavailable
          eligibility={target.error && !target.data ? null : eligibility}
          onBehalf={onBehalf}
          onRetry={() => void target.reload({ force: true })}
        >
          {boostId ? (
            <Button testID="boost-unavailable-existing" mode="outlined" onPress={goToDetail}>
              {t('business.boosts.list.viewExisting', 'View this boost')}
            </Button>
          ) : null}
        </BoostUnavailable>
      </View>
    );
  }

  const canBoostLocation = locationCanBoost(location);
  let primary: { label: string; onPress: () => void; disabled?: boolean; testID: string } | null;
  let body: React.ReactNode;

  if (step === 'package') {
    body = (
      <>
        <Text style={[styles.h1, { color: colors.text.primary }]}>{t('business.boosts.create.package.title', 'Choose a package')}</Text>
        <Text style={{ color: colors.text.secondary }}>{t('business.boosts.create.package.subtitle', 'Pick a budget package. Your ad runs until its budget is spent.')}</Text>
        {rows.length > 1 ? (
          <View style={{ gap: spacing.xs }}>
            <Text style={[styles.label, { color: colors.text.secondary }]}>{t('business.boosts.create.store', 'Store to promote')}</Text>
            <View style={styles.chips}>
              {rows.map((l) => {
                const empty = boostLocationIsEmpty(l);
                return (
                  <Chip
                    key={l.id}
                    testID={'boost-store-' + l.id}
                    label={empty ? l.name + ' · ' + noActiveItemsLabel : l.name}
                    selected={!empty && l.id === location?.id}
                    disabled={empty}
                    onPress={() => setLocationId(l.id)}
                  />
                );
              })}
            </View>
            {rows.some((l) => boostLocationIsEmpty(l)) && !noneAdvertisable ? (
              <Text testID="boost-store-empty-hint" style={[styles.label, { color: colors.text.secondary }]}>
                {t('business.boosts.create.storeEmptyHint', 'A store with no active items can’t be boosted. Add items to it first.')}
              </Text>
            ) : null}
          </View>
        ) : null}
        {noneAdvertisable ? (
          <View testID="boost-no-active-items" style={[styles.box, { borderColor: colors.divider, backgroundColor: colors.surface, borderRadius: borderRadius.lg, gap: 4 }]}>
            <Text style={{ color: colors.text.primary, fontWeight: '600' }}>
              {t('business.boosts.create.noActiveItemsTitle', 'Add active items to boost your store')}
            </Text>
            <Text style={{ color: colors.text.secondary }}>
              {t('business.boosts.create.noActiveItemsBody',
                'None of your stores has active items right now. Add items or restock them, then come back to create your ad.')}
            </Text>
          </View>
        ) : null}
        {pkgs.map((p) => (
          <BoostChoiceCard
            key={p.package_id}
            testID={'boost-package-' + p.package_id}
            selected={p.package_id === packageId}
            title={pkgName(p) + ' · ' + money(p.total_amount)}
            hint={t('business.boosts.create.package.paceHint', 'Est. {{count}} days · Runs until budget is spent', { count: p.duration_days })}
            onPress={() => setPackageId(p.package_id)}
          />
        ))}
      </>
    );
    primary = { label: t('business.boosts.create.continue', 'Continue'), onPress: () => setStep('area'), disabled: !packageId || !location || locationEmpty || noneAdvertisable, testID: 'boost-next' };
  } else if (step === 'area') {
    const canContinueArea = targetMode === 'city' ? !!merchantCountry && !!selectedCity : canBoostLocation;
    body = (
      <>
        <Text style={[styles.h1, { color: colors.text.primary }]}>{t('business.boosts.create.area.title', 'Where your ad shows')}</Text>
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
          <View style={styles.inline}>
            <ActivityIndicator size="small" />
            <Text style={{ color: colors.text.secondary }}>{t('business.boosts.create.preparing', 'Preparing your ad…')}</Text>
          </View>
        ) : null}
      </>
    );
    primary = {
      label: t('business.boosts.create.seeAd', 'See my ad'),
      onPress: () => void createDraft(),
      disabled: !canContinueArea || !!busy || locationEmpty || noneAdvertisable,
      testID: 'boost-create-ad',
    };
  } else if (step === 'preview') {
    const empty = !previewQ.loading && !previewQ.error && products.length === 0;
    body = (
      <>
        <Text style={[styles.h1, { color: colors.text.primary }]}>{t('business.boosts.create.preview.title', 'Preview your ad')}</Text>
        <Text style={{ color: colors.text.primary }}>
          {t('business.boosts.create.preview.catalogIntro', 'Your ad shows your products in a carousel that people can swipe.')}
        </Text>
        {previewQ.loading && products.length === 0 ? (
          <View style={styles.inline}>
            <ActivityIndicator size="small" />
            <Text style={{ color: colors.text.secondary }}>{t('business.boosts.create.preview.loading', 'Loading your products…')}</Text>
          </View>
        ) : null}
        {products.length > 0 ? <BoostCatalogAdPreview products={products} businessName={businessName} /> : null}
        {empty ? (
          <View testID="boost-no-products" style={[styles.box, { borderColor: colors.divider, backgroundColor: colors.surface, borderRadius: borderRadius.lg }]}>
            <Text style={{ color: colors.text.primary, fontFamily: fontFamily.semibold }}>
              {t('business.boosts.create.preview.emptyTitle', 'Add products to boost')}
            </Text>
            <Text style={{ color: colors.text.secondary, marginTop: 4 }}>
              {t('business.boosts.create.preview.emptyBody', 'Your ad shows your products. Add at least one product with a photo, then come back.')}
            </Text>
          </View>
        ) : null}
        {products.length > 0 ? (
          <Text style={[styles.small, { color: colors.text.secondary }]}>
            {t('business.boosts.create.preview.catalogHint', 'Facebook and Instagram choose which of your products to show. Tapping one opens it in the Rendasua app, or on rendasua.com.')}
          </Text>
        ) : null}
        {fixMode && boost?.rejection_reason ? (
          <View testID="boost-fix-reason" style={[styles.box, { borderColor: colors.errorTint, backgroundColor: colors.errorTint, borderRadius: borderRadius.lg }]}>
            <Text style={{ color: colors.error.main, fontFamily: fontFamily.semibold, fontSize: 12 }}>{t('business.boosts.rejected.reason', 'Reason')}</Text>
            <Text style={{ color: colors.text.primary, marginTop: 4 }}>{boost.rejection_reason}</Text>
          </View>
        ) : null}
        {fixMode && products.length > 0 ? (
          <Text style={[styles.small, { color: colors.text.secondary }]}>
            {t('business.boosts.create.preview.fixHint', 'Fix the products named in the review reason (photos, names, descriptions), then send the ad for review again.')}
          </Text>
        ) : null}
      </>
    );
    primary = {
      label: fixMode ? t('business.boosts.create.resubmit', 'Send for review again') : t('business.boosts.create.continueToPay', 'Continue to payment'),
      onPress: () => void fromPreview(),
      disabled: products.length === 0 || !!busy,
      testID: 'boost-preview-next',
    };
  } else {
    const railLabel = currency === 'XAF' ? t('business.boosts.create.pay.momo', 'Mobile Money') : t('business.boosts.create.pay.card', 'Card');
    body = (
      <>
        <Text style={[styles.h1, { color: colors.text.primary }]}>{t('business.boosts.create.pay.title', 'Review and pay')}</Text>
        <View style={[styles.box, { borderColor: colors.divider, backgroundColor: colors.surface, borderRadius: borderRadius.lg }]}>
          <Text style={{ color: colors.text.primary, fontFamily: fontFamily.semibold, marginBottom: 8 }}>
            {isCitySummary
              ? t('business.boosts.create.pay.summaryCity', '{{package}} · Whole city ({{city}})', {
                  package: pkgName(pkg),
                  city: summaryCity,
                })
              : t('business.boosts.create.pay.summary', '{{package}} · {{km}} km around {{name}}', {
                  package: pkgName(pkg),
                  km: radiusKm,
                  name: location?.name ?? '',
                })}
          </Text>
          {quoteTotal != null ? <BoostTotalRow total={quoteTotal} currency={currency} /> : null}
        </View>
        <Text style={[styles.label, { color: colors.text.secondary }]}>{t('business.boosts.create.pay.with', 'Pay with')}</Text>
        <BoostChoiceCard
          testID="boost-pay-rail"
          selected={payMethod === 'rail'}
          title={railLabel}
          hint={currency === 'XAF' ? undefined : t('business.boosts.create.pay.cardHint', 'Pay securely by card in the app.')}
          onPress={() => setPayMethod('rail')}
        />
        {payMethod === 'rail' && currency === 'XAF' ? (
          <View style={{ gap: 4 }}>
            <Text style={[styles.label, { color: colors.text.secondary }]}>{t('business.boosts.create.pay.momoPhone', 'Mobile Money number')}</Text>
            <PhoneNumberInput
              countryIso={momoIso}
              nationalDigits={momoDigits}
              onCountryIsoChange={setMomoIso}
              onNationalDigitsChange={setMomoDigits}
              allowedIsos={['CM', 'GA']}
              hasError={momoDigits.length > 0 && !momoE164}
              disabled={!!busy}
            />
          </View>
        ) : null}
        <BoostChoiceCard
          testID="boost-pay-wallet"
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
          onPress={() => setPayMethod('wallet')}
        />
        {info ? <Text style={{ color: colors.success.main }}>{info}</Text> : null}
      </>
    );
    primary = {
      label: t('business.boosts.create.pay.payAmount', 'Pay {{amount}}', { amount: quoteTotal != null ? money(quoteTotal) : '' }),
      onPress: () => void pay(),
      disabled: !!busy || (payMethod === 'rail' && currency === 'XAF' && !momoE164),
      testID: 'boost-pay',
    };
  }

  return (
    <View style={[styles.flex, { backgroundColor: colors.pageBackground }]}>
      <ScrollView contentContainerStyle={{ padding: spacing.md, gap: spacing.sm, paddingBottom: spacing.xl }} keyboardShouldPersistTaps="handled">
        {onBehalf ? <BoostOnBehalfBanner businessName={bannerName} /> : null}
        {steps.length > 1 ? (
          <Text testID="boost-step" style={[styles.small, { color: colors.text.secondary }]}>
            {t('business.boosts.create.stepOf', 'Step {{n}} of {{total}}', { n: stepIndex + 1, total: steps.length })}
          </Text>
        ) : null}
        {body}
        {error ? (
          <Text testID="boost-error" style={{ color: colors.error.main }}>
            {error}
          </Text>
        ) : null}
      </ScrollView>
      <View style={[styles.footer, { borderTopColor: colors.divider, backgroundColor: colors.surface, paddingBottom: Math.max(insets.bottom, spacing.sm) }]}>
        {primary ? (
          <Button
            testID={primary.testID}
            mode="contained"
            buttonColor={colors.primary.main}
            loading={!!busy}
            disabled={primary.disabled || cancelling}
            onPress={primary.onPress}
          >
            {primary.label}
          </Button>
        ) : null}
        {stepIndex > 0 ? (
          <Button mode="text" onPress={goBackStep} disabled={!!busy || cancelling}>
            {t('business.boosts.create.back', 'Back')}
          </Button>
        ) : null}
        {canCancel ? (
          <Button testID="boost-cancel" mode="text" textColor={colors.error.main} loading={cancelling} disabled={!!busy || cancelling} onPress={confirmCancel}>
            {t('business.boosts.cancel.action', 'Cancel boost')}
          </Button>
        ) : null}
      </View>
      <BoostCancelDialog
        visible={cancelOpen}
        title={t('business.boosts.cancel.action', 'Cancel boost')}
        message={
          t('business.boosts.cancel.confirm', "Cancel this boost? You haven't been charged.") +
          (boost && boostCancelNeedsMomoNote(boost)
            ? ' ' +
              t(
                'business.boosts.cancel.momoNote',
                'If you already approved the Mobile Money payment, it will be credited to your Rendasua wallet.'
              )
            : '')
        }
        keepLabel={t('business.boosts.cancel.keep', 'Keep boost')}
        confirmLabel={t('business.boosts.cancel.action', 'Cancel boost')}
        busy={cancelling}
        onKeep={() => setCancelOpen(false)}
        onConfirm={() => {
          setCancelOpen(false);
          void doCancel();
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  h1: { fontFamily: fontFamily.display, fontSize: 20 },
  label: { fontSize: 13 },
  small: { fontSize: 12 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { borderRadius: 999, paddingHorizontal: 14, paddingVertical: 8 },
  inline: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  box: { borderWidth: 1, padding: 14 },
  footer: { borderTopWidth: StyleSheet.hairlineWidth, paddingHorizontal: 16, paddingTop: 10, gap: 2 },
});
