import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  FormControl,
  FormControlLabel,
  Grid,
  IconButton,
  InputLabel,
  MenuItem,
  Select,
  Stack,
  Switch,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import EditIcon from '@mui/icons-material/Edit';
import AddIcon from '@mui/icons-material/Add';
import React, { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  bpsToPercent,
  type CollectionFeeBearer,
  computeNetMarginPreview,
  type DisbursementFeeBearer,
  type PaymentMethodFeeConfig,
  percentToBps,
  usePaymentMethodFees,
} from '../../hooks/usePaymentMethodFees';
import { useApiClient } from '../../hooks/useApiClient';

interface CountryCommissionInfo {
  countryCode: string;
  countryName: string;
  defaultCurrency: string;
  defaultItemCommissionBps?: number;
  marketRegion?: 'africa' | 'other';
}

interface FeeFormState {
  id: string | null;
  countryCode: string;
  provider: string;
  network: string;
  currency: string;
  collectionFeeBearer: CollectionFeeBearer;
  disbursementFeeBearer: DisbursementFeeBearer;
  collectionRatePercent: string;
  disbursementRatePercent: string;
  collectionFixedFee: string;
  collectionMinFee: string;
  collectionMaxFee: string;
  disbursementFixedFee: string;
  disbursementMinFee: string;
  disbursementMaxFee: string;
  isActive: boolean;
  notes: string;
}

const EMPTY_FORM: FeeFormState = {
  id: null,
  countryCode: 'CD',
  provider: 'pawapay',
  network: 'DEFAULT',
  currency: 'CDF',
  collectionFeeBearer: 'PLATFORM',
  disbursementFeeBearer: 'PLATFORM',
  collectionRatePercent: '0',
  disbursementRatePercent: '0',
  collectionFixedFee: '0',
  collectionMinFee: '',
  collectionMaxFee: '',
  disbursementFixedFee: '0',
  disbursementMinFee: '',
  disbursementMaxFee: '',
  isActive: true,
  notes: '',
};

function bearerChipColor(
  bearer: CollectionFeeBearer | DisbursementFeeBearer
): 'default' | 'primary' | 'secondary' | 'warning' {
  if (bearer === 'PLATFORM') return 'primary';
  if (bearer === 'CUSTOMER') return 'secondary';
  return 'warning';
}

function parseOptionalNumber(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const n = Number(trimmed);
  return Number.isFinite(n) ? n : null;
}

