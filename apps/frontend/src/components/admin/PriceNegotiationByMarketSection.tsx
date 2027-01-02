import WarningAmberIcon from '@mui/icons-material/WarningAmber';
import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  Divider,
  Paper,
  Stack,
  Switch,
  Typography,
} from '@mui/material';
import React, { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  type ApplicationConfiguration,
  useApplicationConfigurations,
} from '../../hooks/useApplicationConfigurations';

const MARKET_NAMES: Record<string, { en: string; fr: string }> = {
  CM: { en: 'Cameroon', fr: 'Cameroun' },
  GA: { en: 'Gabon', fr: 'Gabon' },
  CD: { en: 'DR Congo', fr: 'RD Congo' },
  CA: { en: 'Canada', fr: 'Canada' },
  TG: { en: 'Togo', fr: 'Togo' },
  BJ: { en: 'Benin', fr: 'Bénin' },
  CI: { en: "Côte d’Ivoire", fr: "Côte d’Ivoire" },
  CG: { en: 'Congo', fr: 'Congo' },
};

const MARKET_ORDER = ['CM', 'GA', 'CD', 'CA', 'TG', 'BJ', 'CI', 'CG'];

export const PriceNegotiationByMarketSection: React.FC = () => {
  const { t, i18n } = useTranslation();
  const { configurations, loading, error, updateConfiguration, refreshConfigurations } =
    useApplicationConfigurations();
  const [draft, setDraft] = useState<Record<string, boolean>>({});
  const [saving, setSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const marketConfigs = useMemo(() => {
    const filtered = configurations.filter(
      (c) => c.config_key === 'price_negotiation_enabled' && c.country_code
    );
    return filtered.sort((a, b) => {
      const ia = MARKET_ORDER.indexOf((a.country_code ?? '').toUpperCase());
      const ib = MARKET_ORDER.indexOf((b.country_code ?? '').toUpperCase());
      return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
    });
  }, [configurations]);

  const marketSyncKey = marketConfigs
    .map((c) => `${c.id}:${Boolean(c.boolean_value)}`)
    .join('|');

  useEffect(() => {
    const next: Record<string, boolean> = {};
    for (const c of marketConfigs) {
      next[c.id] = Boolean(c.boolean_value);
    }
    setDraft(next);
  }, [marketSyncKey]);

  const changedConfigs = useMemo(
    () => marketConfigs.filter((c) => draft[c.id] !== Boolean(c.boolean_value)),
    [marketConfigs, draft]
  );

  const handleSave = async () => {
    if (!changedConfigs.length || saving) return;
    setSaving(true);
    setSaveError(null);
    setSaveSuccess(false);
    try {
      await Promise.all(
        changedConfigs.map((cfg: ApplicationConfiguration) =>
          updateConfiguration(cfg.id, { boolean_value: Boolean(draft[cfg.id]) })
        )
      );
      await refreshConfigurations();
      setSaveSuccess(true);
    } catch {
      setSaveError(
        t(
          'priceNegotiation.admin.saveFailed',
          'Could not save market negotiation settings. Please try again.'
        )
      );
    } finally {
      setSaving(false);
    }
  };

  const isFr = i18n.language.toLowerCase().startsWith('fr');

  return (
    <Paper
      variant="outlined"
      data-testid="admin-price-negotiation-markets"
      sx={{ p: 3, borderRadius: 3, mb: 4 }}
    >
      <Stack spacing={2.5}>
        <Box>
          <Typography variant="overline" color="primary" fontWeight={700}>
            {t('priceNegotiation.admin.kicker', 'Markets · Price negotiation')}
          </Typography>
          <Typography variant="h5" fontWeight={800}>
            {t('priceNegotiation.admin.title', 'Price negotiation by market')}
          </Typography>
          <Typography variant="body2" color="text.secondary">
            {t(
              'priceNegotiation.admin.subtitle',
              'Choose where businesses can receive offers.'
            )}
          </Typography>
        </Box>

        {loading && !marketConfigs.length ? (
          <Box sx={{ py: 3, textAlign: 'center' }}>
            <CircularProgress size={28} />
          </Box>
        ) : error ? (
          <Alert severity="error">{error}</Alert>
        ) : (
          <Paper variant="outlined" sx={{ borderRadius: 2.5, overflow: 'hidden' }}>
            {marketConfigs.map((cfg, idx) => {
              const code = (cfg.country_code ?? '').toUpperCase();
              const label =
                MARKET_NAMES[code]?.[isFr ? 'fr' : 'en'] ?? cfg.config_name ?? code;
              const isEnabled = Boolean(draft[cfg.id]);
              return (
                <React.Fragment key={cfg.id}>
                  {idx > 0 ? <Divider /> : null}
                  <Stack
                    direction="row"
                    alignItems="center"
                    justifyContent="space-between"
                    sx={{ px: 2, py: 1.5 }}
                    data-testid={`market-negotiation-row-${code}`}
                  >
                    <Stack direction="row" spacing={1.5} alignItems="center">
                      <Chip
                        label={code}
                        size="small"
                        sx={{ fontWeight: 700, minWidth: 42, bgcolor: 'action.hover' }}
                      />
                      <Box>
                        <Typography variant="subtitle2" fontWeight={700}>
                          {label}
                        </Typography>
                        <Typography variant="caption" color="text.secondary">
                          {isEnabled
                            ? t('priceNegotiation.admin.enabled', 'Price negotiation enabled')
                            : t('priceNegotiation.admin.disabled', 'Price negotiation disabled')}
                        </Typography>
                      </Box>
                    </Stack>
                    <Switch
                      checked={isEnabled}
                      disabled={saving}
                      color="success"
                      onChange={(_, checked) => {
                        setSaveSuccess(false);
                        setDraft((prev) => ({ ...prev, [cfg.id]: checked }));
                      }}
                      inputProps={{ 'aria-label': `${label} price negotiation` }}
                    />
                  </Stack>
                </React.Fragment>
              );
            })}
          </Paper>
        )}

        <Stack direction={{ xs: 'column', md: 'row' }} spacing={2}>
          <Paper variant="outlined" sx={{ flex: 1.4, p: 2, borderRadius: 2.5 }}>
            <Typography variant="subtitle2" fontWeight={700} gutterBottom>
              {t('priceNegotiation.admin.howItWorksTitle', 'When can a client make an offer?')}
            </Typography>
            <Stack spacing={1}>
              <Typography variant="body2" color="text.secondary">
                <strong>1. {t('priceNegotiation.admin.step1Title', 'Market')}</strong> —{' '}
                {t(
                  'priceNegotiation.admin.step1Body',
                  'Admin enables price negotiation for the market.'
                )}
              </Typography>
              <Typography variant="body2" color="text.secondary">
                <strong>2. {t('priceNegotiation.admin.step2Title', 'Business location or item')}</strong> —{' '}
                {t(
                  'priceNegotiation.admin.step2Body',
                  'The location sets the default; individual items can override it, either on or off.'
                )}
              </Typography>
              <Typography variant="body2" color="text.secondary">
                <strong>3. {t('priceNegotiation.admin.step3Title', 'Restaurants excluded')}</strong> —{' '}
                {t(
                  'priceNegotiation.admin.step3Body',
                  'Restaurant items never accept offers.'
                )}
              </Typography>
            </Stack>
          </Paper>

          <Paper variant="outlined" sx={{ flex: 1, p: 2, borderRadius: 2.5 }}>
            <Typography variant="subtitle2" fontWeight={700} gutterBottom>
              {t('priceNegotiation.admin.rulesTitle', 'Negotiation rules')}
            </Typography>
            <Stack spacing={1}>
              <Typography variant="body2" color="text.secondary">
                <strong>24 h</strong> —{' '}
                {t(
                  'priceNegotiation.admin.rule24h',
                  'Agreed price reserved for that client'
                )}
              </Typography>
              <Typography variant="body2" color="text.secondary">
                <strong>3</strong> —{' '}
                {t('priceNegotiation.admin.rule3', 'Counter-offers maximum')}
              </Typography>
              <Typography variant="body2" color="text.secondary">
                <strong>1</strong> —{' '}
                {t('priceNegotiation.admin.rule1', 'Open offer per client per item')}
              </Typography>
            </Stack>
          </Paper>
        </Stack>

        <Alert severity="warning" icon={<WarningAmberIcon />}>
          {t(
            'priceNegotiation.admin.disableWarning',
            'Disabling a market turns off offers for every location and item there, including items enabled individually.'
          )}
        </Alert>

        {saveError ? <Alert severity="error">{saveError}</Alert> : null}
        {saveSuccess ? (
          <Alert severity="success">
            {t('priceNegotiation.admin.saved', 'Market negotiation settings saved.')}
          </Alert>
        ) : null}

        <Box sx={{ display: 'flex', justifyContent: 'flex-end' }}>
          <Button
            variant="contained"
            disabled={!changedConfigs.length || saving}
            onClick={() => void handleSave()}
            sx={{ borderRadius: 2, fontWeight: 700, px: 3, textTransform: 'none' }}
            data-testid="admin-save-market-negotiation"
          >
            {saving ? (
              <CircularProgress size={18} color="inherit" />
            ) : (
              t('common.saveChanges', 'Save changes')
            )}
          </Button>
        </Box>
      </Stack>
    </Paper>
  );
};
