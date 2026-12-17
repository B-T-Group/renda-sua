import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  Container,
  Paper,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import React, { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useSearchParams } from 'react-router-dom';
import SEOHead from '../seo/SEOHead';
import PhoneInput from '../common/PhoneInput';
import { useUserProfileContext } from '../../contexts/UserProfileContext';
import { pickMobileMoneyDefaultCountry } from '../../utils/mobileMoneyCountry';
import {
  BoostAdPreview,
  BoostChoiceCard,
  BoostPriceRows,
  BoostRadiusCircle,
  BOOST_ACCENT,
} from '../business/boosts/BoostParts';
import {
  boostErrorMessage,
  boostKeys,
  invalidateBoost,
  locationCanBoost,
  storeBoost,
  useBoost,
  useBoostApi,
  useBoostCreatives,
  useBoostLocations,
  useBoostPackages,
  writeBoostCache,
  type BoostCreative,
} from '../../hooks/useBusinessBoosts';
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

type Step = 'package' | 'details' | 'area' | 'preview' | 'pay';
const NEW_STEPS: Step[] = ['package', 'details', 'area', 'preview', 'pay'];

/**
 * New boost, in short steps: package → your ad → area → preview (AI text and photos) → pay.
 * The draft is created when the business asks us to write the ad. ?boost=<id> resumes a draft at
 * the preview (or ?step=pay); &mode=fix edits a rejected ad and sends it back for review.
 */
