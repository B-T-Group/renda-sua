import {
  Alert,
  Box,
  Button,
  Collapse,
  Divider,
  Skeleton,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import { useSnackbar } from 'notistack';
import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import SettingToggleRow from './SettingToggleRow';
import { isOwnerForbidden, LocationSectionActions } from './sectionTypes';

const SHORT =
  'When on, customers order first. After you confirm, they have 45 minutes to pay with Mobile Money (3 hours for cooked food). Unpaid orders are cancelled and the stock goes back on sale.';

const HowCustomersPaySection: React.FC<LocationSectionActions> = (props) => {
  const {
    location,
    isStripeRail,
    cashOnlyMarket = false,
    railLoading,
    isOwnBusiness,
    updateLocation,
  } = props;
  const { t } = useTranslation();
  const { enqueueSnackbar } = useSnackbar();
  const [checked, setChecked] = useState(location.pay_at_confirm === true);
  const [allowCash, setAllowCash] = useState(
    location.allow_cash_at_pickup !== false
  );
  const [maxCashDraft, setMaxCashDraft] = useState(
    location.max_cash_order_amount != null
      ? String(location.max_cash_order_amount)
      : ''
  );
  const [savingCap, setSavingCap] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [detailsOpen, setDetailsOpen] = useState(false);

  if (railLoading) return <Skeleton variant="rounded" height={96} />;

  const commit = async (next: boolean) => {
    if (!isOwnBusiness) return;
    const previous = checked;
    setChecked(next);
    setError(null);
    try {
      await updateLocation(location.id, { pay_at_confirm: next });
      enqueueSnackbar(
        t('business.locations.payAfter.saved', 'Payment setting saved'),
        { variant: 'success' }
      );
    } catch (err: unknown) {
      setChecked(previous);
      setError(
        isOwnerForbidden(err)
          ? t(
              'business.locations.payAfter.ownerOnly',
              'Only the business owner can change this.'
            )
          : t(
              'business.locations.payAfter.saveFailed',
              "Couldn't save how customers pay. Please try again."
            )
      );
    }
  };

  const commitAllowCash = async (next: boolean) => {
    if (!isOwnBusiness || cashOnlyMarket) return;
    const previous = allowCash;
    setAllowCash(next);
    setError(null);
    try {
      await updateLocation(location.id, { allow_cash_at_pickup: next });
      enqueueSnackbar(
        t(
          'business.locations.cashAtPickup.saved',
          'Cash at Pickup setting saved'
        ),
        { variant: 'success' }
      );
    } catch (err: unknown) {
      setAllowCash(previous);
      setError(
        isOwnerForbidden(err)
          ? t(
              'business.locations.payAfter.ownerOnly',
              'Only the business owner can change this.'
            )
          : t(
              'business.locations.cashAtPickup.saveFailed',
              "Couldn't save Cash at Pickup settings. Please try again."
            )
      );
    }
  };

  const commitMaxCash = async () => {
    if (!isOwnBusiness) return;
    const trimmed = maxCashDraft.trim();
    let parsed: number | null = null;
    if (trimmed !== '') {
      const num = Number(trimmed);
      if (!Number.isFinite(num) || num <= 0) {
        setError(
          t(
            'business.locations.cashAtPickup.invalidCap',
            'Enter a positive amount, or leave blank for no limit.'
          )
        );
        return;
      }
      parsed = Number(num.toFixed(2));
    }
    setSavingCap(true);
    setError(null);
    try {
      await updateLocation(location.id, { max_cash_order_amount: parsed });
      enqueueSnackbar(
        t(
          'business.locations.cashAtPickup.saved',
          'Cash at Pickup setting saved'
        ),
        { variant: 'success' }
      );
    } catch (err: unknown) {
      setError(
        isOwnerForbidden(err)
          ? t(
              'business.locations.payAfter.ownerOnly',
              'Only the business owner can change this.'
            )
          : t(
              'business.locations.cashAtPickup.saveFailed',
              "Couldn't save Cash at Pickup settings. Please try again."
            )
      );
    } finally {
      setSavingCap(false);
    }
  };

  const showMaxCap = cashOnlyMarket || allowCash;

  return (
    <Stack
      spacing={2}
      component="section"
      aria-label={t('business.locations.payAfter.section', 'How customers pay')}
    >
      <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>
        {t('business.locations.payAfter.section', 'How customers pay')}
      </Typography>

      {!isStripeRail && !cashOnlyMarket ? (
        <Stack spacing={1}>
          <SettingToggleRow
            label={t(
              'business.locations.payAfter.label',
              'Ask customers to pay after you confirm'
            )}
            consequence={t('business.locations.payAfter.short', SHORT)}
            checked={checked}
            disabled={!isOwnBusiness}
            onCommit={(next) => void commit(next)}
            confirmFor={(next) => payConfirm(next, t)}
          />
          <Typography
            variant="body2"
            color="primary"
            sx={{ cursor: 'pointer' }}
            onClick={() => setDetailsOpen((open) => !open)}
          >
            {t('business.locations.payAfter.goodToKnow', 'Good to know')}
          </Typography>
          <Collapse in={detailsOpen}>
            <PayAfterDetails />
          </Collapse>
          <Divider sx={{ my: 1 }} />
        </Stack>
      ) : null}

      <Stack spacing={1.5} data-testid="cash-at-pickup-location-settings">
        {cashOnlyMarket ? (
          <Alert severity="info" data-testid="cash-at-pickup-locked-on">
            {t(
              'business.cashAtPickup.cashOnlyBannerTitle',
              'Cash at Pickup active · Mobile Money coming soon'
            )}
          </Alert>
        ) : (
          <SettingToggleRow
            label={t(
              'business.locations.cashAtPickup.toggleLabel',
              'Accept Cash at Pickup'
            )}
            consequence={t(
              'business.locations.cashAtPickup.toggleHelp',
              'Customers can pay cash directly when collecting pickup or eat-in orders. 0% Rendasua commission and $0 client service fee.'
            )}
            checked={allowCash}
            disabled={!isOwnBusiness}
            onCommit={(next) => void commitAllowCash(next)}
          />
        )}

        {showMaxCap ? (
          <Box>
            <Stack
              direction={{ xs: 'column', sm: 'row' }}
              spacing={1.5}
              alignItems={{ sm: 'flex-start' }}
            >
              <TextField
                type="number"
                size="small"
                label={t(
                  'business.locations.cashAtPickup.maxAmountLabel',
                  'Max cash order amount (optional)'
                )}
                helperText={t(
                  'business.locations.cashAtPickup.maxAmountHelp',
                  'Leave blank for no limit. Larger orders will require online payment.'
                )}
                value={maxCashDraft}
                onChange={(e) => setMaxCashDraft(e.target.value)}
                disabled={!isOwnBusiness || savingCap}
                inputProps={{
                  min: 0,
                  step: 'any',
                  'data-testid': 'max-cash-order-amount-input',
                }}
                sx={{ maxWidth: 320 }}
              />
              <Button
                variant="outlined"
                onClick={() => void commitMaxCash()}
                disabled={!isOwnBusiness || savingCap}
                data-testid="save-max-cash-order-amount"
                sx={{ mt: { sm: 0.25 } }}
              >
                {t('common.save', 'Save')}
              </Button>
            </Stack>
          </Box>
        ) : null}
      </Stack>

      <Typography variant="caption" color="text.secondary">
        {t(
          'business.locations.payAfter.ownerOnly',
          'Only the business owner can change this.'
        )}
      </Typography>
      {error ? <Alert severity="error">{error}</Alert> : null}
    </Stack>
  );
};

function payConfirm(
  next: boolean,
  t: (key: string, fallback: string) => string
) {
  if (next) {
    return {
      title: t(
        'business.locations.payAfter.turnOnTitle',
        'Turn on pay after you confirm?'
      ),
      body: t(
        'business.locations.payAfter.turnOnBody',
        SHORT + " Customers will see 'Pay after the store confirms' on this location's items."
      ),
      confirmLabel: t('business.locations.payAfter.turnOn', 'Turn on'),
    };
  }
  return {
    title: t(
      'business.locations.payAfter.turnOffTitle',
      'Turn off pay after you confirm?'
    ),
    body: t(
      'business.locations.payAfter.turnOffBody',
      'Customers will pay when they order, as set on each item.'
    ),
    confirmLabel: t('business.locations.payAfter.turnOff', 'Turn off'),
  };
}

const PayAfterDetails: React.FC = () => {
  const { t } = useTranslation();
  return (
    <Stack spacing={0.75} sx={{ pl: 1, pt: 0.5 }}>
      <Typography variant="body2" color="text.secondary">
        {t(
          'business.locations.payAfter.detailTiming',
          'Applies to ASAP Mobile Money orders at this location. Scheduled orders keep their usual payment timing.'
        )}
      </Typography>
      <Typography variant="body2" color="text.secondary">
        {t(
          'business.locations.payAfter.detailStock',
          'Stock is reserved while you confirm and while the customer pays, then released automatically if they do not pay in time.'
        )}
      </Typography>
    </Stack>
  );
};

export default HowCustomersPaySection;
