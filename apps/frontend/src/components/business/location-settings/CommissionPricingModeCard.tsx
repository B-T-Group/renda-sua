import {
  Alert,
  Box,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Paper,
  Radio,
  Stack,
  Typography,
} from '@mui/material';
import { useSnackbar } from 'notistack';
import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useCommissionPercent } from '../../../hooks/useCommissionPercent';
import {
  COMMISSION_PRICING_MODE_ADDED,
  COMMISSION_PRICING_MODE_INCLUDED,
  type CommissionPricingMode,
  normalizeCommissionPricingMode,
  priceBreakdownForMode,
} from '../../../utils/buyerPrice';
import { formatCatalogMoney } from '../../../utils/rentalRequestDisplay';
import { isOwnerForbidden, type LocationSectionActions } from './sectionTypes';

const XAF_COUNTRIES = new Set(['CM', 'GA', 'CG', 'TD', 'CF', 'GQ', 'BJ', 'BF', 'CI', 'GW', 'ML', 'NE', 'SN', 'TG']);

function exampleCurrencyForCountry(country?: string | null): { currency: string; samplePrice: number } {
  const code = String(country ?? '').trim().toUpperCase();
  if (code === 'CA') return { currency: 'CAD', samplePrice: 100 };
  if (code === 'US') return { currency: 'USD', samplePrice: 100 };
  if (!code || XAF_COUNTRIES.has(code)) return { currency: 'XAF', samplePrice: 10000 };
  return { currency: 'USD', samplePrice: 100 };
}

type Props = Pick<
  LocationSectionActions,
  'location' | 'isOwnBusiness' | 'updateLocation'
>;

