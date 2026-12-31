import {
  Alert,
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Stack,
  Typography,
} from '@mui/material';
import { useSnackbar } from 'notistack';
import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  CommissionModeChoices,
  useCommissionLocationPricing,
} from '../CommissionModeChoices';
import { formatCommissionRate } from '../../../utils/commissionExample';
import {
  type CommissionPricingMode,
  normalizeCommissionPricingMode,
} from '../../../utils/buyerPrice';
import { isOwnerForbidden, type LocationSectionActions } from './sectionTypes';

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
  const fr = Boolean(i18n?.language?.toLowerCase().startsWith('fr'));
  const { enqueueSnackbar } = useSnackbar();
  const savedMode = normalizeCommissionPricingMode(location.commission_pricing_mode);
  const [draftMode, setDraftMode] = useState<CommissionPricingMode>(savedMode);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setDraftMode(savedMode);
  }, [savedMode]);

  const pricing = useCommissionLocationPricing({
    country: location.address?.country,
    isRestaurant: location.is_restaurant === true,
  });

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

  return (
    <Stack spacing={1.5} data-testid="commission-pricing-mode-card">
      <Box>
        <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>
          {t('business.locations.commissionMode.title', 'Commission pricing model')}
        </Typography>
        {pricing.rate != null ? (
          <Typography variant="body2" color="text.secondary">
            {t(
              'business.locations.commissionMode.subtitle',
              fr
                ? 'Choisissez comment la commission de {{pct}}\u00A0% de Rendasua s’applique à vos articles dans ce point de vente.'
                : 'Choose how Rendasua’s {{pct}}% commission applies to your items at this location.',
              { pct: formatCommissionRate(pricing.rate, i18n?.language) }
            )}
          </Typography>
        ) : null}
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

      <CommissionModeChoices
        value={draftMode}
        onChange={setDraftMode}
        disabled={!isOwnBusiness || saving}
        country={location.address?.country}
        isRestaurant={location.is_restaurant === true}
        testIdPrefix="commission-mode"
        includedBadge={t('business.locations.commissionMode.defaultBadge', 'Default')}
      />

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
