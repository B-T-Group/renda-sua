import React, { useEffect, useMemo, useState } from 'react';
import { Linking, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { ActivityIndicator, Button, Text, TextInput } from 'react-native-paper';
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
import { businessBoostsApi, type BoostCreative } from '../../services/businessBoostsApi';
import {
  boostKeys,
  invalidateBoost,
  locationCanBoost,
  storeBoost,
  useBoost,
  useBoostCreatives,
  useBoostLocations,
  useBoostPackages,
  writeBoostCache,
} from '../../hooks/business/useBusinessBoosts';
import {
  BoostAdPreview,
  BoostChoiceCard,
  BoostPriceRows,
  BoostRadiusCircle,
} from '../../components/business/boosts/BoostParts';
import {
  BOOST_DEFAULT_RADIUS_KM,
  BOOST_RADIUS_OPTIONS,
  boostCreativeFor,
  boostCreativeLanguages,
  boostFeePercent,
  boostSelectedFormat,
  boostSelectionChanges,
  cleanBoostText,
  cleanBoostWebsite,
  formatBoostMoney,
} from '../../utils/businessBoosts';

type Route = RouteProp<BusinessRootStackParamList, 'BusinessBoostCreate'>;
type Nav = NativeStackNavigationProp<BusinessRootStackParamList>;
type Step = 'package' | 'details' | 'area' | 'preview' | 'pay';
const NEW_STEPS: Step[] = ['package', 'details', 'area', 'preview', 'pay'];

function errorText(e: unknown, fallback: string): string {
  return e instanceof Error && e.message ? e.message : fallback;
}

function Chip({ label, selected, onPress, testID }: { label: string; selected: boolean; onPress: () => void; testID?: string }) {
  const { colors } = useTheme();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={[
        styles.chip,
        {
          borderColor: selected ? colors.primary.main : colors.divider,
          backgroundColor: selected ? colors.primaryTint : colors.surface,
          borderWidth: selected ? 2 : 1,
        },
      ]}
    >
      <Text style={{ color: selected ? colors.primary.main : colors.text.primary, fontFamily: selected ? fontFamily.semibold : fontFamily.regular }}>
        {label}
      </Text>
    </Pressable>
  );
}