export const PaymentMethodFeesPanel: React.FC = () => {
  const { t } = useTranslation();
  const apiClient = useApiClient();
  const {
    configs,
    loading,
    saving,
    error,
    fetchConfigs,
    upsertConfig,
    updateConfig,
    toggleActive,
  } = usePaymentMethodFees();

  const [countryFilter, setCountryFilter] = useState<string>('ALL');
  const [countriesInfo, setCountriesInfo] = useState<CountryCommissionInfo[]>([]);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [form, setForm] = useState<FeeFormState>(EMPTY_FORM);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    void fetchConfigs();
    let cancelled = false;
    apiClient
      .get<{ success: boolean; countries?: CountryCommissionInfo[] }>('/admin/countries')
      .then((res) => {
        if (!cancelled) {
          setCountriesInfo(res.data.countries ?? []);
        }
      })
      .catch(() => {
        // Non-blocking: fallback commission bps will be used if country list fails.
      });
    return () => {
      cancelled = true;
    };
  }, [apiClient, fetchConfigs]);

  const commissionBpsByCountry = useMemo(() => {
    const map = new Map<string, number>();
    for (const c of countriesInfo) {
      map.set(
        c.countryCode.toUpperCase(),
        c.defaultItemCommissionBps ?? (c.marketRegion === 'other' ? 1200 : 700)
      );
    }
    return map;
  }, [countriesInfo]);

  const availableCountries = useMemo(() => {
    const codes = new Set<string>();
    for (const c of configs) codes.add(c.countryCode);
    for (const c of countriesInfo) codes.add(c.countryCode.toUpperCase());
    return Array.from(codes).sort();
  }, [configs, countriesInfo]);

  const filteredConfigs = useMemo(() => {
    if (countryFilter === 'ALL') return configs;
    return configs.filter((c) => c.countryCode === countryFilter);
  }, [configs, countryFilter]);

  const getItemCommissionBps = (countryCode: string): number => {
    const code = countryCode.trim().toUpperCase();
    return commissionBpsByCountry.get(code) ?? (code === 'CA' || code === 'US' ? 1200 : 700);
  };

  const openCreateDialog = () => {
    setFormError(null);
    setForm({
      ...EMPTY_FORM,
      countryCode: countryFilter !== 'ALL' ? countryFilter : 'CD',
    });
    setDialogOpen(true);
  };

  const openEditDialog = (cfg: PaymentMethodFeeConfig) => {
    setFormError(null);
    setForm({
      id: cfg.id,
      countryCode: cfg.countryCode,
      provider: cfg.provider,
      network: cfg.network,
      currency: cfg.currency,
      collectionFeeBearer: cfg.collectionFeeBearer,
      disbursementFeeBearer: cfg.disbursementFeeBearer,
      collectionRatePercent: bpsToPercent(cfg.collectionFeeRateBps),
      disbursementRatePercent: bpsToPercent(cfg.disbursementFeeRateBps),
      collectionFixedFee: String(cfg.collectionFixedFee ?? 0),
      collectionMinFee: cfg.collectionMinFee != null ? String(cfg.collectionMinFee) : '',
      collectionMaxFee: cfg.collectionMaxFee != null ? String(cfg.collectionMaxFee) : '',
      disbursementFixedFee: String(cfg.disbursementFixedFee ?? 0),
      disbursementMinFee:
        cfg.disbursementMinFee != null ? String(cfg.disbursementMinFee) : '',
      disbursementMaxFee:
        cfg.disbursementMaxFee != null ? String(cfg.disbursementMaxFee) : '',
      isActive: cfg.isActive,
      notes: cfg.notes ?? '',
    });
    setDialogOpen(true);
  };

  const dialogMarginPreview = useMemo(() => {
    return computeNetMarginPreview({
      itemCommissionBps: getItemCommissionBps(form.countryCode),
      collectionFeeRateBps: percentToBps(form.collectionRatePercent),
      collectionFeeBearer: form.collectionFeeBearer,
      disbursementFeeRateBps: percentToBps(form.disbursementRatePercent),
      disbursementFeeBearer: form.disbursementFeeBearer,
    });
  }, [
    form.countryCode,
    form.collectionRatePercent,
    form.collectionFeeBearer,
    form.disbursementRatePercent,
    form.disbursementFeeBearer,
    commissionBpsByCountry,
  ]);

  const handleSave = async () => {
    setFormError(null);
    const colMin = parseOptionalNumber(form.collectionMinFee);
    const colMax = parseOptionalNumber(form.collectionMaxFee);
    const disbMin = parseOptionalNumber(form.disbursementMinFee);
    const disbMax = parseOptionalNumber(form.disbursementMaxFee);

    if (!form.countryCode.trim() || form.countryCode.trim().length !== 2) {
      setFormError(
        t(
          'admin.paymentMethodFees.validationCountry',
          'Country code must be a 2-letter ISO code (e.g. CD, CM, GA, CA).'
        )
      );
      return;
    }
    if (!form.provider.trim()) {
      setFormError(
        t('admin.paymentMethodFees.validationProvider', 'Provider is required.')
      );
      return;
    }
    if (!form.currency.trim() || form.currency.trim().length !== 3) {
      setFormError(
        t(
          'admin.paymentMethodFees.validationCurrency',
          'Currency must be a 3-letter ISO code (e.g. CDF, USD, XAF, CAD).'
        )
      );
      return;
    }
    if (colMin != null && colMax != null && colMax < colMin) {
      setFormError(
        t(
          'admin.paymentMethodFees.validationCollectionMinMax',
          'Collection max fee must be greater than or equal to min fee.'
        )
      );
      return;
    }
    if (disbMin != null && disbMax != null && disbMax < disbMin) {
      setFormError(
        t(
          'admin.paymentMethodFees.validationDisbursementMinMax',
          'Disbursement max fee must be greater than or equal to min fee.'
        )
      );
      return;
    }

    const payload = {
      countryCode: form.countryCode.trim().toUpperCase(),
      provider: form.provider.trim().toLowerCase(),
      network: form.network.trim().toUpperCase() || 'DEFAULT',
      currency: form.currency.trim().toUpperCase(),
      collectionFeeBearer: form.collectionFeeBearer,
      disbursementFeeBearer: form.disbursementFeeBearer,
      collectionFeeRateBps: percentToBps(form.collectionRatePercent),
      disbursementFeeRateBps: percentToBps(form.disbursementRatePercent),
      collectionFixedFee: Math.max(0, Number(form.collectionFixedFee) || 0),
      collectionMinFee: colMin,
      collectionMaxFee: colMax,
      disbursementFixedFee: Math.max(0, Number(form.disbursementFixedFee) || 0),
      disbursementMinFee: disbMin,
      disbursementMaxFee: disbMax,
      isActive: form.isActive,
      notes: form.notes.trim() || null,
    };

    try {
      if (form.id) {
        await updateConfig(form.id, payload);
      } else {
        await upsertConfig(payload);
      }
      setDialogOpen(false);
    } catch {
      // Error surfaced via hook error state
    }
  };

  const formatFeeSummary = (
    rateBps: number,
    fixedFee: number,
    minFee: number | null,
    maxFee: number | null,
    currency: string
  ) => {
    const parts = [`${bpsToPercent(rateBps)}%`];
    if (fixedFee > 0) parts.push(`+ ${fixedFee} ${currency}`);
    const bounds: string[] = [];
    if (minFee != null) bounds.push(`min ${minFee}`);
    if (maxFee != null) bounds.push(`max ${maxFee}`);
    return bounds.length ? `${parts.join(' ')} (${bounds.join(', ')})` : parts.join(' ');
  };

  return (
    <Card>
      <CardContent>
        <Stack
          direction={{ xs: 'column', sm: 'row' }}
          justifyContent="space-between"
          alignItems={{ xs: 'stretch', sm: 'center' }}
          spacing={2}
          sx={{ mb: 3 }}
        >
          <Box>
            <Typography variant="h6">
              {t('admin.paymentMethodFees.title', 'Payment method fees')}
            </Typography>
            <Typography variant="body2" color="text.secondary">
              {t(
                'admin.paymentMethodFees.subtitle',
                'Configure collection and disbursement fees independently per country, provider, network, and currency.'
              )}
            </Typography>
          </Box>
          <Stack direction="row" spacing={2} alignItems="center">
            <FormControl size="small" sx={{ minWidth: 160 }}>
              <InputLabel>
                {t('admin.paymentMethodFees.filterCountry', 'Country')}
              </InputLabel>
              <Select
                label={t('admin.paymentMethodFees.filterCountry', 'Country')}
                value={countryFilter}
                onChange={(e) => setCountryFilter(e.target.value)}
                data-testid="payment-fees-country-filter"
              >
                <MenuItem value="ALL">
                  {t('admin.paymentMethodFees.allCountries', 'All countries')}
                </MenuItem>
                {availableCountries.map((code) => (
                  <MenuItem key={code} value={code}>
                    {code}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
            <Button
              variant="contained"
              startIcon={<AddIcon />}
              onClick={openCreateDialog}
              data-testid="add-payment-fee-button"
            >
              {t('admin.paymentMethodFees.addConfig', 'Add fee config')}
            </Button>
          </Stack>
        </Stack>

        {error && (
          <Alert severity="error" sx={{ mb: 2 }}>
            {error}
          </Alert>
        )}

        {loading ? (
          <Box sx={{ display: 'flex', justifyContent: 'center', py: 4 }}>
            <CircularProgress size={28} />
          </Box>
        ) : filteredConfigs.length === 0 ? (
          <Alert severity="info">
            {t(
              'admin.paymentMethodFees.empty',
              'No payment method fee configurations found for this filter.'
            )}
          </Alert>
        ) : (
          <TableContainer>
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell>{t('admin.paymentMethodFees.colCountry', 'Country')}</TableCell>
                  <TableCell>{t('admin.paymentMethodFees.colProvider', 'Provider')}</TableCell>
                  <TableCell>{t('admin.paymentMethodFees.colNetwork', 'Network')}</TableCell>
                  <TableCell>{t('admin.paymentMethodFees.colCurrency', 'Currency')}</TableCell>
                  <TableCell>{t('admin.paymentMethodFees.colCollection', 'Collection')}</TableCell>
                  <TableCell>
                    {t('admin.paymentMethodFees.colDisbursement', 'Disbursement')}
                  </TableCell>
                  <TableCell>
                    {t('admin.paymentMethodFees.colNetMargin', 'Net margin preview')}
                  </TableCell>
                  <TableCell>{t('admin.paymentMethodFees.colActive', 'Active')}</TableCell>
                  <TableCell align="right">
                    {t('admin.paymentMethodFees.colActions', 'Actions')}
                  </TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {filteredConfigs.map((cfg) => {
                  const margin = computeNetMarginPreview({
                    itemCommissionBps: getItemCommissionBps(cfg.countryCode),
                    collectionFeeRateBps: cfg.collectionFeeRateBps,
                    collectionFeeBearer: cfg.collectionFeeBearer,
                    disbursementFeeRateBps: cfg.disbursementFeeRateBps,
                    disbursementFeeBearer: cfg.disbursementFeeBearer,
                  });
                  const marginColor =
                    margin.netMarginBps <= 0
                      ? 'error'
                      : margin.netMarginBps < 200
                        ? 'warning'
                        : 'success';

                  return (
                    <TableRow key={cfg.id} hover>
                      <TableCell>
                        <Typography variant="body2" fontWeight={600}>
                          {cfg.countryCode}
                        </Typography>
                      </TableCell>
                      <TableCell>{cfg.provider}</TableCell>
                      <TableCell>
                        <Typography variant="caption" sx={{ fontFamily: 'monospace' }}>
                          {cfg.network}
                        </Typography>
                      </TableCell>
                      <TableCell>{cfg.currency}</TableCell>
                      <TableCell>
                        <Stack spacing={0.5} alignItems="flex-start">
                          <Typography variant="body2">
                            {formatFeeSummary(
                              cfg.collectionFeeRateBps,
                              cfg.collectionFixedFee,
                              cfg.collectionMinFee,
                              cfg.collectionMaxFee,
                              cfg.currency
                            )}
                          </Typography>
                          <Chip
                            size="small"
                            label={cfg.collectionFeeBearer}
                            color={bearerChipColor(cfg.collectionFeeBearer)}
                            variant="outlined"
                          />
                        </Stack>
                      </TableCell>
                      <TableCell>
                        <Stack spacing={0.5} alignItems="flex-start">
                          <Typography variant="body2">
                            {formatFeeSummary(
                              cfg.disbursementFeeRateBps,
                              cfg.disbursementFixedFee,
                              cfg.disbursementMinFee,
                              cfg.disbursementMaxFee,
                              cfg.currency
                            )}
                          </Typography>
                          <Chip
                            size="small"
                            label={cfg.disbursementFeeBearer}
                            color={bearerChipColor(cfg.disbursementFeeBearer)}
                            variant="outlined"
                          />
                        </Stack>
                      </TableCell>
                      <TableCell>
                        <Tooltip
                          title={t(
                            'admin.paymentMethodFees.marginTooltip',
                            'Item commission {{commission}}% minus platform-borne payment fees {{cost}}%',
                            {
                              commission: bpsToPercent(margin.itemCommissionBps),
                              cost: bpsToPercent(margin.totalPlatformPaymentCostBps),
                            }
                          )}
                        >
                          <Chip
                            size="small"
                            color={marginColor}
                            label={`${bpsToPercent(margin.netMarginBps)}%`}
                          />
                        </Tooltip>
                      </TableCell>
                      <TableCell>
                        <Switch
                          size="small"
                          checked={cfg.isActive}
                          onChange={(_, checked) => void toggleActive(cfg.id, checked)}
                          inputProps={{
                            'aria-label': `Toggle ${cfg.countryCode} ${cfg.provider} ${cfg.network}`,
                          }}
                        />
                      </TableCell>
                      <TableCell align="right">
                        <IconButton
                          size="small"
                          onClick={() => openEditDialog(cfg)}
                          aria-label={t('admin.paymentMethodFees.edit', 'Edit')}
                        >
                          <EditIcon fontSize="small" />
                        </IconButton>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </TableContainer>
        )}

        <Dialog
          open={dialogOpen}
          onClose={() => setDialogOpen(false)}
          maxWidth="md"
          fullWidth
        >
          <DialogTitle>
            {form.id
              ? t('admin.paymentMethodFees.editTitle', 'Edit payment method fee')
              : t('admin.paymentMethodFees.createTitle', 'Add payment method fee')}
          </DialogTitle>
          <DialogContent dividers>
            {formError && (
              <Alert severity="error" sx={{ mb: 2 }}>
                {formError}
              </Alert>
            )}

            <Grid container spacing={2} sx={{ mb: 2 }}>
              <Grid size={{ xs: 6, sm: 3 }}>
                <TextField
                  label={t('admin.paymentMethodFees.colCountry', 'Country')}
                  value={form.countryCode}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, countryCode: e.target.value.toUpperCase() }))
                  }
                  disabled={Boolean(form.id)}
                  fullWidth
                  size="small"
                  inputProps={{ maxLength: 2 }}
                />
              </Grid>
              <Grid size={{ xs: 6, sm: 3 }}>
                <TextField
                  label={t('admin.paymentMethodFees.colProvider', 'Provider')}
                  value={form.provider}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, provider: e.target.value.toLowerCase() }))
                  }
                  disabled={Boolean(form.id)}
                  fullWidth
                  size="small"
                />
              </Grid>
              <Grid size={{ xs: 6, sm: 3 }}>
                <TextField
                  label={t('admin.paymentMethodFees.colNetwork', 'Network')}
                  value={form.network}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, network: e.target.value.toUpperCase() }))
                  }
                  disabled={Boolean(form.id)}
                  fullWidth
                  size="small"
                />
              </Grid>
              <Grid size={{ xs: 6, sm: 3 }}>
                <TextField
                  label={t('admin.paymentMethodFees.colCurrency', 'Currency')}
                  value={form.currency}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, currency: e.target.value.toUpperCase() }))
                  }
                  disabled={Boolean(form.id)}
                  fullWidth
                  size="small"
                  inputProps={{ maxLength: 3 }}
                />
              </Grid>
            </Grid>

            <Divider sx={{ my: 2 }} />
            <Typography variant="subtitle2" gutterBottom>
              {t('admin.paymentMethodFees.collectionSection', 'Collection fee')}
            </Typography>
            <Grid container spacing={2} sx={{ mb: 2 }}>
              <Grid size={{ xs: 12, sm: 4 }}>
                <FormControl fullWidth size="small">
                  <InputLabel>
                    {t('admin.paymentMethodFees.bearerLabel', 'Fee bearer')}
                  </InputLabel>
                  <Select
                    label={t('admin.paymentMethodFees.bearerLabel', 'Fee bearer')}
                    value={form.collectionFeeBearer}
                    onChange={(e) =>
                      setForm((f) => ({
                        ...f,
                        collectionFeeBearer: e.target.value as CollectionFeeBearer,
                      }))
                    }
                  >
                    <MenuItem value="PLATFORM">PLATFORM</MenuItem>
                    <MenuItem value="MERCHANT">MERCHANT</MenuItem>
                    <MenuItem value="CUSTOMER">CUSTOMER</MenuItem>
                  </Select>
                </FormControl>
              </Grid>
              <Grid size={{ xs: 6, sm: 2 }}>
                <TextField
                  label={t('admin.paymentMethodFees.ratePercent', 'Rate (%)')}
                  type="number"
                  value={form.collectionRatePercent}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, collectionRatePercent: e.target.value }))
                  }
                  fullWidth
                  size="small"
                  inputProps={{ min: 0, max: 100, step: 0.01 }}
                />
              </Grid>
              <Grid size={{ xs: 6, sm: 2 }}>
                <TextField
                  label={t('admin.paymentMethodFees.fixedFee', 'Fixed')}
                  type="number"
                  value={form.collectionFixedFee}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, collectionFixedFee: e.target.value }))
                  }
                  fullWidth
                  size="small"
                  inputProps={{ min: 0, step: 0.01 }}
                />
              </Grid>
              <Grid size={{ xs: 6, sm: 2 }}>
                <TextField
                  label={t('admin.paymentMethodFees.minFee', 'Min')}
                  type="number"
                  value={form.collectionMinFee}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, collectionMinFee: e.target.value }))
                  }
                  fullWidth
                  size="small"
                  inputProps={{ min: 0, step: 0.01 }}
                />
              </Grid>
              <Grid size={{ xs: 6, sm: 2 }}>
                <TextField
                  label={t('admin.paymentMethodFees.maxFee', 'Max')}
                  type="number"
                  value={form.collectionMaxFee}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, collectionMaxFee: e.target.value }))
                  }
                  fullWidth
                  size="small"
                  inputProps={{ min: 0, step: 0.01 }}
                />
              </Grid>
            </Grid>

            <Divider sx={{ my: 2 }} />
            <Typography variant="subtitle2" gutterBottom>
              {t('admin.paymentMethodFees.disbursementSection', 'Disbursement fee')}
            </Typography>
            <Grid container spacing={2} sx={{ mb: 2 }}>
              <Grid size={{ xs: 12, sm: 4 }}>
                <FormControl fullWidth size="small">
                  <InputLabel>
                    {t('admin.paymentMethodFees.bearerLabel', 'Fee bearer')}
                  </InputLabel>
                  <Select
                    label={t('admin.paymentMethodFees.bearerLabel', 'Fee bearer')}
                    value={form.disbursementFeeBearer}
                    onChange={(e) =>
                      setForm((f) => ({
                        ...f,
                        disbursementFeeBearer: e.target.value as DisbursementFeeBearer,
                      }))
                    }
                  >
                    <MenuItem value="PLATFORM">PLATFORM</MenuItem>
                    <MenuItem value="MERCHANT">MERCHANT</MenuItem>
                  </Select>
                </FormControl>
              </Grid>
              <Grid size={{ xs: 6, sm: 2 }}>
                <TextField
                  label={t('admin.paymentMethodFees.ratePercent', 'Rate (%)')}
                  type="number"
                  value={form.disbursementRatePercent}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, disbursementRatePercent: e.target.value }))
                  }
                  fullWidth
                  size="small"
                  inputProps={{ min: 0, max: 100, step: 0.01 }}
                />
              </Grid>
              <Grid size={{ xs: 6, sm: 2 }}>
                <TextField
                  label={t('admin.paymentMethodFees.fixedFee', 'Fixed')}
                  type="number"
                  value={form.disbursementFixedFee}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, disbursementFixedFee: e.target.value }))
                  }
                  fullWidth
                  size="small"
                  inputProps={{ min: 0, step: 0.01 }}
                />
              </Grid>
              <Grid size={{ xs: 6, sm: 2 }}>
                <TextField
                  label={t('admin.paymentMethodFees.minFee', 'Min')}
                  type="number"
                  value={form.disbursementMinFee}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, disbursementMinFee: e.target.value }))
                  }
                  fullWidth
                  size="small"
                  inputProps={{ min: 0, step: 0.01 }}
                />
              </Grid>
              <Grid size={{ xs: 6, sm: 2 }}>
                <TextField
                  label={t('admin.paymentMethodFees.maxFee', 'Max')}
                  type="number"
                  value={form.disbursementMaxFee}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, disbursementMaxFee: e.target.value }))
                  }
                  fullWidth
                  size="small"
                  inputProps={{ min: 0, step: 0.01 }}
                />
              </Grid>
            </Grid>

            <Alert
              severity={
                dialogMarginPreview.netMarginBps <= 0
                  ? 'error'
                  : dialogMarginPreview.netMarginBps < 200
                    ? 'warning'
                    : 'success'
              }
              sx={{ mb: 2 }}
            >
              {t(
                'admin.paymentMethodFees.dialogMarginPreview',
                'Net margin preview for {{country}}: {{commission}}% item commission − {{cost}}% platform-borne payment fees = {{margin}}%',
                {
                  country: form.countryCode || '—',
                  commission: bpsToPercent(dialogMarginPreview.itemCommissionBps),
                  cost: bpsToPercent(dialogMarginPreview.totalPlatformPaymentCostBps),
                  margin: bpsToPercent(dialogMarginPreview.netMarginBps),
                }
              )}
            </Alert>

            <TextField
              label={t('admin.paymentMethodFees.notes', 'Notes')}
              value={form.notes}
              onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
              fullWidth
              size="small"
              multiline
              minRows={2}
              sx={{ mb: 1 }}
            />
            <FormControlLabel
              control={
                <Switch
                  checked={form.isActive}
                  onChange={(_, checked) =>
                    setForm((f) => ({ ...f, isActive: checked }))
                  }
                />
              }
              label={t('admin.paymentMethodFees.colActive', 'Active')}
            />
          </DialogContent>
          <DialogActions>
            <Button onClick={() => setDialogOpen(false)} disabled={saving}>
              {t('common.cancel', 'Cancel')}
            </Button>
            <Button variant="contained" onClick={handleSave} disabled={saving}>
              {t('common.save', 'Save')}
            </Button>
          </DialogActions>
        </Dialog>
      </CardContent>
    </Card>
  );
};

export default PaymentMethodFeesPanel;