export const CommissionPricingModeCard: React.FC<Props> = ({
  location,
  isOwnBusiness,
  updateLocation,
}) => {
  const { t, i18n } = useTranslation();
  const { enqueueSnackbar } = useSnackbar();
  const commissionPercent = useCommissionPercent();
  const savedMode = normalizeCommissionPricingMode(location.commission_pricing_mode);
  const [draftMode, setDraftMode] = useState<CommissionPricingMode>(savedMode);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setDraftMode(savedMode);
  }, [savedMode]);

  const pct = commissionPercent ?? 7;
  const { currency, samplePrice } = exampleCurrencyForCountry(location.address?.country);
  const money = (amount: number) => formatCatalogMoney(amount, currency, i18n?.language);

  const fallbackAdded = {
    mode: COMMISSION_PRICING_MODE_ADDED,
    listedPrice: samplePrice,
    buyerPrice: samplePrice,
    commissionAmount: 0,
    merchantNet: samplePrice,
  };
  const fallbackIncluded = {
    mode: COMMISSION_PRICING_MODE_INCLUDED,
    listedPrice: samplePrice,
    buyerPrice: samplePrice,
    commissionAmount: 0,
    merchantNet: samplePrice,
  };
  const addedExample =
    priceBreakdownForMode(samplePrice, pct, currency, COMMISSION_PRICING_MODE_ADDED) ??
    fallbackAdded;
  const includedExample =
    priceBreakdownForMode(samplePrice, pct, currency, COMMISSION_PRICING_MODE_INCLUDED) ??
    fallbackIncluded;

  const isDirty = draftMode !== savedMode;

  const handleConfirmSwitch = async () => {
    if (!isOwnBusiness || !isDirty) return;
    setSaving(true);
    setError(null);
    try {
      await updateLocation(location.id, { commission_pricing_mode: draftMode });
      setConfirmOpen(false);
      enqueueSnackbar(
        t(
          'business.locations.commissionMode.saved',
          'Commission pricing model updated for this location.'
        ),
        { variant: 'success' }
      );
    } catch (err: unknown) {
      setConfirmOpen(false);
      setDraftMode(savedMode);
      setError(
        isOwnerForbidden(err)
          ? t(
              'business.locations.commissionMode.ownerOnly',
              'Only the business owner can change the commission pricing model.'
            )
          : t(
              'business.locations.commissionMode.saveFailed',
              "Couldn't update the commission pricing model. Please try again."
            )
      );
    } finally {
      setSaving(false);
    }
  };

  const options: Array<{
    mode: CommissionPricingMode;
    title: string;
    badge?: string;
    description: string;
    buyerPrice: string;
    commissionLine: string;
    merchantNet: string;
  }> = [
    {
      mode: COMMISSION_PRICING_MODE_ADDED,
      title: t('business.locations.commissionMode.addedTitle', 'Added to buyer price'),
      description: t(
        'business.locations.commissionMode.addedDescription',
        'Buyers pay the commission on top. Example: you enter {{entered}} → buyers pay {{buyer}}, you receive {{net}}.',
        {
          entered: money(addedExample.listedPrice),
          buyer: money(addedExample.buyerPrice),
          net: money(addedExample.merchantNet),
        }
      ),
      buyerPrice: money(addedExample.buyerPrice),
      commissionLine: `+${money(addedExample.commissionAmount)}`,
      merchantNet: money(addedExample.merchantNet),
    },
    {
      mode: COMMISSION_PRICING_MODE_INCLUDED,
      title: t('business.locations.commissionMode.includedTitle', 'Included in your price'),
      badge: t('business.locations.commissionMode.defaultBadge', 'Default'),
      description: t(
        'business.locations.commissionMode.includedDescription',
        'Buyers pay your exact listed price. Example: you enter {{entered}} → buyers pay {{buyer}}, you receive {{net}}.',
        {
          entered: money(includedExample.listedPrice),
          buyer: money(includedExample.buyerPrice),
          net: money(includedExample.merchantNet),
        }
      ),
      buyerPrice: money(includedExample.buyerPrice),
      commissionLine: `−${money(includedExample.commissionAmount)}`,
      merchantNet: money(includedExample.merchantNet),
    },
  ];

  return (
    <Stack spacing={1.5} data-testid="commission-pricing-mode-card">
      <Box>
        <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>
          {t('business.locations.commissionMode.title', 'Commission pricing model')}
        </Typography>
        <Typography variant="body2" color="text.secondary">
          {t(
            'business.locations.commissionMode.subtitle',
            "Choose how Rendasua's {{pct}}% commission applies to your items at this location.",
            { pct }
          )}
        </Typography>
      </Box>

      {error ? <Alert severity="error">{error}</Alert> : null}

      {!isOwnBusiness ? (
        <Alert severity="info" data-testid="commission-mode-owner-only">
          {t(
            'business.locations.commissionMode.ownerOnlyReadOnly',
            'Only the business owner can change this setting.'
          )}
        </Alert>
      ) : null}

      <Stack spacing={1.5} role="radiogroup" aria-label={t('business.locations.commissionMode.title', 'Commission pricing model')}>
        {options.map((opt) => {
          const selected = draftMode === opt.mode;
          return (
            <Paper
              key={opt.mode}
              variant="outlined"
              data-testid={`commission-mode-option-${opt.mode}`}
              onClick={() => {
                if (isOwnBusiness && !saving) setDraftMode(opt.mode);
              }}
              sx={{
                p: 2,
                borderRadius: 2,
                borderWidth: selected ? 2 : 1,
                borderColor: selected ? 'primary.main' : 'divider',
                cursor: isOwnBusiness ? 'pointer' : 'default',
                opacity: !isOwnBusiness && !selected ? 0.65 : 1,
              }}
            >
              <Stack direction="row" alignItems="center" spacing={1} sx={{ mb: 1 }}>
                <Radio
                  checked={selected}
                  disabled={!isOwnBusiness || saving}
                  value={opt.mode}
                  onChange={() => isOwnBusiness && setDraftMode(opt.mode)}
                  inputProps={
                    {
                      'aria-label': opt.title,
                      'data-testid': `commission-mode-radio-${opt.mode}`,
                    } as React.InputHTMLAttributes<HTMLInputElement>
                  }
                  sx={{ p: 0.5 }}
                />
                <Typography variant="subtitle2" sx={{ fontWeight: 700, flex: 1 }}>
                  {opt.title}
                </Typography>
                {opt.badge ? (
                  <Chip size="small" color="primary" variant="outlined" label={opt.badge} />
                ) : null}
              </Stack>

              <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
                {opt.description}
              </Typography>

              <Box
                sx={{
                  p: 1.5,
                  borderRadius: 1.5,
                  bgcolor: 'action.hover',
                }}
              >
                <Stack spacing={0.5}>
                  <Stack direction="row" justifyContent="space-between">
                    <Typography variant="body2" color="text.secondary">
                      {t('business.locations.commissionMode.buyerPriceLabel', 'Price shown to buyer')}
                    </Typography>
                    <Typography variant="body2" sx={{ fontWeight: 600 }}>
                      {opt.buyerPrice}
                    </Typography>
                  </Stack>
                  <Stack direction="row" justifyContent="space-between">
                    <Typography variant="body2" color="text.secondary">
                      {t('business.locations.commissionMode.commissionLabel', 'Commission ({{pct}}%)', { pct })}
                    </Typography>
                    <Typography variant="body2" sx={{ fontWeight: 600 }}>
                      {opt.commissionLine}
                    </Typography>
                  </Stack>
                  <Stack direction="row" justifyContent="space-between" sx={{ pt: 0.5 }}>
                    <Typography variant="body2" sx={{ fontWeight: 700 }}>
                      {t('business.locations.commissionMode.youReceiveLabel', 'You receive')}
                    </Typography>
                    <Typography variant="subtitle2" sx={{ fontWeight: 800, color: 'success.dark' }}>
                      {opt.merchantNet}
                    </Typography>
                  </Stack>
                </Stack>
              </Box>
            </Paper>
          );
        })}
      </Stack>

      <Typography variant="caption" color="text.secondary">
        {t(
          'business.locations.commissionMode.footnote',
          'Applies to new orders at this location only.'
        )}
      </Typography>

      {isOwnBusiness ? (
        <Button
          variant="contained"
          disabled={!isDirty || saving}
          onClick={() => setConfirmOpen(true)}
          data-testid="commission-mode-save-btn"
          sx={{ alignSelf: 'flex-start' }}
        >
          {t('common.save', 'Save')}
        </Button>
      ) : null}

      <Dialog
        open={confirmOpen}
        onClose={() => !saving && setConfirmOpen(false)}
        maxWidth="xs"
        fullWidth
        data-testid="commission-mode-confirm-dialog"
      >
        <DialogTitle>
          {t(
            'business.locations.commissionMode.confirmTitle',
            'Switch commission pricing model?'
          )}
        </DialogTitle>
        <DialogContent>
          <Typography variant="body2" color="text.secondary">
            {t(
              'business.locations.commissionMode.confirmBody',
              'Your existing item prices will stay exactly as entered. Buyer-facing prices and your payouts for new orders at this location will update immediately.'
            )}
          </Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setConfirmOpen(false)} disabled={saving}>
            {t('common.cancel', 'Cancel')}
          </Button>
          <Button
            variant="contained"
            onClick={() => void handleConfirmSwitch()}
            disabled={saving}
            data-testid="commission-mode-confirm-btn"
          >
            {t('business.locations.commissionMode.confirmCta', 'Confirm switch')}
          </Button>
        </DialogActions>
      </Dialog>
    </Stack>
  );
};

export default CommissionPricingModeCard;
