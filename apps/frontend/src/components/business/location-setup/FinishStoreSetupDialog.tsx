import {
  CheckCircleOutline,
  LocationOnOutlined,
  RadioButtonUnchecked,
} from '@mui/icons-material';
import {
  Alert,
  Box,
  Button,
  Checkbox,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  Paper,
  Stack,
  Typography,
} from '@mui/material';
import React, { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useApiClient } from '../../../hooks/useApiClient';
import {
  NEW_LOCATION_COMMISSION_PRICING_MODE,
  type CommissionPricingMode,
} from '../../../utils/buyerPrice';
import {
  completeStoreSetup,
  type StoreSetupLocationSummary,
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

function getNormalizedLocations(status: StoreSetupStatus): StoreSetupLocationSummary[] {
  if (status.locations && status.locations.length > 0) {
    return status.locations;
  }
  if (!status.locationId) return [];
  return [
    {
      locationId: status.locationId,
      locationName: status.locationName || '',
      isRestaurant: status.isRestaurant,
      isPrimary: true,
      completed: status.completed,
      needsRestaurantChoice: status.needsRestaurantChoice,
      commissionPricingMode: status.commissionPricingMode,
      hoursConfirmed: status.hoursConfirmed,
    },
  ];
}

export const FinishStoreSetupDialog: React.FC<DialogProps> = ({
  open,
  status,
  onClose,
  onCompleted,
}) => {
  const { t, i18n } = useTranslation();
  const isFr = Boolean(i18n?.language?.toLowerCase().startsWith('fr'));
  const apiClient = useApiClient();

  const allLocations = useMemo(() => getNormalizedLocations(status), [status]);
  const [completedIds, setCompletedIds] = useState<string[]>(() =>
    allLocations.filter((l) => l.completed).map((l) => l.locationId)
  );

  useEffect(() => {
    setCompletedIds(allLocations.filter((l) => l.completed).map((l) => l.locationId));
  }, [allLocations]);

  const incompleteLocations = useMemo(
    () => allLocations.filter((l) => !completedIds.includes(l.locationId)),
    [allLocations, completedIds]
  );

  const activeLocation = incompleteLocations[0] ?? allLocations[0] ?? null;
  const siblingIncompleteIds = useMemo(
    () =>
      incompleteLocations
        .filter((l) => l.locationId !== activeLocation?.locationId)
        .map((l) => l.locationId),
    [activeLocation?.locationId, incompleteLocations]
  );

  const steps = useMemo(() => {
    const out: Array<'restaurant' | 'commission' | 'hours'> = [];
    if (activeLocation?.needsRestaurantChoice) out.push('restaurant');
    out.push('commission', 'hours');
    return out;
  }, [activeLocation?.needsRestaurantChoice]);

  const [stepIdx, setStepIdx] = useState(0);
  const [isRestaurant, setIsRestaurant] = useState<boolean | null>(
    activeLocation?.needsRestaurantChoice ? null : activeLocation?.isRestaurant ?? status.isRestaurant
  );
  const [commissionMode, setCommissionMode] = useState<CommissionPricingMode>(
    activeLocation?.commissionPricingMode ||
      status.commissionPricingMode ||
      NEW_LOCATION_COMMISSION_PRICING_MODE
  );
  const [hoursChoice, setHoursChoice] = useState<
    Exclude<WorkingHoursChoice, 'same_as_primary' | 'skip'>
  >('mon_sat');
  const [customHours, setCustomHours] = useState<ServiceHoursValue>(() =>
    createDefaultCustomHoursValue()
  );
  const [copyToOther, setCopyToOther] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!activeLocation) return;
    setStepIdx(0);
    setIsRestaurant(
      activeLocation.needsRestaurantChoice ? null : activeLocation.isRestaurant
    );
    setCommissionMode(
      activeLocation.commissionPricingMode || NEW_LOCATION_COMMISSION_PRICING_MODE
    );
  }, [activeLocation?.locationId]);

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

    const resolvedRestaurant =
      typeof isRestaurant === 'boolean'
        ? isRestaurant
        : activeLocation?.isRestaurant ?? status.isRestaurant;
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

    const targetId = activeLocation?.locationId || status.locationId;
    if (!targetId) {
      setError(
        isFr
          ? 'Ajoutez d’abord une adresse de boutique.'
          : 'Please add a store address first.'
      );
      return;
    }

    setSaving(true);
    try {
      const operatingHours = resolveOperatingHoursFromChoice(
        hoursChoice,
        customHours
      );
      const copyIds =
        copyToOther && siblingIncompleteIds.length > 0
          ? siblingIncompleteIds
          : undefined;
      await completeStoreSetup(apiClient, targetId, {
        ...(activeLocation?.needsRestaurantChoice
          ? { is_restaurant: resolvedRestaurant }
          : {}),
        commission_pricing_mode: commissionMode,
        operating_hours: operatingHours ?? {},
        ...(copyIds ? { copyToLocationIds: copyIds } : {}),
      });
      const newlyCompleted = [targetId, ...(copyIds ?? [])];
      const nextCompleted = Array.from(new Set([...completedIds, ...newlyCompleted]));
      setCompletedIds(nextCompleted);
      if (nextCompleted.length >= allLocations.length) {
        onCompleted();
      }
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

        {allLocations.length > 1 && (
          <Stack spacing={1} sx={{ mb: 2 }} data-testid="finish-store-location-list">
            {allLocations.map((loc) => {
              const done = completedIds.includes(loc.locationId);
              const isCurrent = activeLocation?.locationId === loc.locationId;
              return (
                <Paper
                  key={loc.locationId}
                  variant="outlined"
                  sx={{
                    px: 1.5,
                    py: 1,
                    borderRadius: 2,
                    borderColor: isCurrent ? 'primary.main' : 'divider',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 1,
                  }}
                >
                  <Stack direction="row" alignItems="center" spacing={1}>
                    {done ? (
                      <CheckCircleOutline fontSize="small" color="success" />
                    ) : (
                      <RadioButtonUnchecked
                        fontSize="small"
                        color={isCurrent ? 'primary' : 'action'}
                      />
                    )}
                    <Typography variant="body2" fontWeight={isCurrent ? 700 : 500}>
                      {loc.locationName}
                    </Typography>
                  </Stack>
                  <Chip
                    size="small"
                    color={loc.isRestaurant ? 'warning' : 'primary'}
                    variant="outlined"
                    label={
                      loc.isRestaurant ? 'Restaurant' : isFr ? 'Boutique' : 'Store'
                    }
                  />
                </Paper>
              );
            })}
          </Stack>
        )}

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
                : activeLocation?.isRestaurant ?? status.isRestaurant
            }
            countryCode={status.country}
            countryName={status.country}
            currencyCode={null}
          />
        )}

        {active === 'hours' && (
          <Stack spacing={2}>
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
                  : activeLocation?.isRestaurant ?? status.isRestaurant
              }
            />
            {siblingIncompleteIds.length > 0 && (
              <FormControlLabel
                control={
                  <Checkbox
                    checked={copyToOther}
                    onChange={(e) => setCopyToOther(e.target.checked)}
                    data-testid="finish-store-copy-to-other"
                  />
                }
                label={
                  isFr
                    ? 'Copier les horaires et la tarification vers l’autre boutique'
                    : 'Copy hours and pricing to the other location'
                }
              />
            )}
          </Stack>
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
  onAddAddress?: () => void;
}

