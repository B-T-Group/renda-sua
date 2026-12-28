import AddIcon from '@mui/icons-material/Add';
import EditIcon from '@mui/icons-material/Edit';
import {
  Alert,
  Autocomplete,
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
  FormControlLabel,
  MenuItem,
  Stack,
  Switch,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TablePagination,
  TableRow,
  TextField,
  Typography,
} from '@mui/material';
import React, { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  emptyFeeForm,
  feeConfigToForm,
  feeErrorMessage,
  filterFeeConfigs,
  findDuplicateFeeConfig,
  usePaymentMethodFees,
  validateFeeForm,
  type CollectionFeeBearer,
  type DisbursementFeeBearer,
  type FeeFilters,
  type FeeForm,
  type FeeFormErrors,
  type PaymentMethodFeeConfig,
} from '../../hooks/usePaymentMethodFees';

export interface FeeCountryOption {
  code: string;
  name: string;
  currency: string;
}

const KNOWN_PROVIDERS = ['stripe', 'pawapay', 'freemopay', 'mypvit', 'fedapay'];
const PROVIDER_NAMES: Record<string, string> = {
  stripe: 'Stripe',
  pawapay: 'PawaPay',
  freemopay: 'FreemoPay',
  mypvit: 'MyPVit',
  fedapay: 'FedaPay',
};
const providerName = (provider: string) => PROVIDER_NAMES[provider] ?? provider;

const fieldGrid = {
  display: 'grid',
  gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, minmax(0, 1fr))' },
  gap: 2,
};

const CountryFeeInput: React.FC<{
  countries: string[];
  value: string;
  label: string;
  countryLabel: (code: string) => string;
  disabled: boolean;
  error?: string;
  onChange: (code: string, selected: boolean) => void;
}> = ({ countries, value, label, countryLabel, disabled, error, onChange }) => {
  const [typed, setTyped] = useState<string | null>(null);
  return (
    <Autocomplete
      freeSolo
      options={countries}
      getOptionLabel={countryLabel}
      value={value}
      inputValue={typed ?? countryLabel(value)}
      disabled={disabled}
      onInputChange={(_, input, reason) => {
        if (reason === 'input') {
          setTyped(input);
          onChange(input.trim().toUpperCase(), false);
        } else if (reason === 'clear') {
          setTyped(null);
          onChange('', false);
        }
      }}
      onChange={(_, selected) => {
        setTyped(null);
        onChange((selected ?? '').trim().toUpperCase(), true);
      }}
      onBlur={() => {
        if (/^[A-Z]{2}$/.test(value)) setTyped(null);
      }}
      renderInput={(params) => (
        <TextField
          {...params}
          label={label}
          required
          error={!!error}
          helperText={error}
        />
      )}
    />
  );
};