/**
 * New boost, in short steps: package → your ad → area → preview (AI text and photos) → pay.
 * The draft is created when the business asks us to write the ad (the backend needs the package,
 * details and radius then). Opening a draft resumes at the preview; mode "fix" edits a rejected ad
 * and sends it back for review instead of paying.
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
  const { me } = useProfileMe();

  const [boostId, setBoostId] = useState<string | null>(resumeId);
  const [step, setStep] = useState<Step>(resumeId ? (route.params?.step === 'pay' && !fixMode ? 'pay' : 'preview') : 'package');
  const packages = useBoostPackages();
  const locations = useBoostLocations();
  const boostQ = useBoost(boostId);
  const creativesQ = useBoostCreatives(boostId);
  const boost = boostQ.data;

  const [locationId, setLocationId] = useState<string | null>(route.params?.locationId ?? null);
  const [packageId, setPackageId] = useState<string | null>(null);
  const [customText, setCustomText] = useState('');
  const [website, setWebsite] = useState('');
  const [phoneIso, setPhoneIso] = useState<CountryCode>(() => pickMobileMoneyDefaultCountry(me?.country));
  const [phoneDigits, setPhoneDigits] = useState('');
  const [languages, setLanguages] = useState<string[]>(['fr', 'en']);
  const [radius, setRadius] = useState<number>(BOOST_DEFAULT_RADIUS_KM);
  const [draftKey, setDraftKey] = useState<string | null>(null);

  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  const [previewLang, setPreviewLang] = useState<string | null>(null);
  const [format, setFormat] = useState<'image' | 'carousel' | null>(null);
  const [editing, setEditing] = useState(false);
  const [editHeadline, setEditHeadline] = useState('');
  const [editText, setEditText] = useState('');

  const [payMethod, setPayMethod] = useState<'rail' | 'wallet'>('rail');
  const [momoIso, setMomoIso] = useState<CountryCode>(() => pickMobileMoneyDefaultCountry(me?.country));
  const [momoDigits, setMomoDigits] = useState('');

  useEffect(() => {
    if (momoDigits || !me?.phone_number) return;
    const seeded = seedPhoneInputFromE164(me.phone_number, pickMobileMoneyDefaultCountry(me.country));
    setMomoIso(seeded.countryIso);
    setMomoDigits(seeded.nationalDigits);
  }, [me?.phone_number, me?.country, momoDigits]);

  const rows = locations.data ?? [];
  const location = rows.find((l) => l.id === (boost?.business_location_id ?? locationId)) ?? (rows.length === 1 ? rows[0] : null);
  useEffect(() => {
    if (!locationId && rows.length > 0) setLocationId((rows.find((l) => l.is_primary) ?? rows[0]).id);
  }, [locationId, rows]);

  const pkgs = packages.data ?? [];
  useEffect(() => {
    if (!packageId && pkgs.length > 0) setPackageId((pkgs.find((p) => p.package_id === 'boost_7d') ?? pkgs[0]).package_id);
  }, [packageId, pkgs]);
  const pkg = pkgs.find((p) => p.package_id === (boost?.package_id ?? packageId)) ?? null;
  const pkgName = (p: { name_en: string; name_fr: string } | null) => (p ? (lang.startsWith('fr') ? p.name_fr : p.name_en) : '');

  const creatives = creativesQ.data ?? [];
  const creativeLangs = boostCreativeLanguages(creatives);
  const shownLang = previewLang && creativeLangs.includes(previewLang) ? previewLang : creativeLangs[0] ?? 'fr';
  const shownFormat = format ?? boostSelectedFormat(creatives);
  const shown = boostCreativeFor(creatives, shownLang, shownFormat);
  const hasCarousel = creatives.some((c) => c.format === 'carousel');
  const businessName = (me?.business?.name || location?.name || '').trim();

  const currency = boost?.currency ?? pkg?.currency ?? 'XAF';
  const quote = boost
    ? { adBudget: boost.ad_budget_amount, fee: boost.fee_amount, total: boost.total_amount }
    : pkg
      ? { adBudget: pkg.ad_budget_amount, fee: pkg.fee_amount, total: pkg.total_amount }
      : null;
  const money = (v: number | string) => formatBoostMoney(v, currency, lang);
  const radiusKm = boost?.target_radius_km ?? radius;
  const contactE164 = nationalDigitsToE164(phoneIso, phoneDigits);
  const momoE164 = nationalDigitsToE164(momoIso, momoDigits);

  const inputKey = useMemo(
    () => JSON.stringify([locationId, packageId, customText.trim(), website.trim(), contactE164, languages, radius]),
    [locationId, packageId, customText, website, contactE164, languages, radius]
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

  const createAndWrite = async () => {
    if (!location || !packageId) return;
    setError(null);
    if (boostId && draftKey === inputKey) {
      setStep('preview');
      return;
    }
    setBusy('write');
    try {
      const created = await businessBoostsApi.create({
        businessLocationId: location.id,
        packageId,
        languages,
        customText: cleanBoostText(customText),
        websiteUrl: cleanBoostWebsite(website),
        contactPhone: contactE164 ?? undefined,
        targetRadiusKm: radius,
      });
      storeBoost(created);
      const generated = await businessBoostsApi.generateCreatives(created.id);
      writeBoostCache(boostKeys.creatives(created.id), generated);
      setDraftKey(inputKey);
      setBoostId(created.id);
      setFormat(null);
      setStep('preview');
    } catch (e) {
      setError(errorText(e, t('business.boosts.error', 'Something went wrong. Please try again.')));
    } finally {
      setBusy(null);
    }
  };

  const regenerate = async () => {
    if (!boostId) return;
    setError(null);
    setBusy('regen');
    try {
      const generated = await businessBoostsApi.generateCreatives(boostId);
      writeBoostCache(boostKeys.creatives(boostId), generated);
      setFormat(null);
      setEditing(false);
    } catch (e) {
      setError(errorText(e, t('business.boosts.error', 'Something went wrong. Please try again.')));
    } finally {
      setBusy(null);
    }
  };

  const startEdit = () => {
    if (!shown) return;
    setEditHeadline(shown.headline);
    setEditText(shown.primary_text);
    setEditing(true);
  };

  const saveEdit = async () => {
    if (!boostId || !shown) return;
    setError(null);
    setBusy('edit');
    try {
      const same = creatives.filter((c) => c.language === shown.language);
      const updated = await Promise.all(
        same.map((c) => businessBoostsApi.updateCreative(boostId, c.id, { headline: editHeadline.trim(), primaryText: editText.trim() }))
      );
      const byId = new Map(updated.map((u) => [u.id, u]));
      writeBoostCache<BoostCreative[]>(boostKeys.creatives(boostId), creatives.map((c) => byId.get(c.id) ?? c));
      setEditing(false);
    } catch (e) {
      setError(errorText(e, t('business.boosts.error', 'Something went wrong. Please try again.')));
    } finally {
      setBusy(null);
    }
  };

  /** Saves the picked format (image or carousel) for every language. */
  const syncFormat = async () => {
    if (!boostId) return;
    const changes = boostSelectionChanges(creatives, shownFormat);
    if (changes.length === 0) return;
    const updated = await Promise.all(changes.map(([id, isSelected]) => businessBoostsApi.updateCreative(boostId, id, { isSelected })));
    const byId = new Map(updated.map((u) => [u.id, u]));
    writeBoostCache<BoostCreative[]>(boostKeys.creatives(boostId), creatives.map((c) => byId.get(c.id) ?? c));
  };

  const fromPreview = async () => {
    if (!boostId) return;
    setError(null);
    setBusy('next');
    try {
      await syncFormat();
      if (fixMode) {
        await businessBoostsApi.resubmit(boostId);
        invalidateBoost(boostId);
        navigation.replace('BusinessBoostDetail', { boostId });
        return;
      }
      setStep('pay');
    } catch (e) {
      setError(errorText(e, t('business.boosts.error', 'Something went wrong. Please try again.')));
    } finally {
      setBusy(null);
    }
  };

  const pay = async () => {
    if (!boostId) return;
    setError(null);
    setInfo(null);
    setBusy('pay');
    try {
      const result = await businessBoostsApi.pay(boostId, {
        method: payMethod,
        phone_number: payMethod === 'rail' && currency === 'XAF' ? momoE164 ?? undefined : undefined,
        stripe_payment_method: 'checkout',
      });
      invalidateBoost(boostId);
      if (result?.payment_rail === 'stripe' && result.paymentUrl) {
        await Linking.openURL(result.paymentUrl);
      }
      navigation.replace('BusinessBoostDetail', { boostId });
    } catch (e) {
      setError(errorText(e, t('business.boosts.error', 'Something went wrong. Please try again.')));
    } finally {
      setBusy(null);
    }
  };

  const loading = (!resumeId && (packages.loading || locations.loading)) || (resumeId && (boostQ.loading || creativesQ.loading));
  if (loading) {
    return (
      <View style={[styles.center, { backgroundColor: colors.pageBackground }]}>
        <ActivityIndicator />
      </View>
    );
  }

  const canBoostLocation = locationCanBoost(location);
  let primary: { label: string; onPress: () => void; disabled?: boolean; testID: string } | null = null;
  let body: React.ReactNode = null;

  if (step === 'package') {
    body = (
      <>
        <Text style={[styles.h1, { color: colors.text.primary }]}>{t('business.boosts.create.package.title', 'Choose a package')}</Text>
        <Text style={{ color: colors.text.secondary }}>{t('business.boosts.create.package.subtitle', 'Pick how long your ad runs.')}</Text>
        {rows.length > 1 ? (
          <View style={{ gap: spacing.xs }}>
            <Text style={[styles.label, { color: colors.text.secondary }]}>{t('business.boosts.create.store', 'Store to promote')}</Text>
            <View style={styles.chips}>
              {rows.map((l) => (
                <Chip key={l.id} testID={'boost-store-' + l.id} label={l.name} selected={l.id === location?.id} onPress={() => setLocationId(l.id)} />
              ))}
            </View>
          </View>
        ) : null}
        {pkgs.map((p) => (
          <BoostChoiceCard
            key={p.package_id}
            testID={'boost-package-' + p.package_id}
            selected={p.package_id === packageId}
            title={pkgName(p) + ' · ' + money(p.total_amount)}
            onPress={() => setPackageId(p.package_id)}
          >
            <View style={{ marginTop: 6 }}>
              <BoostPriceRows
                compact
                adBudget={p.ad_budget_amount}
                fee={p.fee_amount}
                total={p.total_amount}
                currency={p.currency}
                feePercent={boostFeePercent(p.ad_budget_amount, p.fee_amount)}
              />
            </View>
          </BoostChoiceCard>
        ))}
        <Text style={[styles.small, { color: colors.text.secondary }]}>
          {t('business.boosts.price.explain', 'The ad budget pays for showing your ad. The fee covers creating and managing it.')}
        </Text>
      </>
    );
    primary = { label: t('business.boosts.create.continue', 'Continue'), onPress: () => setStep('details'), disabled: !packageId || !location, testID: 'boost-next' };
  } else if (step === 'details') {
    body = (
      <>
        <Text style={[styles.h1, { color: colors.text.primary }]}>{t('business.boosts.create.details.title', 'Your ad')}</Text>
        <TextInput
          testID="boost-custom-text"
          mode="outlined"
          label={t('business.boosts.create.details.customText', 'What should people know? (optional)')}
          placeholder={t('business.boosts.create.details.customTextPlaceholder', 'e.g. New lunch menu every day')}
          value={customText}
          onChangeText={setCustomText}
          multiline
          maxLength={500}
        />
        <TextInput
          testID="boost-website"
          mode="outlined"
          label={t('business.boosts.create.details.website', 'Website (optional)')}
          value={website}
          onChangeText={setWebsite}
          autoCapitalize="none"
          keyboardType="url"
          maxLength={500}
        />
        <View style={{ gap: 4 }}>
          <Text style={[styles.label, { color: colors.text.secondary }]}>{t('business.boosts.create.details.phone', 'Phone / WhatsApp (optional)')}</Text>
          <PhoneNumberInput
            countryIso={phoneIso}
            nationalDigits={phoneDigits}
            onCountryIsoChange={setPhoneIso}
            onNationalDigitsChange={setPhoneDigits}
            hasError={phoneDigits.length > 0 && !contactE164}
          />
        </View>
        <View style={{ gap: 6 }}>
          <Text style={[styles.label, { color: colors.text.secondary }]}>{t('business.boosts.create.details.languages', 'Ad languages')}</Text>
          <View style={styles.chips}>
            {(['fr', 'en'] as const).map((l) => {
              const on = languages.includes(l);
              return (
                <Chip
                  key={l}
                  testID={'boost-lang-' + l}
                  label={(on ? '✓ ' : '') + (l === 'fr' ? 'Français' : 'English')}
                  selected={on}
                  onPress={() => setLanguages((cur) => (on ? (cur.length > 1 ? cur.filter((x) => x !== l) : cur) : [...cur, l].sort((a, b) => (a === 'fr' ? -1 : b === 'fr' ? 1 : 0))))}
                />
              );
            })}
          </View>
        </View>
        <View style={[styles.note, { backgroundColor: colors.surfaceInput, borderRadius: borderRadius.md }]}>
          <Text style={{ color: colors.text.primary }}>
            {t('business.boosts.create.details.aiNote', 'Next, we write your ad and pick your best photos. You can edit everything.')}
          </Text>
        </View>
      </>
    );
    primary = {
      label: t('business.boosts.create.continue', 'Continue'),
      onPress: () => setStep('area'),
      disabled: phoneDigits.length > 0 && !contactE164,
      testID: 'boost-next',
    };
  } else if (step === 'area') {
    body = (
      <>
        <Text style={[styles.h1, { color: colors.text.primary }]}>{t('business.boosts.create.area.title', 'Where your ad shows')}</Text>
        <BoostRadiusCircle km={radius} label={location?.name ?? ''} />
        <Text style={{ color: colors.text.primary }}>
          {t('business.boosts.create.area.around', 'Around {{name}}', { name: location?.address?.city ? location.name + ', ' + location.address.city : location?.name ?? '' })}
        </Text>
        <View style={styles.chips}>
          {BOOST_RADIUS_OPTIONS.map((km) => (
            <Chip key={km} testID={'boost-radius-' + km} label={km + ' km'} selected={km === radius} onPress={() => setRadius(km)} />
          ))}
        </View>
        <Text style={[styles.small, { color: colors.text.secondary }]}>
          {t('business.boosts.create.area.hint', 'People within this distance of your store can see your ad.')}
        </Text>
        {!canBoostLocation ? (
          <Text style={{ color: colors.error.main }}>
            {t('business.boosts.create.area.noAddress', 'Add your store address before boosting it.')}
          </Text>
        ) : null}
        {busy === 'write' ? (
          <View style={styles.inline}>
            <ActivityIndicator size="small" />
            <Text style={{ color: colors.text.secondary }}>{t('business.boosts.create.writing', 'Writing your ad…')}</Text>
          </View>
        ) : null}
      </>
    );
    primary = {
      label: t('business.boosts.create.createAd', 'Create my ad'),
      onPress: () => void createAndWrite(),
      disabled: !canBoostLocation || !!busy,
      testID: 'boost-create-ad',
    };
  } else if (step === 'preview') {
    body = (
      <>
        <Text style={[styles.h1, { color: colors.text.primary }]}>{t('business.boosts.create.preview.title', 'Preview your ad')}</Text>
        <View style={[styles.chips, { alignItems: 'center' }]}>
          {creativeLangs.length > 1
            ? creativeLangs.map((l) => (
                <Chip key={l} testID={'boost-preview-lang-' + l} label={l === 'fr' ? 'Français' : 'English'} selected={l === shownLang} onPress={() => setPreviewLang(l)} />
              ))
            : null}
          {shown?.source === 'ai' ? (
            <View style={[styles.aiTag, { backgroundColor: colors.accent.tint }]}>
              <Text style={{ color: colors.accent.text, fontFamily: fontFamily.semibold, fontSize: 12 }}>
                {t('business.boosts.create.preview.ai', 'Written by AI')}
              </Text>
            </View>
          ) : null}
        </View>
        {hasCarousel ? (
          <View style={styles.chips}>
            <Chip testID="boost-format-image" label={t('business.boosts.create.preview.single', 'Single photo')} selected={shownFormat === 'image'} onPress={() => setFormat('image')} />
            <Chip testID="boost-format-carousel" label={t('business.boosts.create.preview.carousel', 'Carousel')} selected={shownFormat === 'carousel'} onPress={() => setFormat('carousel')} />
          </View>
        ) : null}
        {shown ? <BoostAdPreview creative={shown} businessName={businessName} /> : null}
        {shown?.policy_status === 'flagged' ? (
          <Text testID="boost-flagged" style={{ color: colors.error.main }}>
            {t('business.boosts.create.preview.flagged', 'This text may not pass review. Please edit it.')}
          </Text>
        ) : null}
        {editing ? (
          <View style={{ gap: spacing.xs }}>
            <TextInput testID="boost-edit-headline" mode="outlined" label={t('business.boosts.create.preview.headline', 'Headline')} value={editHeadline} onChangeText={setEditHeadline} maxLength={40} />
            <TextInput testID="boost-edit-text" mode="outlined" label={t('business.boosts.create.preview.text', 'Ad text')} value={editText} onChangeText={setEditText} multiline maxLength={300} />
            <View style={styles.btnRow}>
              <Button mode="outlined" style={styles.half} onPress={() => setEditing(false)} disabled={!!busy}>
                {t('business.boosts.create.preview.cancel', 'Cancel')}
              </Button>
              <Button
                testID="boost-edit-save"
                mode="contained"
                buttonColor={colors.primary.main}
                style={styles.half}
                loading={busy === 'edit'}
                disabled={!!busy || !editHeadline.trim() || !editText.trim()}
                onPress={() => void saveEdit()}
              >
                {t('business.boosts.create.preview.save', 'Save')}
              </Button>
            </View>
          </View>
        ) : (
          <View style={styles.btnRow}>
            <Button testID="boost-edit" mode="outlined" style={styles.half} onPress={startEdit} disabled={!shown || !!busy}>
              {t('business.boosts.create.preview.edit', 'Edit text')}
            </Button>
            <Button testID="boost-regenerate" mode="outlined" style={styles.half} onPress={() => void regenerate()} loading={busy === 'regen'} disabled={!!busy}>
              {t('business.boosts.create.preview.regenerate', 'Regenerate')}
            </Button>
          </View>
        )}
        <Text style={[styles.small, { color: colors.text.secondary }]}>
          {t('business.boosts.create.preview.opensStore', 'Tapping the ad opens your Rendasua store page.')}
        </Text>
      </>
    );
    primary = {
      label: fixMode ? t('business.boosts.create.resubmit', 'Send for review again') : t('business.boosts.create.continueToPay', 'Continue to payment'),
      onPress: () => void fromPreview(),
      disabled: !shown || editing || !!busy,
      testID: 'boost-preview-next',
    };
  } else {
    const railLabel = currency === 'XAF' ? t('business.boosts.create.pay.momo', 'Mobile Money') : t('business.boosts.create.pay.card', 'Card');
    body = (
      <>
        <Text style={[styles.h1, { color: colors.text.primary }]}>{t('business.boosts.create.pay.title', 'Review and pay')}</Text>
        <View style={[styles.box, { borderColor: colors.divider, backgroundColor: colors.surface, borderRadius: borderRadius.lg }]}>
          <Text style={{ color: colors.text.primary, fontFamily: fontFamily.semibold, marginBottom: 8 }}>
            {t('business.boosts.create.pay.summary', '{{package}} · {{km}} km around {{name}}', {
              package: pkgName(pkg),
              km: radiusKm,
              name: location?.name ?? '',
            })}
          </Text>
          {quote ? (
            <BoostPriceRows adBudget={quote.adBudget} fee={quote.fee} total={quote.total} currency={currency} feePercent={boostFeePercent(quote.adBudget, quote.fee)} />
          ) : null}
        </View>
        <Text style={[styles.label, { color: colors.text.secondary }]}>{t('business.boosts.create.pay.with', 'Pay with')}</Text>
        <BoostChoiceCard
          testID="boost-pay-rail"
          selected={payMethod === 'rail'}
          title={railLabel}
          hint={currency === 'XAF' ? undefined : t('business.boosts.create.pay.cardHint', 'You’ll pay on a secure Stripe page.')}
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
          title={t('business.boosts.create.pay.wallet', 'Rendasua wallet')}
          hint={t('business.boosts.create.pay.walletHint', 'Paid from your Rendasua balance.')}
          onPress={() => setPayMethod('wallet')}
        />
        {info ? <Text style={{ color: colors.success.main }}>{info}</Text> : null}
      </>
    );
    primary = {
      label: t('business.boosts.create.pay.payAmount', 'Pay {{amount}}', { amount: quote ? money(quote.total) : '' }),
      onPress: () => void pay(),
      disabled: !!busy || (payMethod === 'rail' && currency === 'XAF' && !momoE164),
      testID: 'boost-pay',
    };
  }

  return (
    <View style={[styles.flex, { backgroundColor: colors.pageBackground }]}>
      <ScrollView contentContainerStyle={{ padding: spacing.md, gap: spacing.sm, paddingBottom: spacing.xl }} keyboardShouldPersistTaps="handled">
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
            loading={!!busy && busy !== 'edit' && busy !== 'regen'}
            disabled={primary.disabled}
            onPress={primary.onPress}
          >
            {primary.label}
          </Button>
        ) : null}
        {stepIndex > 0 ? (
          <Button mode="text" onPress={goBackStep} disabled={!!busy}>
            {t('business.boosts.create.back', 'Back')}
          </Button>
        ) : null}
      </View>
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
  note: { padding: 12 },
  inline: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  aiTag: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4, marginLeft: 'auto' },
  btnRow: { flexDirection: 'row', gap: 8 },
  half: { flex: 1 },
  box: { borderWidth: 1, padding: 14 },
  footer: { borderTopWidth: StyleSheet.hairlineWidth, paddingHorizontal: 16, paddingTop: 10, gap: 2 },
});
