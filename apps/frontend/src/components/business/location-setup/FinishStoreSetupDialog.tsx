import { CheckCircleOutline, RadioButtonUnchecked } from '@mui/icons-material';
import {
  Alert,
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Paper,
  Stack,
  Typography,
} from '@mui/material';
import React, { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useApiClient } from '../../../hooks/useApiClient';
import {
  NEW_LOCATION_COMMISSION_PRICING_MODE,
  type CommissionPricingMode,
} from '../../../utils/buyerPrice';
import {
  completeStoreSetup,
  type StoreSetupStatus,
} from '../../../utils/signupDraftApi';
import type { ServiceHoursValue } from '../../admin/ServiceHoursEditor';
import { CommissionModelSetupStep } from './CommissionModelSetupStep';
import {
  createDefaultCustomHoursValue,
  resolveOperatingHoursFromChoice,
  validateWorkingHoursSelection,
  type WorkingHoursChoice,
} from './locationSetupPresets';
import { RestaurantSetupStep } from './RestaurantSetupStep';
import { WorkingHoursSetupStep } from './WorkingHoursSetupStep';

interface DialogProps {
  open: boolean;
  status: StoreSetupStatus;
  onClose: () => void;
  onCompleted: () => void;
}

export const FinishStoreSetupDialog: React.FC<DialogProps> = ({
  open,
  status,
  onClose,
  onCompleted,
}) => {
  const { t } = useTranslation();
  const apiClient = useApiClient();

  const steps = useMemo(() => {
    const out: Array<'restaurant' | 'commission' | 'hours'> = [];
    if (status.needsRestaurantChoice) out.push('restaurant');
    out.push('commission', 'hours');
    return out;
  }, [status.needsRestaurantChoice]);

  const [stepIdx, setStepIdx] = useState(0);
  const [isRestaurant, setIsRestaurant] = useState<boolean | null>(
    status.needsRestaurantChoice ? null : status.isRestaurant
  );
  const [commissionMode, setCommissionMode] = useState<CommissionPricingMode>(
    status.commissionPricingMode || NEW_LOCATION_COMMISSION_PRICING_MODE
  );
  const [hoursChoice, setHoursChoice] = useState<
    Exclude<WorkingHoursChoice, 'same_as_primary' | 'skip'>
  >('mon_sat');
  const [customHours, setCustomHours] = useState<ServiceHoursValue>(() =>
    createDefaultCustomHoursValue()
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const active = steps[stepIdx] ?? 'commission';
  const isLast = stepIdx === steps.length - 1;

  const handleNext = async () => {
    setError(null);
    if (active === 'restaurant') {
      if (typeof isRestaurant !== 'boolean') {
        setError(
          t('locationSetup.restaurant.required', 'Please choose Yes or No.')
        );
        return;
      }
      setStepIdx((i) => i + 1);
      return;
    }
    if (active === 'commission') {
      setStepIdx((i) => i + 1);
      return;
    }

    // Final step: working hours
    const resolvedRestaurant =
      typeof isRestaurant === 'boolean' ? isRestaurant : status.isRestaurant;
    if (hoursChoice === 'custom') {
      const hoursErr = validateWorkingHoursSelection(
        'custom',
        customHours,
        resolvedRestaurant
      );
      if (hoursErr === 'invalid_range') {
        setError(
          t(
            'locationSetup.workingHours.invalidRange',
            'Closing time must be after opening time.'
          )
        );
        return;
      }
      if (hoursErr === 'all_closed') {
        setError(
          t(
            'locationSetup.workingHours.allClosedRestaurant',
            'Restaurants must be open at least one day.'
          )
        );
        return;
      }
    }

    const operatingHours = resolveOperatingHoursFromChoice(
      hoursChoice,
      customHours
    );
    if (!operatingHours || !status.locationId) {
      setError(
        t('presignup.finishStoreHoursRequired', 'Please select your working hours.')
      );
      return;
    }

    setSaving(true);
    try {
      await completeStoreSetup(apiClient, status.locationId, {
        ...(status.needsRestaurantChoice
          ? { is_restaurant: resolvedRestaurant }
          : {}),
        commission_pricing_mode: commissionMode,
        operating_hours: operatingHours,
      });
      onCompleted();
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { error?: string; message?: string } } })
          ?.response?.data?.error ||
        (err as Error)?.message ||
        t('presignup.finishStoreSaveError', 'Could not save store setup.');
      setError(msg);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={saving ? undefined : onClose}
      maxWidth="sm"
      fullWidth
    >
      <DialogTitle sx={{ fontWeight: 700 }}>
        {t('presignup.finishStoreTitle', 'Finish your store')}
      </DialogTitle>
      <DialogContent>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
          {t(
            'presignup.finishStoreSubtitle',
            'Complete these steps before publishing your first item.'
          )}
        </Typography>
        {error && (
          <Alert severity="error" sx={{ mb: 2 }}>
            {error}
          </Alert>
        )}

        {active === 'restaurant' && (
          <RestaurantSetupStep
            value={isRestaurant}
            onChange={(next) => {
              setIsRestaurant(next);
              setError(null);
            }}
            countryCode={status.country}
            countryName={status.country}
          />
        )}

        {active === 'commission' && (
          <CommissionModelSetupStep
            value={commissionMode}
            onChange={setCommissionMode}
            isRestaurant={
              typeof isRestaurant === 'boolean'
                ? isRestaurant
                : status.isRestaurant
            }
            countryCode={status.country}
            countryName={status.country}
            currencyCode={null}
          />
        )}

        {active === 'hours' && (
          <WorkingHoursSetupStep
            choice={hoursChoice}
            onChoiceChange={(next) => {
              if (next === 'mon_sat' || next === 'every_day' || next === 'custom') {
                setHoursChoice(next);
                setError(null);
              }
            }}
            customValue={customHours}
            onCustomChange={(next) => {
              setCustomHours(next);
              setError(null);
            }}
            isRestaurant={
              typeof isRestaurant === 'boolean'
                ? isRestaurant
                : status.isRestaurant
            }
          />
        )}
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2.5 }}>
        {stepIdx > 0 ? (
          <Button
            onClick={() => setStepIdx((i) => Math.max(0, i - 1))}
            disabled={saving}
            sx={{ textTransform: 'none' }}
          >
            {t('common.back', 'Back')}
          </Button>
        ) : (
          <Button
            onClick={onClose}
            disabled={saving}
            sx={{ textTransform: 'none' }}
          >
            {t('common.cancel', 'Cancel')}
          </Button>
        )}
        <Button
          variant="contained"
          disabled={saving}
          onClick={() => void handleNext()}
          data-testid="finish-store-setup-next"
          sx={{ textTransform: 'none', fontWeight: 700 }}
        >
          {isLast
            ? t('presignup.saveAndContinue', 'Save and continue')
            : t('common.next', 'Next')}
        </Button>
      </DialogActions>
    </Dialog>
  );
};