export const FinishStoreSetupBanner: React.FC<BannerProps> = ({
  status,
  onOpen,
  onAddAddress,
}) => {
  const { t, i18n } = useTranslation();
  const isFr = Boolean(i18n?.language?.toLowerCase().startsWith('fr'));

  if (status.missingLocation) {
    return (
      <Paper
        variant="outlined"
        data-testid="add-store-address-recovery-card"
        sx={{
          p: 2,
          mb: 2,
          borderRadius: 3,
          borderColor: 'warning.main',
          bgcolor: 'background.paper',
        }}
      >
        <Stack spacing={1.25}>
          <Stack direction="row" alignItems="center" spacing={1}>
            <LocationOnOutlined color="warning" />
            <Typography variant="subtitle1" fontWeight={700}>
              {isFr
                ? 'Ajoutez l’adresse de votre boutique'
                : 'Add your store address'}
            </Typography>
          </Stack>
          <Typography variant="body2" color="text.secondary">
            {isFr
              ? 'Votre entreprise n’a pas encore d’adresse enregistrée. Ajoutez-la pour publier vos articles et recevoir des commandes.'
              : 'Your business does not have a store address yet. Add it to publish items and receive orders.'}
          </Typography>
          <Box>
            <Button
              variant="contained"
              color="warning"
              onClick={onAddAddress ?? onOpen}
              data-testid="add-store-address-cta"
              sx={{ textTransform: 'none', fontWeight: 700, borderRadius: 2 }}
            >
              {isFr ? 'Ajouter une adresse' : 'Add your store address'}
            </Button>
          </Box>
        </Stack>
      </Paper>
    );
  }

  if (status.completed) return null;

  const locations = getNormalizedLocations(status);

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
        {locations.length > 0 && (
          <Stack spacing={0.75}>
            {locations.map((loc) => (
              <Stack
                key={loc.locationId}
                direction="row"
                alignItems="center"
                spacing={1}
              >
                {loc.completed ? (
                  <CheckCircleOutline fontSize="small" color="success" />
                ) : (
                  <RadioButtonUnchecked fontSize="small" color="action" />
                )}
                <Typography variant="body2">{loc.locationName}</Typography>
                <Chip
                  size="small"
                  color={loc.isRestaurant ? 'warning' : 'primary'}
                  variant="outlined"
                  label={
                    loc.isRestaurant ? 'Restaurant' : isFr ? 'Boutique' : 'Store'
                  }
                />
              </Stack>
            ))}
          </Stack>
        )}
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