const PaymentMethodFeesTab: React.FC<{ countries?: FeeCountryOption[] }> = ({
  countries = [],
}) => {
  const { t, i18n } = useTranslation();
  const tr = (key: string, options: Record<string, unknown> = {}) =>
    String(t('admin.paymentMethodFees.' + key, options));
  const french = (i18n.resolvedLanguage || i18n.language || 'en').startsWith(
    'fr'
  );
  const locale = french ? 'fr-FR' : 'en-CA';
  const {
    configs,
    loading,
    saving,
    loadError,
    fetchConfigs,
    saveConfig,
    toggleActive,
  } = usePaymentMethodFees();

  const [filters, setFilters] = useState<FeeFilters>({
    countryCode: '',
    provider: '',
    status: 'all',
  });
  const [page, setPage] = useState(0);
  const [rowsPerPage, setRowsPerPage] = useState(25);
  const [form, setForm] = useState<FeeForm | null>(null);
  const [submitted, setSubmitted] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const countryMap = useMemo(
    () => new Map(countries.map((c) => [c.code, c])),
    [countries]
  );
  const regionNames = useMemo(() => {
    try {
      return new Intl.DisplayNames([locale], { type: 'region' });
    } catch {
      return null;
    }
  }, [locale]);

  const countryName = (code: string) => {
    try {
      return regionNames?.of(code) || countryMap.get(code)?.name || code;
    } catch {
      return countryMap.get(code)?.name || code;
    }
  };
  const countryLabel = (code: string) => {
    if (!/^[A-Z]{2}$/.test(code)) return code;
    const name = countryName(code);
    return name && name !== code ? name + ' (' + code + ')' : code;
  };

  const countryCodes = useMemo(() => {
    let names: Intl.DisplayNames | null = null;
    try {
      names = new Intl.DisplayNames([locale], { type: 'region' });
    } catch {
      names = null;
    }
    const label = (code: string) => {
      try {
        return names?.of(code) || code;
      } catch {
        return code;
      }
    };
    return countries
      .map((c) => c.code)
      .sort((a, b) => label(a).localeCompare(label(b), locale));
  }, [countries, locale]);

  const filterCountries = useMemo(
    () => Array.from(new Set(configs.map((c) => c.countryCode))).sort(),
    [configs]
  );
  const providers = useMemo(
    () => Array.from(new Set(configs.map((c) => c.provider))).sort(),
    [configs]
  );
  const filtered = useMemo(
    () => filterFeeConfigs(configs, filters),
    [configs, filters]
  );
  const currentPage = Math.min(
    page,
    Math.max(0, Math.ceil(filtered.length / rowsPerPage) - 1)
  );
  const visible = filtered.slice(
    currentPage * rowsPerPage,
    (currentPage + 1) * rowsPerPage
  );
  const hasFilters =
    !!filters.countryCode || !!filters.provider || filters.status !== 'all';
  const errors: FeeFormErrors =
    form && submitted ? validateFeeForm(form, configs) : {};
  const duplicate = form ? findDuplicateFeeConfig(form, configs) : undefined;

  const formatNumber = (n: number) =>
    new Intl.NumberFormat(locale, { maximumFractionDigits: 4 }).format(n);
  const amount = (n: number, currency: string) =>
    formatNumber(n) + ' ' + currency;
  const configName = (c: PaymentMethodFeeConfig) =>
    [c.countryCode, providerName(c.provider), c.network, c.currency].join(
      ' / '
    );

  const changeFilter = <K extends keyof FeeFilters>(
    key: K,
    value: FeeFilters[K]
  ) => {
    setFilters((prev) => ({ ...prev, [key]: value }));
    setPage(0);
  };

  const openForm = (next: FeeForm) => {
    setForm(next);
    setSubmitted(false);
    setFormError(null);
    setActionError(null);
    setSuccess(null);
  };

  const openCreate = () => {
    const country = filters.countryCode;
    const existing = configs.find((c) => c.countryCode === country);
    openForm(
      emptyFeeForm(
        country,
        existing?.currency ?? countryMap.get(country)?.currency ?? '',
        filters.provider
      )
    );
  };

  const setField = <K extends keyof FeeForm>(key: K, value: FeeForm[K]) => {
    setForm((prev) => (prev ? { ...prev, [key]: value } : prev));
  };

  const closeForm = () => {
    if (!saving) setForm(null);
  };

  const describeError = (err: unknown, fallback: string) => {
    const detail = feeErrorMessage(err);
    return detail ? tr(fallback) + ' ' + detail : tr(fallback);
  };

  const handleSave = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!form || saving) return;
    setSubmitted(true);
    setFormError(null);
    if (Object.keys(validateFeeForm(form, configs)).length > 0) return;
    try {
      await saveConfig(form);
      setSuccess(tr(form.id ? 'updated' : 'created'));
      setForm(null);
    } catch (err) {
      setFormError(describeError(err, 'saveError'));
    }
  };

  const handleToggle = async (c: PaymentMethodFeeConfig) => {
    if (saving) return;
    setActionError(null);
    setSuccess(null);
    try {
      await toggleActive(c.id, !c.isActive);
      setSuccess(tr(c.isActive ? 'deactivated' : 'activated'));
    } catch (err) {
      setActionError(describeError(err, 'saveError'));
    }
  };

  const renderFee = (
    c: PaymentMethodFeeConfig,
    direction: 'collection' | 'disbursement'
  ) => {
    const rate =
      direction === 'collection'
        ? c.collectionFeeRateBps
        : c.disbursementFeeRateBps;
    const fixed =
      direction === 'collection'
        ? c.collectionFixedFee
        : c.disbursementFixedFee;
    const min =
      direction === 'collection' ? c.collectionMinFee : c.disbursementMinFee;
    const max =
      direction === 'collection' ? c.collectionMaxFee : c.disbursementMaxFee;
    const bearer =
      direction === 'collection'
        ? c.collectionFeeBearer
        : c.disbursementFeeBearer;
    const bounds: string[] = [];
    if (min != null)
      bounds.push(tr('minDisplay', { amount: amount(min, c.currency) }));
    if (max != null)
      bounds.push(tr('maxDisplay', { amount: amount(max, c.currency) }));
    return (
      <Stack spacing={0.5} alignItems="flex-start">
        <Typography variant="body2">
          {formatNumber(rate / 100)}
          {french ? '\u00a0%' : '%'}
          {fixed > 0
            ? ' ' + tr('fixedDisplay', { amount: amount(fixed, c.currency) })
            : ''}
        </Typography>
        {bounds.length > 0 && (
          <Typography variant="caption" color="text.secondary">
            {bounds.join(' · ')}
          </Typography>
        )}
        <Chip
          size="small"
          variant="outlined"
          color={
            bearer === 'PLATFORM'
              ? 'primary'
              : bearer === 'CUSTOMER'
              ? 'secondary'
              : 'warning'
          }
          label={tr('PAID_BY', { bearer: tr(bearer) })}
        />
      </Stack>
    );
  };

  const textFieldProps = (
    key:
      | 'countryCode'
      | 'provider'
      | 'network'
      | 'currency'
      | 'collectionRate'
      | 'disbursementRate'
      | 'collectionFixedFee'
      | 'collectionMinFee'
      | 'collectionMaxFee'
      | 'disbursementFixedFee'
      | 'disbursementMinFee'
      | 'disbursementMaxFee'
      | 'notes'
  ) => ({
    value: form?.[key] ?? '',
    onChange: (e: React.ChangeEvent<HTMLInputElement>) =>
      setField(key, e.target.value),
    error: !!errors[key],
    ...(errors[key] ? { helperText: tr(errors[key] as string) } : {}),
  });

  const fallbackExists =
    !!form &&
    (form.network.trim().toUpperCase() || 'DEFAULT') !== 'DEFAULT' &&
    configs.some(
      (c) =>
        c.isActive &&
        c.network === 'DEFAULT' &&
        c.countryCode === form.countryCode.trim().toUpperCase() &&
        c.provider === form.provider.trim().toLowerCase() &&
        c.currency === form.currency.trim().toUpperCase()
    );

  return (
    <Card>
      <CardContent>
        <Stack
          direction={{ xs: 'column', sm: 'row' }}
          justifyContent="space-between"
          alignItems={{ xs: 'stretch', sm: 'flex-start' }}
          spacing={2}
          sx={{ mb: 3 }}
        >
          <Box>
            <Typography variant="h6" component="h2">
              {tr('title')}
            </Typography>
            <Typography variant="body2" color="text.secondary">
              {tr('subtitle')}
            </Typography>
          </Box>
          <Button
            variant="contained"
            startIcon={<AddIcon />}
            onClick={openCreate}
            disabled={loading || saving || !!loadError}
            sx={{ flexShrink: 0 }}
            data-testid="add-payment-fee-button"
          >
            {tr('addConfig')}
          </Button>
        </Stack>

        {success && (
          <Alert
            severity="success"
            sx={{ mb: 2 }}
            onClose={() => setSuccess(null)}
          >
            {success}
          </Alert>
        )}
        {actionError && (
          <Alert
            severity="error"
            sx={{ mb: 2 }}
            onClose={() => setActionError(null)}
          >
            {actionError}
          </Alert>
        )}

        {loading ? (
          <Box
            role="status"
            aria-label={tr('loading')}
            sx={{ display: 'flex', justifyContent: 'center', py: 4 }}
          >
            <CircularProgress size={28} />
          </Box>
        ) : loadError ? (
          <Alert
            severity="error"
            action={
              <Button color="inherit" onClick={() => void fetchConfigs()}>
                {tr('retry')}
              </Button>
            }
          >
            {tr('loadError')}
            {loadError.message ? ' ' + loadError.message : ''}
          </Alert>
        ) : (
          <>
            <Stack
              direction={{ xs: 'column', sm: 'row' }}
              spacing={2}
              alignItems={{ xs: 'stretch', sm: 'center' }}
              sx={{ mb: 2 }}
            >
              <TextField
                select
                size="small"
                label={tr('filterCountry')}
                value={filters.countryCode}
                onChange={(e) => changeFilter('countryCode', e.target.value)}
                sx={{ minWidth: 210 }}
                slotProps={{
                  select: { displayEmpty: true },
                  inputLabel: { shrink: true },
                }}
              >
                <MenuItem value="">{tr('allCountries')}</MenuItem>
                {filterCountries.map((code) => (
                  <MenuItem key={code} value={code}>
                    {countryLabel(code)}
                  </MenuItem>
                ))}
              </TextField>
              <TextField
                select
                size="small"
                label={tr('colProvider')}
                value={filters.provider}
                onChange={(e) => changeFilter('provider', e.target.value)}
                sx={{ minWidth: 180 }}
                slotProps={{
                  select: { displayEmpty: true },
                  inputLabel: { shrink: true },
                }}
              >
                <MenuItem value="">{tr('allProviders')}</MenuItem>
                {providers.map((provider) => (
                  <MenuItem key={provider} value={provider}>
                    {providerName(provider)}
                  </MenuItem>
                ))}
              </TextField>
              <TextField
                select
                size="small"
                label={tr('status')}
                value={filters.status}
                onChange={(e) =>
                  changeFilter('status', e.target.value as FeeFilters['status'])
                }
                sx={{ minWidth: 160 }}
              >
                <MenuItem value="all">{tr('allStatuses')}</MenuItem>
                <MenuItem value="active">{tr('active')}</MenuItem>
                <MenuItem value="inactive">{tr('inactive')}</MenuItem>
              </TextField>
              {hasFilters && (
                <Button
                  onClick={() => {
                    setFilters({
                      countryCode: '',
                      provider: '',
                      status: 'all',
                    });
                    setPage(0);
                  }}
                >
                  {tr('clearFilters')}
                </Button>
              )}
            </Stack>

            {filtered.length === 0 ? (
              <Alert severity="info">
                {tr(hasFilters ? 'emptyFiltered' : 'empty')}
              </Alert>
            ) : (
              <>
                <TableContainer>
                  <Table
                    size="small"
                    aria-label={tr('title')}
                    sx={{ minWidth: 1000 }}
                  >
                    <TableHead>
                      <TableRow>
                        {[
                          'colCountry',
                          'colProvider',
                          'colNetwork',
                          'colCurrency',
                          'colCollection',
                          'colDisbursement',
                          'colActive',
                        ].map((key) => (
                          <TableCell key={key}>{tr(key)}</TableCell>
                        ))}
                        <TableCell align="right">{tr('colActions')}</TableCell>
                      </TableRow>
                    </TableHead>
                    <TableBody>
                      {visible.map((c) => (
                        <TableRow key={c.id} hover>
                          <TableCell>
                            <Typography variant="body2" fontWeight={600}>
                              {c.countryCode}
                            </Typography>
                            <Typography
                              variant="caption"
                              color="text.secondary"
                            >
                              {countryName(c.countryCode)}
                            </Typography>
                          </TableCell>
                          <TableCell>{providerName(c.provider)}</TableCell>
                          <TableCell
                            sx={{ maxWidth: 180, overflowWrap: 'anywhere' }}
                          >
                            {c.network === 'DEFAULT'
                              ? tr('defaultNetwork')
                              : c.network}
                          </TableCell>
                          <TableCell>{c.currency}</TableCell>
                          <TableCell>{renderFee(c, 'collection')}</TableCell>
                          <TableCell>{renderFee(c, 'disbursement')}</TableCell>
                          <TableCell>
                            <FormControlLabel
                              sx={{ mr: 0 }}
                              control={
                                <Switch
                                  size="small"
                                  checked={c.isActive}
                                  disabled={saving}
                                  onChange={() => void handleToggle(c)}
                                  slotProps={{
                                    input: {
                                      role: 'switch',
                                      'aria-label': tr('toggleAria', {
                                        name: configName(c),
                                      }),
                                    } as React.InputHTMLAttributes<HTMLInputElement>,
                                  }}
                                />
                              }
                              label={tr(c.isActive ? 'active' : 'inactive')}
                            />
                          </TableCell>
                          <TableCell align="right">
                            <Button
                              size="small"
                              startIcon={<EditIcon />}
                              disabled={saving}
                              aria-label={tr('editAria', {
                                name: configName(c),
                              })}
                              onClick={() => openForm(feeConfigToForm(c))}
                            >
                              {tr('edit')}
                            </Button>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </TableContainer>
                {filtered.length > 10 && (
                  <TablePagination
                    component="div"
                    count={filtered.length}
                    page={currentPage}
                    rowsPerPage={rowsPerPage}
                    rowsPerPageOptions={[10, 25, 50]}
                    labelRowsPerPage={tr('rowsPerPage')}
                    getItemAriaLabel={(type) =>
                      type === 'next'
                        ? tr('nextPage')
                        : type === 'previous'
                        ? tr('previousPage')
                        : type === 'first'
                        ? tr('firstPage')
                        : tr('lastPage')
                    }
                    labelDisplayedRows={({ from, to, count }) =>
                      from + '–' + to + ' / ' + count
                    }
                    onPageChange={(_, next) => setPage(next)}
                    onRowsPerPageChange={(e) => {
                      setRowsPerPage(Number(e.target.value));
                      setPage(0);
                    }}
                  />
                )}
                <Typography
                  variant="caption"
                  color="text.secondary"
                  component="p"
                  sx={{ mt: 2 }}
                >
                  {tr('deactivationHelp')}
                </Typography>
              </>
            )}
          </>
        )}
      </CardContent>

      <Dialog
        open={!!form}
        onClose={closeForm}
        fullWidth
        maxWidth="md"
        aria-labelledby="payment-method-fee-dialog-title"
      >
        {form && (
          <Box component="form" onSubmit={handleSave} noValidate>
            <DialogTitle id="payment-method-fee-dialog-title">
              {tr(form.id ? 'editTitle' : 'createTitle')}
            </DialogTitle>
            <DialogContent dividers>
              <Box
                component="fieldset"
                disabled={saving}
                sx={{ border: 0, p: 0, m: 0, minWidth: 0 }}
              >
                <Stack spacing={3}>
                  {formError && <Alert severity="error">{formError}</Alert>}
                  {duplicate && (
                    <Alert
                      severity="warning"
                      action={
                        <Button
                          color="inherit"
                          onClick={() => openForm(feeConfigToForm(duplicate))}
                        >
                          {tr('editExisting')}
                        </Button>
                      }
                    >
                      {tr('errorDuplicate')}
                    </Alert>
                  )}
                  {form.id && (
                    <Typography variant="body2" color="text.secondary">
                      {tr('immutableHelp')}
                    </Typography>
                  )}
                  <Box sx={fieldGrid}>
                    {form.id ? (
                      <TextField
                        label={tr('colCountry')}
                        value={countryLabel(form.countryCode)}
                        disabled
                        fullWidth
                      />
                    ) : (
                      <CountryFeeInput
                        countries={countryCodes}
                        value={form.countryCode}
                        label={tr('colCountry')}
                        countryLabel={countryLabel}
                        disabled={saving}
                        error={
                          errors.countryCode
                            ? tr(errors.countryCode)
                            : undefined
                        }
                        onChange={(code, selected) =>
                          setForm((prev) =>
                            prev
                              ? {
                                  ...prev,
                                  countryCode: code,
                                  currency:
                                    selected && countryMap.get(code)
                                      ? (
                                          countryMap.get(
                                            code
                                          ) as FeeCountryOption
                                        ).currency
                                      : countryMap.get(code) && !prev.currency
                                      ? (
                                          countryMap.get(
                                            code
                                          ) as FeeCountryOption
                                        ).currency
                                      : prev.currency,
                                }
                              : prev
                          )
                        }
                      />
                    )}
                    {form.id ? (
                      <TextField
                        label={tr('colProvider')}
                        value={providerName(form.provider)}
                        disabled
                        fullWidth
                      />
                    ) : (
                      <Autocomplete
                        freeSolo
                        options={Array.from(
                          new Set([...providers, ...KNOWN_PROVIDERS])
                        ).sort()}
                        getOptionLabel={providerName}
                        inputValue={form.provider}
                        disabled={saving}
                        onInputChange={(_, value) =>
                          setField('provider', value)
                        }
                        renderInput={(params) => (
                          <TextField
                            {...params}
                            label={tr('colProvider')}
                            required
                            error={!!errors.provider}
                            helperText={
                              errors.provider ? tr(errors.provider) : undefined
                            }
                          />
                        )}
                      />
                    )}
                    <TextField
                      label={tr('colNetwork')}
                      {...textFieldProps('network')}
                      disabled={!!form.id || saving}
                      helperText={tr('networkHelp')}
                      fullWidth
                    />
                    <TextField
                      label={tr('colCurrency')}
                      {...textFieldProps('currency')}
                      required
                      disabled={!!form.id || saving}
                      fullWidth
                      slotProps={{
                        htmlInput: {
                          maxLength: 3,
                          style: { textTransform: 'uppercase' },
                        },
                      }}
                    />
                  </Box>

                  <Box sx={{ ...fieldGrid, alignItems: 'start' }}>
                    {(['collection', 'disbursement'] as const).map(
                      (direction) => {
                        const isCollection = direction === 'collection';
                        const currency = form.currency.trim().toUpperCase();
                        const rateKey = isCollection
                          ? 'collectionRate'
                          : 'disbursementRate';
                        const amountFields = isCollection
                          ? ([
                              ['collectionFixedFee', 'fixedFee'],
                              ['collectionMinFee', 'minFee'],
                              ['collectionMaxFee', 'maxFee'],
                            ] as const)
                          : ([
                              ['disbursementFixedFee', 'fixedFee'],
                              ['disbursementMinFee', 'minFee'],
                              ['disbursementMaxFee', 'maxFee'],
                            ] as const);
                        const numericSlot = {
                          htmlInput: { inputMode: 'decimal' as const },
                        };
                        const bearers: CollectionFeeBearer[] = isCollection
                          ? ['PLATFORM', 'MERCHANT', 'CUSTOMER']
                          : ['PLATFORM', 'MERCHANT'];
                        const bearerError = isCollection
                          ? errors.collectionFeeBearer
                          : errors.disbursementFeeBearer;
                        return (
                          <Box
                            key={direction}
                            sx={{
                              border: 1,
                              borderColor: 'divider',
                              borderRadius: 2,
                              p: 2,
                            }}
                          >
                            <Stack spacing={2}>
                              <Box>
                                <Typography variant="subtitle1" component="h3">
                                  {tr(
                                    isCollection
                                      ? 'colCollection'
                                      : 'colDisbursement'
                                  )}
                                </Typography>
                                <Typography
                                  variant="body2"
                                  color="text.secondary"
                                >
                                  {tr(
                                    isCollection
                                      ? 'collectionDescription'
                                      : 'disbursementDescription'
                                  )}
                                </Typography>
                              </Box>
                              <TextField
                                select
                                fullWidth
                                label={tr('bearerLabel')}
                                value={
                                  isCollection
                                    ? form.collectionFeeBearer
                                    : form.disbursementFeeBearer
                                }
                                disabled={saving}
                                error={!!bearerError}
                                helperText={
                                  bearerError ? tr(bearerError) : undefined
                                }
                                onChange={(e) => {
                                  if (isCollection)
                                    setField(
                                      'collectionFeeBearer',
                                      e.target.value as CollectionFeeBearer
                                    );
                                  else
                                    setField(
                                      'disbursementFeeBearer',
                                      e.target.value as DisbursementFeeBearer
                                    );
                                }}
                              >
                                {bearers.map((bearer) => (
                                  <MenuItem key={bearer} value={bearer}>
                                    {tr(bearer)}
                                  </MenuItem>
                                ))}
                              </TextField>
                              <TextField
                                fullWidth
                                required
                                label={tr('ratePercent')}
                                {...textFieldProps(rateKey)}
                                slotProps={numericSlot}
                                helperText={
                                  errors[rateKey]
                                    ? tr(errors[rateKey] as string)
                                    : tr('rateHelp')
                                }
                              />
                              <Typography
                                variant="body2"
                                color="text.secondary"
                              >
                                {currency
                                  ? tr('amountsHelp', { currency })
                                  : tr('amountsHelpNoCurrency')}
                              </Typography>
                              {amountFields.map(([key, label]) => (
                                <TextField
                                  key={key}
                                  fullWidth
                                  label={
                                    currency
                                      ? tr(label, { currency })
                                      : tr(label + 'NoCurrency')
                                  }
                                  {...textFieldProps(key)}
                                  slotProps={numericSlot}
                                />
                              ))}
                            </Stack>
                          </Box>
                        );
                      }
                    )}
                  </Box>
                  <TextField
                    label={tr('notes')}
                    {...textFieldProps('notes')}
                    fullWidth
                    multiline
                    minRows={2}
                  />
                  <Box>
                    <FormControlLabel
                      control={
                        <Switch
                          checked={form.isActive}
                          disabled={saving}
                          onChange={(_, checked) =>
                            setField('isActive', checked)
                          }
                        />
                      }
                      label={tr('activeLabel')}
                    />
                    {fallbackExists && (
                      <Typography variant="body2" color="text.secondary">
                        {tr('fallbackNotice')}
                      </Typography>
                    )}
                  </Box>
                </Stack>
              </Box>
            </DialogContent>
            <DialogActions sx={{ px: 3, py: 2 }}>
              <Button onClick={closeForm} disabled={saving}>
                {tr('cancel')}
              </Button>
              <Button
                type="submit"
                variant="contained"
                disabled={saving || !!duplicate}
              >
                {tr(saving ? 'saving' : 'save')}
              </Button>
            </DialogActions>
          </Box>
        )}
      </Dialog>
    </Card>
  );
};

export default PaymentMethodFeesTab;
