import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  CircularProgress,
  Divider,
  FormControl,
  FormControlLabel,
  Grid,
  InputLabel,
  MenuItem,
  Select,
  Stack,
  Switch,
  Tab,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Tabs,
  TextField,
  Typography,
} from '@mui/material';
import React, { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  CountryOnboardingDiffGroup,
  CountryOnboardingExistingPolicy,
  CountryOnboardingLaunchStatus,
  OnboardCountryPayload,
  useCountryOnboardingWizard,
} from '../../hooks/useCountryOnboardingWizard';

type PresetKey = 'SN' | 'CI' | 'GB' | 'KE' | 'custom';

interface WizardFormState {
  name: string;
  code: string;
  currency: string;
  dial: string;
  language: 'en' | 'fr';
  timezone: string;
  region: 'africa' | 'other';
  regions: string;
  item: string;
  restaurant: string;
  service: string;
  tax: string;
  collectTax: boolean;
  delivery: boolean;
  base: string;
  perKm: string;
  maxDelivery: string;
  fast: string;
  failed: string;
  cash: boolean;
  cashCap: string;
  momo: string;
  boost: boolean;
  postal: boolean;
  launch: CountryOnboardingLaunchStatus;
  existingPolicy: CountryOnboardingExistingPolicy;
}

const STRIPE_COUNTRIES = new Set([
  'US', 'CA', 'GB', 'IE', 'FR', 'DE', 'ES', 'IT', 'NL', 'BE', 'LU', 'AT',
  'PT', 'CH', 'SE', 'NO', 'DK', 'FI', 'PL', 'CZ', 'EE', 'LV', 'LT', 'SI',
  'SK', 'GR', 'MT', 'CY', 'HU', 'RO', 'BG', 'HR', 'AU', 'NZ', 'JP', 'SG',
  'HK', 'PH', 'MX', 'AE',
]);

const SENEGAL_PRESET: WizardFormState = {
  name: 'Senegal',
  code: 'SN',
  currency: 'XOF',
  dial: '+221',
  language: 'fr',
  timezone: 'Africa/Dakar',
  region: 'africa',
  regions:
    'Dakar, Thiès Region, Saint-Louis, Diourbel Region, Fatick, Kaffrine, Kaolack, Kolda, Kédougou, Louga, Matam, Sédhiou, Tambacounda Region, Ziguinchor',
  item: '7',
  restaurant: '5',
  service: '100',
  tax: '18',
  collectTax: false,
  delivery: false,
  base: '500',
  perKm: '100',
  maxDelivery: '1000',
  fast: '1500',
  failed: '200',
  cash: true,
  cashCap: '',
  momo: 'none',
  boost: false,
  postal: false,
  launch: 'preview',
  existingPolicy: 'preserve',
};

const PRESETS: Record<PresetKey, WizardFormState> = {
  SN: SENEGAL_PRESET,
  CI: {
    ...SENEGAL_PRESET,
    name: "Côte d'Ivoire",
    code: 'CI',
    dial: '+225',
    timezone: 'Africa/Abidjan',
    regions:
      'Abidjan, Yamoussoukro, Lagunes District, Bas-Sassandra District',
  },
  GB: {
    name: 'United Kingdom',
    code: 'GB',
    currency: 'GBP',
    dial: '+44',
    language: 'en',
    timezone: 'Europe/London',
    region: 'other',
    regions: 'England, Scotland, Wales, Northern Ireland',
    item: '12',
    restaurant: '5',
    service: '0.59',
    tax: '20',
    collectTax: true,
    delivery: true,
    base: '2',
    perKm: '0.50',
    maxDelivery: '12',
    fast: '4',
    failed: '3',
    cash: false,
    cashCap: '',
    momo: 'none',
    boost: true,
    postal: true,
    launch: 'preview',
    existingPolicy: 'preserve',
  },
  KE: {
    ...SENEGAL_PRESET,
    name: 'Kenya',
    code: 'KE',
    currency: 'KES',
    dial: '+254',
    language: 'en',
    timezone: 'Africa/Nairobi',
    regions: 'Nairobi, Mombasa, Kisumu, Nakuru, Kiambu',
    service: '25',
    tax: '16',
    base: '100',
    perKm: '25',
    maxDelivery: '300',
    fast: '300',
    failed: '50',
  },
  custom: {
    ...SENEGAL_PRESET,
    name: 'Ghana',
    code: 'GH',
    currency: 'GHS',
    dial: '+233',
    language: 'en',
    timezone: 'Africa/Accra',
    regions: 'Greater Accra, Ashanti',
    service: '2',
    tax: '15',
    base: '10',
    perKm: '2',
    maxDelivery: '20',
    fast: '30',
    failed: '4',
  },
};