const BusinessBoostCreatePage: React.FC = () => {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const resumeId = params.get('boost');
  const fixMode = params.get('mode') === 'fix';
  const { profile } = useUserProfileContext();
  const api = useBoostApi();

  const [boostId, setBoostId] = useState<string | null>(resumeId);
  const [step, setStep] = useState<Step>(resumeId ? (params.get('step') === 'pay' && !fixMode ? 'pay' : 'preview') : 'package');
  const packages = useBoostPackages();
  const locations = useBoostLocations();
  const boostQ = useBoost(boostId);
  const creativesQ = useBoostCreatives(boostId);
  const boost = boostQ.data;

  const [locationId, setLocationId] = useState<string | null>(params.get('location'));
  const [packageId, setPackageId] = useState<string | null>(null);
  const [customText, setCustomText] = useState('');
  const [website, setWebsite] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [languages, setLanguages] = useState<string[]>(['fr', 'en']);
  const [radius, setRadius] = useState<number>(BOOST_DEFAULT_RADIUS_KM);
  const [draftKey, setDraftKey] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [previewLang, setPreviewLang] = useState<string | null>(null);
  const [format, setFormat] = useState<'image' | 'carousel' | null>(null);
  const [editing, setEditing] = useState(false);
  const [editHeadline, setEditHeadline] = useState('');
  const [editText, setEditText] = useState('');
  const [payMethod, setPayMethod] = useState<'rail' | 'wallet'>('rail');
  const [momoPhone, setMomoPhone] = useState(profile?.phone_number || '');

  const rows = useMemo(() => locations.data ?? [], [locations.data]);
  const location = rows.find((l) => l.id === (boost?.business_location_id ?? locationId)) ?? (rows.length === 1 ? rows[0] : null);
  useEffect(() => {
    if (!locationId && rows.length > 0) setLocationId((rows.find((l) => l.is_primary) ?? rows[0]).id);
  }, [locationId, rows]);
  const pkgs = useMemo(() => packages.data ?? [], [packages.data]);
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
  const businessName = (profile?.business?.name || location?.name || '').trim();

  const currency = boost?.currency ?? pkg?.currency ?? 'XAF';
  const quote = boost
    ? { adBudget: boost.ad_budget_amount, fee: boost.fee_amount, total: boost.total_amount }
    : pkg
      ? { adBudget: pkg.ad_budget_amount, fee: pkg.fee_amount, total: pkg.total_amount }
      : null;
  const money = (v: number | string) => formatBoostMoney(v, currency, lang);
  const radiusKm = boost?.target_radius_km ?? radius;
  const genericError = t('business.boosts.error', 'Something went wrong. Please try again.');

  const inputKey = useMemo(
    () => JSON.stringify([locationId, packageId, customText.trim(), website.trim(), contactPhone, languages, radius]),
    [locationId, packageId, customText, website, contactPhone, languages, radius]
  );
  const steps: Step[] = resumeId ? (fixMode ? ['preview'] : ['preview', 'pay']) : NEW_STEPS;
  const stepIndex = steps.indexOf(step);

  const run = async (key: string, fn: () => Promise<void>) => {
    setError(null);
    setBusy(key);
    try {
      await fn();
    } catch (e) {
      setError(boostErrorMessage(e, genericError));
    } finally {
      setBusy(null);
    }
  };

  const createAndWrite = () =>
    run('write', async () => {
      if (!api || !location || !packageId) return;
      if (boostId && draftKey === inputKey) {
        setStep('preview');
        return;
      }
      const created = await api.create({
        businessLocationId: location.id,
        packageId,
        languages,
        customText: cleanBoostText(customText),
        websiteUrl: cleanBoostWebsite(website),
        contactPhone: contactPhone || undefined,
        targetRadiusKm: radius,
      });
      storeBoost(created);
      writeBoostCache(boostKeys.creatives(created.id), await api.generateCreatives(created.id));
      setDraftKey(inputKey);
      setBoostId(created.id);
      setFormat(null);
      setStep('preview');
    });

  const regenerate = () =>
    run('regen', async () => {
      if (!api || !boostId) return;
      writeBoostCache(boostKeys.creatives(boostId), await api.generateCreatives(boostId));
      setFormat(null);
      setEditing(false);
    });

  const replaceCreatives = (updated: BoostCreative[]) => {
    if (!boostId) return;
    const byId = new Map(updated.map((u) => [u.id, u]));
    writeBoostCache<BoostCreative[]>(boostKeys.creatives(boostId), creatives.map((c) => byId.get(c.id) ?? c));
  };

  const saveEdit = () =>
    run('edit', async () => {
      if (!api || !boostId || !shown) return;
      const same = creatives.filter((c) => c.language === shown.language);
      replaceCreatives(await Promise.all(same.map((c) => api.updateCreative(boostId, c.id, { headline: editHeadline.trim(), primaryText: editText.trim() }))));
      setEditing(false);
    });

  const fromPreview = () =>
    run('next', async () => {
      if (!api || !boostId) return;
      const changes = boostSelectionChanges(creatives, shownFormat);
      if (changes.length) replaceCreatives(await Promise.all(changes.map(([id, isSelected]) => api.updateCreative(boostId, id, { isSelected }))));
      if (fixMode) {
        await api.resubmit(boostId);
        invalidateBoost(boostId);
        navigate('/business/boosts/' + boostId, { replace: true });
        return;
      }
      setStep('pay');
    });

  const pay = () =>
    run('pay', async () => {
      if (!api || !boostId) return;
      const result = await api.pay(boostId, {
        method: payMethod,
        phone_number: payMethod === 'rail' && currency === 'XAF' ? momoPhone || undefined : undefined,
        stripe_payment_method: 'checkout',
      });
      invalidateBoost(boostId);
      if (result?.payment_rail === 'stripe' && result.paymentUrl) {
        window.location.href = result.paymentUrl;
        return;
      }
      navigate('/business/boosts/' + boostId, { replace: true });
    });

  const loading = resumeId ? boostQ.loading || creativesQ.loading : packages.loading || locations.loading;
  const canBoostLocation = locationCanBoost(location);
  let primary: { label: string; onClick: () => void; disabled?: boolean; testId: string } | null = null;
  let body: React.ReactNode = null;

  if (step === 'package') {
    body = (
      <>
        <Typography variant="h5" component="h1">{t('business.boosts.create.package.title', 'Choose a package')}</Typography>
        <Typography color="text.secondary">{t('business.boosts.create.package.subtitle', 'Pick how long your ad runs.')}</Typography>
        {rows.length > 1 ? (
          <Box>
            <Typography variant="body2" color="text.secondary" sx={{ mb: 0.75 }}>{t('business.boosts.create.store', 'Store to promote')}</Typography>
            <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap">
              {rows.map((l) => (
                <Chip key={l.id} data-testid={'boost-store-' + l.id} label={l.name} color={l.id === location?.id ? 'primary' : 'default'} variant={l.id === location?.id ? 'filled' : 'outlined'} onClick={() => setLocationId(l.id)} />
              ))}
            </Stack>
          </Box>
        ) : null}
        {pkgs.map((p) => (
          <BoostChoiceCard key={p.package_id} testId={'boost-package-' + p.package_id} selected={p.package_id === packageId} title={pkgName(p) + ' · ' + money(p.total_amount)} onSelect={() => setPackageId(p.package_id)}>
            <Box sx={{ mt: 0.5 }}>
              <BoostPriceRows compact adBudget={p.ad_budget_amount} fee={p.fee_amount} total={p.total_amount} currency={p.currency} feePercent={boostFeePercent(p.ad_budget_amount, p.fee_amount)} />
            </Box>
          </BoostChoiceCard>
        ))}
        <Typography variant="caption" color="text.secondary">
          {t('business.boosts.price.explain', 'The ad budget pays for showing your ad. The fee covers creating and managing it.')}
        </Typography>
      </>
    );
    primary = { label: t('business.boosts.create.continue', 'Continue'), onClick: () => setStep('details'), disabled: !packageId || !location, testId: 'boost-next' };
  } else if (step === 'details') {
    body = (
      <>
        <Typography variant="h5" component="h1">{t('business.boosts.create.details.title', 'Your ad')}</Typography>
        <TextField
          data-testid="boost-custom-text"
          label={t('business.boosts.create.details.customText', 'What should people know? (optional)')}
          placeholder={t('business.boosts.create.details.customTextPlaceholder', 'e.g. New lunch menu every day')}
          value={customText}
          onChange={(e) => setCustomText(e.target.value)}
          multiline
          minRows={2}
          inputProps={{ maxLength: 500 }}
          fullWidth
        />
        <TextField
          data-testid="boost-website"
          label={t('business.boosts.create.details.website', 'Website (optional)')}
          value={website}
          onChange={(e) => setWebsite(e.target.value)}
          inputProps={{ maxLength: 500, inputMode: 'url' }}
          fullWidth
        />
        <PhoneInput
          value={contactPhone}
          onChange={(v) => setContactPhone(v || '')}
          label={t('business.boosts.create.details.phone', 'Phone / WhatsApp (optional)')}
          defaultCountry={pickMobileMoneyDefaultCountry(profile?.country, ['CM', 'GA'])}
          fullWidth
        />
        <Box>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 0.75 }}>{t('business.boosts.create.details.languages', 'Ad languages')}</Typography>
          <Stack direction="row" spacing={1}>
            {(['fr', 'en'] as const).map((l) => {
              const on = languages.includes(l);
              return (
                <Chip
                  key={l}
                  data-testid={'boost-lang-' + l}
                  label={(on ? '✓ ' : '') + (l === 'fr' ? 'Français' : 'English')}
                  color={on ? 'primary' : 'default'}
                  variant={on ? 'filled' : 'outlined'}
                  onClick={() => setLanguages((cur) => (on ? (cur.length > 1 ? cur.filter((x) => x !== l) : cur) : (['fr', 'en'] as string[]).filter((x) => x === l || cur.includes(x))))}
                />
              );
            })}
          </Stack>
        </Box>
        <Alert severity="info" icon={false}>
          {t('business.boosts.create.details.aiNote', 'Next, we write your ad and pick your best photos. You can edit everything.')}
        </Alert>
      </>
    );
    primary = { label: t('business.boosts.create.continue', 'Continue'), onClick: () => setStep('area'), testId: 'boost-next' };
  } else if (step === 'area') {
    body = (
      <>
        <Typography variant="h5" component="h1">{t('business.boosts.create.area.title', 'Where your ad shows')}</Typography>
        <BoostRadiusCircle km={radius} label={location?.name ?? ''} />
        <Typography>
          {t('business.boosts.create.area.around', 'Around {{name}}', { name: location?.address?.city ? location.name + ', ' + location.address.city : location?.name ?? '' })}
        </Typography>
        <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap">
          {BOOST_RADIUS_OPTIONS.map((km) => (
            <Chip key={km} data-testid={'boost-radius-' + km} label={km + ' km'} color={km === radius ? 'primary' : 'default'} variant={km === radius ? 'filled' : 'outlined'} onClick={() => setRadius(km)} />
          ))}
        </Stack>
        <Typography variant="caption" color="text.secondary">
          {t('business.boosts.create.area.hint', 'People within this distance of your store can see your ad.')}
        </Typography>
        {!canBoostLocation ? <Alert severity="warning">{t('business.boosts.create.area.noAddress', 'Add your store address before boosting it.')}</Alert> : null}
        {busy === 'write' ? (
          <Stack direction="row" spacing={1} alignItems="center">
            <CircularProgress size={18} />
            <Typography color="text.secondary">{t('business.boosts.create.writing', 'Writing your ad…')}</Typography>
          </Stack>
        ) : null}
      </>
    );
    primary = { label: t('business.boosts.create.createAd', 'Create my ad'), onClick: () => void createAndWrite(), disabled: !canBoostLocation || !!busy, testId: 'boost-create-ad' };
  } else if (step === 'preview') {
    body = (
      <>
        <Typography variant="h5" component="h1">{t('business.boosts.create.preview.title', 'Preview your ad')}</Typography>
        <Stack direction="row" spacing={1} alignItems="center" useFlexGap flexWrap="wrap">
          {creativeLangs.length > 1
            ? creativeLangs.map((l) => (
                <Chip key={l} data-testid={'boost-preview-lang-' + l} label={l === 'fr' ? 'Français' : 'English'} color={l === shownLang ? 'primary' : 'default'} variant={l === shownLang ? 'filled' : 'outlined'} onClick={() => setPreviewLang(l)} />
              ))
            : null}
          {shown?.source === 'ai' ? (
            <Box component="span" sx={{ ml: 'auto', bgcolor: BOOST_ACCENT.tint, color: BOOST_ACCENT.text, borderRadius: 999, px: 1.25, py: 0.25, fontSize: 12, fontWeight: 600 }}>
              {t('business.boosts.create.preview.ai', 'Written by AI')}
            </Box>
          ) : null}
        </Stack>
        {hasCarousel ? (
          <Stack direction="row" spacing={1}>
            <Chip data-testid="boost-format-image" label={t('business.boosts.create.preview.single', 'Single photo')} color={shownFormat === 'image' ? 'primary' : 'default'} variant={shownFormat === 'image' ? 'filled' : 'outlined'} onClick={() => setFormat('image')} />
            <Chip data-testid="boost-format-carousel" label={t('business.boosts.create.preview.carousel', 'Carousel')} color={shownFormat === 'carousel' ? 'primary' : 'default'} variant={shownFormat === 'carousel' ? 'filled' : 'outlined'} onClick={() => setFormat('carousel')} />
          </Stack>
        ) : null}
        {shown ? <BoostAdPreview creative={shown} businessName={businessName} /> : null}
        {shown?.policy_status === 'flagged' ? (
          <Alert severity="warning" data-testid="boost-flagged">{t('business.boosts.create.preview.flagged', 'This text may not pass review. Please edit it.')}</Alert>
        ) : null}
        {editing ? (
          <Stack spacing={1.5}>
            <TextField label={t('business.boosts.create.preview.headline', 'Headline')} value={editHeadline} onChange={(e) => setEditHeadline(e.target.value)} inputProps={{ maxLength: 40 }} fullWidth />
            <TextField label={t('business.boosts.create.preview.text', 'Ad text')} value={editText} onChange={(e) => setEditText(e.target.value)} inputProps={{ maxLength: 300 }} multiline minRows={3} fullWidth />
            <Stack direction="row" spacing={1}>
              <Button variant="outlined" onClick={() => setEditing(false)} disabled={!!busy}>{t('business.boosts.create.preview.cancel', 'Cancel')}</Button>
              <Button variant="contained" data-testid="boost-edit-save" disabled={!!busy || !editHeadline.trim() || !editText.trim()} onClick={() => void saveEdit()}>
                {t('business.boosts.create.preview.save', 'Save')}
              </Button>
            </Stack>
          </Stack>
        ) : (
          <Stack direction="row" spacing={1}>
            <Button
              variant="outlined"
              data-testid="boost-edit"
              disabled={!shown || !!busy}
              onClick={() => {
                if (!shown) return;
                setEditHeadline(shown.headline);
                setEditText(shown.primary_text);
                setEditing(true);
              }}
            >
              {t('business.boosts.create.preview.edit', 'Edit text')}
            </Button>
            <Button variant="outlined" data-testid="boost-regenerate" disabled={!!busy} onClick={() => void regenerate()}>
              {busy === 'regen' ? <CircularProgress size={18} /> : t('business.boosts.create.preview.regenerate', 'Regenerate')}
            </Button>
          </Stack>
        )}
        <Typography variant="caption" color="text.secondary">{t('business.boosts.create.preview.opensStore', 'Tapping the ad opens your Rendasua store page.')}</Typography>
      </>
    );
    primary = {
      label: fixMode ? t('business.boosts.create.resubmit', 'Send for review again') : t('business.boosts.create.continueToPay', 'Continue to payment'),
      onClick: () => void fromPreview(),
      disabled: !shown || editing || !!busy,
      testId: 'boost-preview-next',
    };
  } else {
    body = (
      <>
        <Typography variant="h5" component="h1">{t('business.boosts.create.pay.title', 'Review and pay')}</Typography>
        <Paper variant="outlined" sx={{ p: 2, borderRadius: 3 }}>
          <Typography fontWeight={600} sx={{ mb: 1 }}>
            {t('business.boosts.create.pay.summary', '{{package}} · {{km}} km around {{name}}', { package: pkgName(pkg), km: radiusKm, name: location?.name ?? '' })}
          </Typography>
          {quote ? <BoostPriceRows adBudget={quote.adBudget} fee={quote.fee} total={quote.total} currency={currency} feePercent={boostFeePercent(quote.adBudget, quote.fee)} /> : null}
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
          title={t('business.boosts.create.pay.wallet', 'Rendasua wallet')}
          hint={t('business.boosts.create.pay.walletHint', 'Paid from your Rendasua balance.')}
          onSelect={() => setPayMethod('wallet')}
        />
      </>
    );
    primary = {
      label: t('business.boosts.create.pay.payAmount', 'Pay {{amount}}', { amount: quote ? money(quote.total) : '' }),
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
      ) : (
        <Stack spacing={2}>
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
        </Stack>
      )}
    </Container>
  );
};

export default BusinessBoostCreatePage;