interface BannerProps {
  status: StoreSetupStatus;
  onOpen: () => void;
}

export const FinishStoreSetupBanner: React.FC<BannerProps> = ({
  status,
  onOpen,
}) => {
  const { t } = useTranslation();
  if (status.completed) return null;

  return (
    <Paper
      variant="outlined"
      data-testid="finish-store-setup-banner"
      sx={{
        p: 2,
        mb: 2,
        borderRadius: 3,
        borderColor: 'primary.main',
        bgcolor: 'background.paper',
      }}
    >
      <Stack spacing={1.25}>
        <Typography variant="subtitle1" fontWeight={700}>
          {t('presignup.finishStoreTitle', 'Finish your store')}
        </Typography>
        <Typography variant="body2" color="text.secondary">
          {t(
            'presignup.finishStoreSubtitle',
            'Complete these steps before publishing your first item.'
          )}
        </Typography>
        <Stack spacing={0.5}>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
            <CheckCircleOutline fontSize="small" color="success" />
            <Typography variant="body2">
              {t(
                'presignup.finishStoreDoneBasics',
                'Activities, business name and store address'
              )}
            </Typography>
          </Box>
          {status.needsRestaurantChoice && (
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
              <RadioButtonUnchecked fontSize="small" color="action" />
              <Typography variant="body2">
                {t(
                  'presignup.finishStoreStepRestaurant',
                  'Confirm restaurant type'
                )}
              </Typography>
            </Box>
          )}
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
            <RadioButtonUnchecked fontSize="small" color="action" />
            <Typography variant="body2">
              {t('presignup.finishStoreStepCommission', 'Commission pricing')}
            </Typography>
          </Box>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
            <RadioButtonUnchecked fontSize="small" color="action" />
            <Typography variant="body2">
              {t('presignup.finishStoreStepHours', 'Working hours')}
            </Typography>
          </Box>
        </Stack>
        <Box>
          <Button
            variant="contained"
            onClick={onOpen}
            data-testid="finish-store-setup-open"
            sx={{ textTransform: 'none', fontWeight: 700, borderRadius: 2 }}
          >
            {t('presignup.finishStoreTitle', 'Finish your store')}
          </Button>
        </Box>
      </Stack>
    </Paper>
  );
};