const CURRENCY_CHOICES = [
  'XOF', 'XAF', 'KES', 'GHS', 'NGN', 'CDF', 'ZAR', 'UGX', 'TZS', 'RWF',
  'GBP', 'EUR', 'USD', 'CAD', 'PHP', 'AUD', 'AED', 'MXN',
];

function splitRegions(value: string): string[] {
  return Array.from(
    new Set(
      value
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
    )
  );
}

export const CountryOnboardingWizard: React.FC = () => {
  const { t } = useTranslation();
  const {
    countries,
    loadingCountries,
    preview,
    setPreview,
    loadingPreview,
    committing,
    lifecycleBusyCode,
    error,
    fetchCountries,
    runDryRun,
    commitOnboarding,
    runLifecycleAction,
  } = useCountryOnboardingWizard();

  const [preset, setPreset] = useState<PresetKey>('SN');
  const [form, setForm] = useState<WizardFormState>(PRESETS.SN);
  const [reviewTab, setReviewTab] = useState<'diff' | 'ready' | 'commit'>('diff');
  const [diffGroup, setDiffGroup] = useState<'all' | CountryOnboardingDiffGroup>('all');
  const [commitSuccess, setCommitSuccess] = useState<string | null>(null);

  useEffect(() => {
    void fetchCountries();
  }, [fetchCountries]);

  const code = form.code.trim().toUpperCase();
  const currency = form.currency.trim().toUpperCase();
  const isStripe = STRIPE_COUNTRIES.has(code);
  const effectiveCash = !isStripe || form.cash;

  const updateField = <K extends keyof WizardFormState>(
    key: K,
    value: WizardFormState[K]
  ) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    setPreview(null);
    setCommitSuccess(null);
  };

  const handleSelectPreset = (nextPreset: PresetKey) => {
    setPreset(nextPreset);
    setForm(PRESETS[nextPreset]);
    setPreview(null);
    setCommitSuccess(null);
  };

  const handleCodeChange = (raw: string) => {
    const nextCode = raw.toUpperCase().slice(0, 2);
    const nextIsStripe = STRIPE_COUNTRIES.has(nextCode);
    setForm((prev) => {
      const wasStripe = STRIPE_COUNTRIES.has(prev.code.toUpperCase());
      if (nextIsStripe === wasStripe) {
        return { ...prev, code: nextCode };
      }
      return {
        ...prev,
        code: nextCode,
        cash: !nextIsStripe,
        boost: nextIsStripe,
        delivery: nextIsStripe,
        postal: nextIsStripe,
        collectTax: nextIsStripe,
        momo: 'none',
      };
    });
    setPreview(null);
    setCommitSuccess(null);
  };

  const buildPayload = (): Omit<OnboardCountryPayload, 'dryRun' | 'previewToken'> => ({
    countryCode: code,
    countryName: form.name.trim(),
    existingPolicy: form.existingPolicy,
    launchStatus: form.launch,
    currency,
    dialCode: form.dial.trim(),
    defaultLanguage: form.language,
    timezone: form.timezone.trim(),
    marketRegion: form.region,
    regions: splitRegions(form.regions),
    postalCodeRequired: form.postal,
    commissions: {
      itemPercent: Number(form.item),
      restaurantPercent: Number(form.restaurant),
    },
    serviceFee: Number(form.service),
    tax: {
      collectTax: form.collectTax,
      ratePercent: Number(form.tax),
    },
    delivery: {
      enabled: form.delivery,
      baseFee: Number(form.base),
      perKmFee: Number(form.perKm),
      maxDeliveryFee: Number(form.maxDelivery),
      fastDeliveryFee: Number(form.fast),
      failedDeliveryFee: Number(form.failed),
    },
    cashOnPickup: {
      enabled: effectiveCash,
      maxOrderAmount: form.cashCap.trim() === '' ? null : Number(form.cashCap),
    },
    mobileMoneyProvider: !isStripe && form.momo !== 'none' ? form.momo : null,
    boostEnabled: isStripe && form.boost,
  });

  const handleDryRun = async () => {
    setCommitSuccess(null);
    const res = await runDryRun(buildPayload());
    if (res) {
      setReviewTab('diff');
    }
  };

  const handleCommit = async () => {
    if (!preview?.previewToken) return;
    const res = await commitOnboarding({
      ...buildPayload(),
      previewToken: preview.previewToken,
    });
    if (res && !res.dryRun) {
      setCommitSuccess(
        t('admin.countryOnboardingWizard.commitSuccess', {
          country: res.countryName,
          code: res.countryCode,
          status: res.launchStatus,
          defaultValue: `${res.countryName} (${res.countryCode}) saved in ${res.launchStatus} mode.`,
        })
      );
    }
  };

  const filteredRows = useMemo(() => {
    if (!preview) return [];
    if (diffGroup === 'all') return preview.diffRows;
    return preview.diffRows.filter((r) => r.group === diffGroup);
  }, [preview, diffGroup]);

  const samplePrice = currency === 'XOF' || currency === 'XAF' ? 10000 : 100;
  const itemPct = Number(form.item) || 0;
  const buyerOnlinePrice = samplePrice * (1 + itemPct / 100);

  return (
    <Stack spacing={3}>
      {error && <Alert severity="error">{error}</Alert>}
      {commitSuccess && <Alert severity="success">{commitSuccess}</Alert>}

      {/* Step 1: Choose a country */}
      <Card variant="outlined">
        <CardContent>
          <Stack
            direction={{ xs: 'column', sm: 'row' }}
            justifyContent="space-between"
            alignItems={{ xs: 'flex-start', sm: 'center' }}
            spacing={1}
            mb={2}
          >
            <Typography variant="h6">
              {t(
                'admin.countryOnboardingWizard.step1Title',
                '1. Choose a country'
              )}
            </Typography>
            <Chip
              data-testid="payment-rail-badge"
              color={isStripe ? 'primary' : 'warning'}
              label={
                isStripe
                  ? t(
                      'admin.countryOnboardingWizard.railStripe',
                      'Stripe Connect rail'
                    )
                  : t(
                      'admin.countryOnboardingWizard.railCashOnly',
                      'Non-Stripe rail — Cash at Pickup auto-enabled'
                    )
              }
            />
          </Stack>

          <Grid container spacing={2}>
            <Grid size={{ xs: 12, md: 6 }}>
              <FormControl fullWidth size="small">
                <InputLabel id="wizard-preset-label">
                  {t('admin.countryOnboardingWizard.presetLabel', 'Country preset')}
                </InputLabel>
                <Select
                  labelId="wizard-preset-label"
                  value={preset}
                  label={t('admin.countryOnboardingWizard.presetLabel', 'Country preset')}
                  onChange={(e) => handleSelectPreset(e.target.value as PresetKey)}
                >
                  <MenuItem value="SN">Senegal (SN) — XOF</MenuItem>
                  <MenuItem value="CI">Côte d&apos;Ivoire (CI) — XOF</MenuItem>
                  <MenuItem value="GB">United Kingdom (GB) — GBP</MenuItem>
                  <MenuItem value="KE">Kenya (KE) — KES</MenuItem>
                  <MenuItem value="custom">
                    {t(
                      'admin.countryOnboardingWizard.presetCustom',
                      'Another country — custom details'
                    )}
                  </MenuItem>
                </Select>
              </FormControl>
            </Grid>

            <Grid size={{ xs: 12, sm: 4, md: 2 }}>
              <TextField
                fullWidth
                size="small"
                label={t('admin.countryOnboardingWizard.isoCode', 'ISO code')}
                value={form.code}
                onChange={(e) => handleCodeChange(e.target.value)}
                inputProps={{ maxLength: 2 }}
              />
            </Grid>

            <Grid size={{ xs: 12, sm: 8, md: 4 }}>
              <TextField
                fullWidth
                size="small"
                label={t('admin.countryOnboardingWizard.countryName', 'Country name')}
                value={form.name}
                onChange={(e) => updateField('name', e.target.value)}
              />
            </Grid>

            <Grid size={{ xs: 12, sm: 4, md: 3 }}>
              <FormControl fullWidth size="small">
                <InputLabel id="wizard-currency-label">
                  {t('admin.countryOnboardingWizard.currency', 'Currency')}
                </InputLabel>
                <Select
                  labelId="wizard-currency-label"
                  value={form.currency}
                  label={t('admin.countryOnboardingWizard.currency', 'Currency')}
                  onChange={(e) => updateField('currency', e.target.value)}
                >
                  {CURRENCY_CHOICES.map((c) => (
                    <MenuItem key={c} value={c}>
                      {c}
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>
            </Grid>

            <Grid size={{ xs: 12, sm: 4, md: 3 }}>
              <TextField
                fullWidth
                size="small"
                label={t('admin.countryOnboardingWizard.dialCode', 'Dial code')}
                value={form.dial}
                onChange={(e) => updateField('dial', e.target.value)}
              />
            </Grid>

            <Grid size={{ xs: 12, sm: 4, md: 3 }}>
              <FormControl fullWidth size="small">
                <InputLabel id="wizard-language-label">
                  {t('admin.countryOnboardingWizard.language', 'Default language')}
                </InputLabel>
                <Select
                  labelId="wizard-language-label"
                  value={form.language}
                  label={t('admin.countryOnboardingWizard.language', 'Default language')}
                  onChange={(e) =>
                    updateField('language', e.target.value as 'en' | 'fr')
                  }
                >
                  <MenuItem value="fr">Français (fr)</MenuItem>
                  <MenuItem value="en">English (en)</MenuItem>
                </Select>
              </FormControl>
            </Grid>

            <Grid size={{ xs: 12, sm: 6, md: 3 }}>
              <TextField
                fullWidth
                size="small"
                label={t('admin.countryOnboardingWizard.timezone', 'Timezone')}
                value={form.timezone}
                onChange={(e) => updateField('timezone', e.target.value)}
              />
            </Grid>

            <Grid size={{ xs: 12 }}>
              <TextField
                fullWidth
                size="small"
                multiline
                minRows={2}
                label={t(
                  'admin.countryOnboardingWizard.regionsLabel',
                  'Regions / states (comma-separated)'
                )}
                value={form.regions}
                onChange={(e) => updateField('regions', e.target.value)}
                helperText={t('admin.countryOnboardingWizard.regionsCount', {
                  count: splitRegions(form.regions).length,
                  defaultValue: `${splitRegions(form.regions).length} regions will be seeded.`,
                })}
              />
            </Grid>
          </Grid>
        </CardContent>
      </Card>

      {/* Step 2: Check the defaults */}
      <Card variant="outlined">
        <CardContent>
          <Typography variant="h6" mb={2}>
            {t(
              'admin.countryOnboardingWizard.step2Title',
              '2. Check the defaults'
            )}
          </Typography>

          <Grid container spacing={2}>
            <Grid size={{ xs: 12, sm: 4, md: 3 }}>
              <TextField
                fullWidth
                size="small"
                type="number"
                label={t('admin.countryOnboardingWizard.itemCommission', 'Item commission (%)')}
                value={form.item}
                onChange={(e) => updateField('item', e.target.value)}
              />
            </Grid>
            <Grid size={{ xs: 12, sm: 4, md: 3 }}>
              <TextField
                fullWidth
                size="small"
                type="number"
                label={t('admin.countryOnboardingWizard.restaurantCommission', 'Restaurant commission (%)')}
                value={form.restaurant}
                onChange={(e) => updateField('restaurant', e.target.value)}
              />
            </Grid>
            <Grid size={{ xs: 12, sm: 4, md: 3 }}>
              <TextField
                fullWidth
                size="small"
                type="number"
                label={t('admin.countryOnboardingWizard.serviceFee', {
                  currency,
                  defaultValue: `Service fee (${currency})`,
                })}
                value={form.service}
                onChange={(e) => updateField('service', e.target.value)}
              />
            </Grid>
            <Grid size={{ xs: 12, sm: 4, md: 3 }}>
              <TextField
                fullWidth
                size="small"
                type="number"
                label={t('admin.countryOnboardingWizard.taxRate', 'Tax rate (%)')}
                value={form.tax}
                onChange={(e) => updateField('tax', e.target.value)}
              />
            </Grid>

            <Grid size={{ xs: 12 }}>
              <Divider />
            </Grid>

            <Grid size={{ xs: 12, sm: 6, md: 2.4 }}>
              <TextField
                fullWidth
                size="small"
                type="number"
                label={t('admin.countryOnboardingWizard.baseDelivery', 'Base delivery fee')}
                value={form.base}
                onChange={(e) => updateField('base', e.target.value)}
              />
            </Grid>
            <Grid size={{ xs: 12, sm: 6, md: 2.4 }}>
              <TextField
                fullWidth
                size="small"
                type="number"
                label={t('admin.countryOnboardingWizard.perKmFee', 'Per-km fee')}
                value={form.perKm}
                onChange={(e) => updateField('perKm', e.target.value)}
              />
            </Grid>
            <Grid size={{ xs: 12, sm: 6, md: 2.4 }}>
              <TextField
                fullWidth
                size="small"
                type="number"
                label={t('admin.countryOnboardingWizard.maxDeliveryFee', 'Max delivery fee')}
                value={form.maxDelivery}
                onChange={(e) => updateField('maxDelivery', e.target.value)}
              />
            </Grid>
            <Grid size={{ xs: 12, sm: 6, md: 2.4 }}>
              <TextField
                fullWidth
                size="small"
                type="number"
                label={t('admin.countryOnboardingWizard.fastDeliveryFee', 'Fast delivery fee')}
                value={form.fast}
                onChange={(e) => updateField('fast', e.target.value)}
              />
            </Grid>
            <Grid size={{ xs: 12, sm: 6, md: 2.4 }}>
              <TextField
                fullWidth
                size="small"
                type="number"
                label={t('admin.countryOnboardingWizard.failedDeliveryFee', 'Failed delivery fee')}
                value={form.failed}
                onChange={(e) => updateField('failed', e.target.value)}
              />
            </Grid>

            <Grid size={{ xs: 12 }}>
              <Divider />
            </Grid>

            <Grid size={{ xs: 12, md: 6 }}>
              <Stack spacing={1}>
                <FormControlLabel
                  control={
                    <Switch
                      checked={effectiveCash}
                      disabled={!isStripe}
                      onChange={(e) => updateField('cash', e.target.checked)}
                    />
                  }
                  label={
                    isStripe
                      ? t(
                          'admin.countryOnboardingWizard.cashToggleStripe',
                          'Allow Cash at Pickup'
                        )
                      : t(
                          'admin.countryOnboardingWizard.cashToggleForced',
                          'Cash at Pickup (required for non-Stripe countries)'
                        )
                  }
                />
                <FormControlLabel
                  control={
                    <Switch
                      checked={form.delivery}
                      onChange={(e) => updateField('delivery', e.target.checked)}
                    />
                  }
                  label={t(
                    'admin.countryOnboardingWizard.deliveryEnabled',
                    'Enable delivery at launch (off = pickup-first)'
                  )}
                />
                <FormControlLabel
                  control={
                    <Switch
                      checked={form.collectTax}
                      onChange={(e) => updateField('collectTax', e.target.checked)}
                    />
                  }
                  label={t(
                    'admin.countryOnboardingWizard.collectTax',
                    'Collect tax at checkout'
                  )}
                />
                <FormControlLabel
                  control={
                    <Switch
                      checked={form.postal}
                      onChange={(e) => updateField('postal', e.target.checked)}
                    />
                  }
                  label={t(
                    'admin.countryOnboardingWizard.postalRequired',
                    'Require postal code'
                  )}
                />
                <FormControlLabel
                  control={
                    <Switch
                      checked={isStripe && form.boost}
                      disabled={!isStripe}
                      onChange={(e) => updateField('boost', e.target.checked)}
                    />
                  }
                  label={t(
                    'admin.countryOnboardingWizard.boostEnabled',
                    'Enable paid boosts (Stripe rail only)'
                  )}
                />
              </Stack>
            </Grid>

            <Grid size={{ xs: 12, md: 6 }}>
              <Stack spacing={2}>
                <TextField
                  fullWidth
                  size="small"
                  type="number"
                  label={t(
                    'admin.countryOnboardingWizard.cashCapLabel',
                    'Max cash order amount (blank = no cap)'
                  )}
                  value={form.cashCap}
                  onChange={(e) => updateField('cashCap', e.target.value)}
                />
                {!isStripe && (
                  <FormControl fullWidth size="small">
                    <InputLabel id="wizard-momo-label">
                      {t(
                        'admin.countryOnboardingWizard.momoProvider',
                        'Planned Mobile Money provider (stored inactive)'
                      )}
                    </InputLabel>
                    <Select
                      labelId="wizard-momo-label"
                      value={form.momo}
                      label={t(
                        'admin.countryOnboardingWizard.momoProvider',
                        'Planned Mobile Money provider (stored inactive)'
                      )}
                      onChange={(e) => updateField('momo', e.target.value)}
                    >
                      <MenuItem value="none">None (Cash at Pickup only)</MenuItem>
                      <MenuItem value="wave">Wave (inactive)</MenuItem>
                      <MenuItem value="orange">Orange Money (inactive)</MenuItem>
                      <MenuItem value="mtn">MTN MoMo (inactive)</MenuItem>
                      <MenuItem value="mpesa">M-Pesa (inactive)</MenuItem>
                    </Select>
                  </FormControl>
                )}

                <FormControl fullWidth size="small">
                  <InputLabel id="wizard-launch-label">
                    {t('admin.countryOnboardingWizard.launchMode', 'Launch mode')}
                  </InputLabel>
                  <Select
                    labelId="wizard-launch-label"
                    value={form.launch}
                    label={t('admin.countryOnboardingWizard.launchMode', 'Launch mode')}
                    onChange={(e) =>
                      updateField(
                        'launch',
                        e.target.value as CountryOnboardingLaunchStatus
                      )
                    }
                  >
                    <MenuItem value="preview">
                      {t(
                        'admin.countryOnboardingWizard.launchPreview',
                        'Save as preview (hidden until launched)'
                      )}
                    </MenuItem>
                    <MenuItem value="live">
                      {t(
                        'admin.countryOnboardingWizard.launchLive',
                        'Launch live immediately'
                      )}
                    </MenuItem>
                  </Select>
                </FormControl>

                <FormControl fullWidth size="small">
                  <InputLabel id="wizard-policy-label">
                    {t(
                      'admin.countryOnboardingWizard.existingPolicy',
                      'If rows already exist'
                    )}
                  </InputLabel>
                  <Select
                    labelId="wizard-policy-label"
                    value={form.existingPolicy}
                    label={t(
                      'admin.countryOnboardingWizard.existingPolicy',
                      'If rows already exist'
                    )}
                    onChange={(e) =>
                      updateField(
                        'existingPolicy',
                        e.target.value as CountryOnboardingExistingPolicy
                      )
                    }
                  >
                    <MenuItem value="preserve">
                      {t(
                        'admin.countryOnboardingWizard.policyPreserve',
                        'Keep existing rows (fill missing only)'
                      )}
                    </MenuItem>
                    <MenuItem value="update">
                      {t(
                        'admin.countryOnboardingWizard.policyUpdate',
                        'Update existing rows to match form'
                      )}
                    </MenuItem>
                  </Select>
                </FormControl>
              </Stack>
            </Grid>

            <Grid size={{ xs: 12 }}>
              <Alert severity="info">
                <strong>
                  {t(
                    'admin.countryOnboardingWizard.exampleOrderTitle',
                    'Example pricing:'
                  )}
                </strong>{' '}
                {effectiveCash
                  ? t('admin.countryOnboardingWizard.exampleCashOrder', {
                      price: `${samplePrice} ${currency}`,
                      online: `${buyerOnlinePrice.toFixed(0)} ${currency}`,
                      defaultValue: `Cash at Pickup: business lists ${samplePrice} ${currency} → buyer pays ${samplePrice} ${currency} in cash at pickup (0% commission). Online rail (when active): buyer sees ${buyerOnlinePrice.toFixed(0)} ${currency} + ${form.service} ${currency} service fee.`,
                    })
                  : t('admin.countryOnboardingWizard.exampleOnlineOrder', {
                      price: `${samplePrice} ${currency}`,
                      online: `${buyerOnlinePrice.toFixed(2)} ${currency}`,
                      fee: `${form.service} ${currency}`,
                      defaultValue: `Business lists ${samplePrice} ${currency} → buyer sees ${buyerOnlinePrice.toFixed(2)} ${currency} + ${form.service} ${currency} service fee.`,
                    })}
              </Alert>
            </Grid>

            <Grid size={{ xs: 12 }}>
              <Button
                variant="contained"
                onClick={() => void handleDryRun()}
                disabled={loadingPreview}
              >
                {loadingPreview
                  ? t('admin.countryOnboardingWizard.runningPreview', 'Running dry-run preview...')
                  : t('admin.countryOnboardingWizard.runPreview', 'Review country setup (dry run)')}
              </Button>
            </Grid>
          </Grid>
        </CardContent>
      </Card>

      {/* Step 3: Review and create */}
      {preview && (
        <Card variant="outlined">
          <CardContent>
            <Typography variant="h6" mb={1}>
              {t(
                'admin.countryOnboardingWizard.step3Title',
                '3. Review and create'
              )}
            </Typography>

            {preview.validationErrors.length > 0 && (
              <Alert severity="warning" sx={{ mb: 2 }}>
                {preview.validationErrors.join(' ')}
              </Alert>
            )}

            <Tabs
              value={reviewTab}
              onChange={(_, v) => setReviewTab(v)}
              sx={{ mb: 2 }}
            >
              <Tab
                value="diff"
                label={t('admin.countryOnboardingWizard.tabDiff', 'Config preview')}
              />
              <Tab
                value="ready"
                label={t('admin.countryOnboardingWizard.tabReady', 'Readiness checklist')}
              />
              <Tab
                value="commit"
                label={t('admin.countryOnboardingWizard.tabCommit', 'Create country')}
              />
            </Tabs>

            {reviewTab === 'diff' && (
              <Box>
                <Stack direction="row" spacing={1} flexWrap="wrap" mb={2}>
                  <Chip
                    label={`Create: ${preview.counts.create}`}
                    color="success"
                    size="small"
                  />
                  <Chip
                    label={`Update: ${preview.counts.update}`}
                    color="warning"
                    size="small"
                  />
                  <Chip
                    label={`Keep existing: ${preview.counts.keepExisting}`}
                    size="small"
                  />
                  <Chip
                    label={`Unchanged / Shared: ${preview.counts.unchanged + preview.counts.reuseShared}`}
                    size="small"
                  />
                  {(['all', 'country', 'pricing', 'delivery', 'payments'] as const).map(
                    (g) => (
                      <Button
                        key={g}
                        size="small"
                        variant={diffGroup === g ? 'contained' : 'text'}
                        onClick={() => setDiffGroup(g)}
                      >
                        {g}
                      </Button>
                    )
                  )}
                </Stack>

                <TableContainer>
                  <Table size="small">
                    <TableHead>
                      <TableRow>
                        <TableCell>Table</TableCell>
                        <TableCell>Action</TableCell>
                        <TableCell>Rows</TableCell>
                        <TableCell>Configuration</TableCell>
                      </TableRow>
                    </TableHead>
                    <TableBody>
                      {filteredRows.map((row) => (
                        <TableRow key={row.id}>
                          <TableCell>
                            <code>{row.table}</code>
                          </TableCell>
                          <TableCell>
                            <Chip
                              size="small"
                              label={row.action}
                              color={
                                row.action === 'Create'
                                  ? 'success'
                                  : row.action === 'Update'
                                    ? 'warning'
                                    : 'default'
                              }
                            />
                          </TableCell>
                          <TableCell>{row.count}</TableCell>
                          <TableCell>{row.value}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </TableContainer>
              </Box>
            )}

            {reviewTab === 'ready' && (
              <Stack spacing={1.5}>
                {preview.readinessChecks.map((chk) => (
                  <Alert
                    key={chk.id}
                    severity={
                      chk.status === 'ready'
                        ? 'success'
                        : chk.status === 'warning'
                          ? 'warning'
                          : 'error'
                    }
                  >
                    <strong>{chk.label}:</strong> {chk.detail}
                  </Alert>
                ))}
              </Stack>
            )}

            {reviewTab === 'commit' && (
              <Stack spacing={2}>
                <Typography variant="body2" color="text.secondary">
                  {t(
                    'admin.countryOnboardingWizard.commitExplanation',
                    'All rows and the audit log entry will commit atomically in one transaction using the verified preview token.'
                  )}
                </Typography>
                <Box>
                  <Button
                    variant="contained"
                    color="primary"
                    disabled={
                      committing || preview.validationErrors.length > 0
                    }
                    onClick={() => void handleCommit()}
                  >
                    {committing
                      ? t('admin.countryOnboardingWizard.committing', 'Creating country...')
                      : t('admin.countryOnboardingWizard.commitButton', {
                          country: preview.countryName,
                          defaultValue: `Create ${preview.countryName} configuration`,
                        })}
                  </Button>
                </Box>
              </Stack>
            )}
          </CardContent>
        </Card>
      )}

      {/* Configured countries lifecycle table */}
      <Card variant="outlined">
        <CardContent>
          <Stack
            direction="row"
            justifyContent="space-between"
            alignItems="center"
            mb={2}
          >
            <Typography variant="h6">
              {t(
                'admin.countryOnboardingWizard.configuredTitle',
                'Configured countries'
              )}
            </Typography>
            {loadingCountries && <CircularProgress size={20} />}
          </Stack>

          <TableContainer>
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell>Country</TableCell>
                  <TableCell>Currency</TableCell>
                  <TableCell>Rail</TableCell>
                  <TableCell>Cash at Pickup</TableCell>
                  <TableCell>Status</TableCell>
                  <TableCell>Regions</TableCell>
                  <TableCell align="right">Actions</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {countries.map((c) => (
                  <TableRow key={c.countryCode}>
                    <TableCell>
                      <strong>{c.countryName}</strong> ({c.countryCode})
                    </TableCell>
                    <TableCell>{c.defaultCurrency}</TableCell>
                    <TableCell>{c.paymentRail}</TableCell>
                    <TableCell>
                      <Chip
                        size="small"
                        color={c.cashAtPickupEnabled ? 'success' : 'default'}
                        label={c.cashAtPickupEnabled ? 'Enabled' : 'Off'}
                      />
                    </TableCell>
                    <TableCell>
                      <Chip
                        size="small"
                        color={
                          c.launchStatus === 'live'
                            ? 'success'
                            : c.launchStatus === 'preview'
                              ? 'info'
                              : 'warning'
                        }
                        label={c.launchStatus}
                      />
                    </TableCell>
                    <TableCell>
                      {c.activeRegionsCount}/{c.regionsCount}
                    </TableCell>
                    <TableCell align="right">
                      <Stack direction="row" spacing={1} justifyContent="flex-end">
                        {c.launchStatus !== 'live' && (
                          <Button
                            size="small"
                            variant="outlined"
                            disabled={lifecycleBusyCode === c.countryCode}
                            onClick={() =>
                              void runLifecycleAction(c.countryCode, 'launch')
                            }
                          >
                            Launch
                          </Button>
                        )}
                        {c.launchStatus === 'live' && (
                          <Button
                            size="small"
                            variant="outlined"
                            color="warning"
                            disabled={lifecycleBusyCode === c.countryCode}
                            onClick={() =>
                              void runLifecycleAction(c.countryCode, 'pause')
                            }
                          >
                            Pause
                          </Button>
                        )}
                        {c.launchStatus === 'preview' && (
                          <Button
                            size="small"
                            variant="text"
                            color="error"
                            disabled={lifecycleBusyCode === c.countryCode}
                            onClick={() =>
                              void runLifecycleAction(c.countryCode, 'rollback')
                            }
                          >
                            Rollback
                          </Button>
                        )}
                      </Stack>
                    </TableCell>
                  </TableRow>
                ))}
                {!loadingCountries && countries.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={7}>
                      <Typography variant="body2" color="text.secondary">
                        No countries loaded yet.
                      </Typography>
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </TableContainer>
        </CardContent>
      </Card>
    </Stack>
  );
};

export default CountryOnboardingWizard;
