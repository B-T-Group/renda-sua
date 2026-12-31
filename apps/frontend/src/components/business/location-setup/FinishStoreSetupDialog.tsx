import {
  CheckCircleOutline,
  ChevronRight,
  LocationOnOutlined,
} from '@mui/icons-material';
import {
  Alert,
  Box,
  Button,
  ButtonBase,
  Checkbox,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  Paper,
  Stack,
  Typography,
} from '@mui/material';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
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
import BusinessLocationSelector, {
  LocationTypeChip,
} from '../locations/BusinessLocationSelector';
import {
  copiedIdsFromSetupResponse,
  formatSetupStatus,
  normalizeStoreSetupStatus,
  setupLocationName,
} from '../../../utils/storeSetupLocations';
import { publishStoreSetupChange } from '../../../utils/storeSetupEvents';
import { WorkingHoursSetupStep } from './WorkingHoursSetupStep';

interface DialogProps {
  open: boolean;
  status: StoreSetupStatus;
  initialLocationId?: string | null;
  onClose: () => void;
  onCompleted: () => void;
  closeAfterSave?: boolean;
}

type HoursChoice = Exclude<WorkingHoursChoice, 'same_as_primary' | 'skip'>;
interface Draft {
  stepIdx: number;
  isRestaurant: boolean | null;
  commissionMode: CommissionPricingMode;
  hoursChoice: HoursChoice;
  customHours: ServiceHoursValue;
  copyToOther: boolean;
}

function getNormalizedLocations(
  status: StoreSetupStatus
): StoreSetupLocationSummary[] {
  return normalizeStoreSetupStatus(status).locations ?? [];
}

export const FinishStoreSetupDialog: React.FC<DialogProps> = ({
  open,
  status,
  initialLocationId,
  onClose,
  onCompleted,
  closeAfterSave = false,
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

  const [selectedId, setSelectedId] = useState<string | null>(
    initialLocationId ?? null
  );
  const activeLocation =
    allLocations.find((l) => l.locationId === selectedId) ??
    incompleteLocations[0] ??
    allLocations[0] ??
    null;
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

  const drafts = useRef<Record<string, Draft>>({});
  const loadDraft = (
    location: StoreSetupLocationSummary | null,
    allowCopy: boolean
  ) => {
    if (!location) return;
    const d: Draft = drafts.current[location.locationId] ?? {
      stepIdx: 0,
      isRestaurant: location.needsRestaurantChoice
        ? null
        : location.isRestaurant,
      commissionMode:
        location.commissionPricingMode || NEW_LOCATION_COMMISSION_PRICING_MODE,
      hoursChoice: 'mon_sat',
      customHours: createDefaultCustomHoursValue(),
      copyToOther: allowCopy,
    };
    setSelectedId(location.locationId);
    setStepIdx(d.stepIdx);
    setIsRestaurant(d.isRestaurant);
    setCommissionMode(d.commissionMode);
    setHoursChoice(d.hoursChoice);
    setCustomHours(d.customHours);
    setCopyToOther(d.copyToOther);
    setError(null);
  };
  const rememberDraft = () => {
    if (!activeLocation) return;
    drafts.current[activeLocation.locationId] = {
      stepIdx,
      isRestaurant,
      commissionMode,
      hoursChoice,
      customHours,
      copyToOther,
    };
  };

  useEffect(() => {
    if (!open) return;
    drafts.current = {};
    const initial =
      allLocations.find((l) => l.locationId === initialLocationId) ??
      allLocations.find((l) => !l.completed) ??
      allLocations[0] ??
      null;
    loadDraft(initial, !initialLocationId);
    // Initialize only when the dialog opens or is opened for another location.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialLocationId]);

  const selectLocation = (id: string) => {
    if (saving) return;
    rememberDraft();
    loadDraft(allLocations.find((l) => l.locationId === id) ?? null, false);
  };
  const activeDone = Boolean(
    activeLocation && completedIds.includes(activeLocation.locationId)
  );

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

    if (activeDone || saving) return;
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
      const response = await completeStoreSetup(apiClient, targetId, {
        ...(activeLocation?.needsRestaurantChoice
          ? { is_restaurant: resolvedRestaurant }
          : {}),
        commission_pricing_mode: commissionMode,
        operating_hours: operatingHours ?? {},
        ...(copyIds ? { copyToLocationIds: copyIds } : {}),
      });
      const copied = copiedIdsFromSetupResponse(response);
      const newlyCompleted = [targetId, ...copied];
      const nextCompleted = Array.from(
        new Set([...completedIds, ...newlyCompleted])
      );
      setCompletedIds(nextCompleted);
      newlyCompleted.forEach((id) => delete drafts.current[id]);
      publishStoreSetupChange({
        completed: [
          {
            locationId: targetId,
            isRestaurant: resolvedRestaurant,
            commissionPricingMode: commissionMode,
          },
          ...copied.map((locationId) => ({
            locationId,
            commissionPricingMode: commissionMode,
          })),
        ],
      });
      const nextLocation = allLocations.find(
        (l) => !nextCompleted.includes(l.locationId)
      );
      if (!nextLocation) {
        onCompleted();
      } else if (closeAfterSave) {
        onClose();
      } else {
        loadDraft(nextLocation, false);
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

        {allLocations.length > 1 ? (
          <Box data-testid="finish-store-location-list">
            <BusinessLocationSelector
              testId="finish-store-location-selector"
              locations={allLocations.map((l) => ({
                id: l.locationId,
                name: setupLocationName(
                  l,
                  status.locationId === l.locationId
                    ? status.locationName
                    : null,
                  isFr
                ),
                is_restaurant: l.isRestaurant,
              }))}
              value={activeLocation?.locationId ?? ''}
              onChange={selectLocation}
              disabled={saving}
              details={Object.fromEntries(
                allLocations.map((l) => [
                  l.locationId,
                  formatSetupStatus(
                    { ...l, completed: completedIds.includes(l.locationId) },
                    isFr
                  ),
                ])
              )}
            />
          </Box>
        ) : activeLocation ? (
          <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 2 }}>
            <Typography fontWeight={700}>
              {setupLocationName(activeLocation, status.locationName, isFr)}
            </Typography>
            <LocationTypeChip isRestaurant={activeLocation.isRestaurant} />
          </Stack>
        ) : null}

        {error && (
          <Alert severity="error" sx={{ mb: 2 }}>
            {error}
          </Alert>
        )}

        {activeDone ? (
          <WebCompletedLocation
            locationId={activeLocation!.locationId}
            onClose={onClose}
          />
        ) : null}

        {!activeDone && active === 'restaurant' && (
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

        {!activeDone && active === 'commission' && (
          <CommissionModelSetupStep
            value={commissionMode}
            onChange={setCommissionMode}
            isRestaurant={
              typeof isRestaurant === 'boolean'
                ? isRestaurant
                : activeLocation?.isRestaurant ?? status.isRestaurant
            }
            countryCode={activeLocation?.country || status.country}
            countryName={activeLocation?.country || status.country}
            currencyCode={null}
          />
        )}

        {!activeDone && active === 'hours' && (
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
                  siblingIncompleteIds.length > 1
                    ? isFr
                      ? 'Copier les horaires et la tarification vers les autres points de vente'
                      : 'Copy hours and pricing to the other locations'
                    : isFr
                    ? 'Copier les horaires et la tarification vers l’autre point de vente'
                    : 'Copy hours and pricing to the other location'
                }
              />
            )}
          </Stack>
        )}
      </DialogContent>
      <DialogActions
        sx={{
          px: { xs: 2, sm: 3 },
          pb: 2.5,
          flexDirection: 'column',
          alignItems: 'stretch',
          gap: 1,
          '& > :not(style) ~ :not(style)': { ml: 0 },
          '& .MuiButton-root': {
            width: '100%',
            minHeight: 44,
            whiteSpace: 'normal',
            overflow: 'visible',
            textOverflow: 'clip',
            overflowWrap: 'anywhere',
            textTransform: 'none',
          },
        }}
      >
        {!activeDone && (
          <Button
            variant="contained"
            disabled={saving}
            onClick={() => void handleNext()}
            data-testid="finish-store-setup-next"
            sx={{ fontWeight: 700 }}
          >
            {isLast
              ? t('presignup.saveAndContinue', 'Save and continue')
              : t('common.next', 'Next')}
          </Button>
        )}
        {stepIdx > 0 ? (
          <Button
            variant="outlined"
            onClick={() => setStepIdx((i) => Math.max(0, i - 1))}
            disabled={saving}
          >
            {t('common.back', 'Back')}
          </Button>
        ) : (
          <Button variant="outlined" onClick={onClose} disabled={saving}>
            {t('common.cancel', 'Cancel')}
          </Button>
        )}
      </DialogActions>
    </Dialog>
  );
};

const WebCompletedLocation: React.FC<{
  locationId: string;
  onClose: () => void;
}> = ({ locationId, onClose }) => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  return (
    <Stack spacing={2} alignItems="flex-start">
      <Alert severity="success" sx={{ width: '100%' }}>
        {t('locationPicker.ready', 'This location is ready.')}
      </Alert>
      <Button
        variant="contained"
        onClick={() => {
          onClose();
          navigate(
            '/business/location-settings?location=' +
              encodeURIComponent(locationId)
          );
        }}
      >
        {t('locationPicker.manage', 'Manage location settings')}
      </Button>
    </Stack>
  );
};

interface BannerProps {
  onManageLocation?: (locationId: string) => void;
  status: StoreSetupStatus;
  onOpen: (locationId?: string) => void;
  onAddAddress?: () => void;
}

export const FinishStoreSetupBanner: React.FC<BannerProps> = ({
  status,
  onOpen,
  onAddAddress,
  onManageLocation,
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
              onClick={onAddAddress ?? (() => onOpen())}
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
  const incomplete = locations.filter((l) => !l.completed);
  if (locations.length > 0 && incomplete.length === 0) return null;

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
          <Box
            sx={{
              border: 1,
              borderColor: 'divider',
              borderRadius: 2,
              overflow: 'hidden',
            }}
          >
            {locations.map((loc, index) => (
              <ButtonBase
                key={loc.locationId}
                data-testid={'finish-store-location-' + loc.locationId}
                onClick={() => {
                  if (loc.completed && onManageLocation) {
                    onManageLocation(loc.locationId);
                  } else {
                    onOpen(loc.locationId);
                  }
                }}
                sx={{
                  display: 'flex',
                  width: '100%',
                  minHeight: 64,
                  px: 1.5,
                  py: 1.25,
                  gap: 1.25,
                  textAlign: 'left',
                  borderTop: index > 0 ? 1 : 0,
                  borderColor: 'divider',
                  '&:hover': { bgcolor: 'action.hover' },
                }}
              >
                <Box sx={{ flex: 1, minWidth: 0 }}>
                  <Typography
                    variant="body2"
                    fontWeight={600}
                    sx={{ overflowWrap: 'anywhere' }}
                  >
                    {setupLocationName(
                      loc,
                      locations.find((l) => l.locationName)?.locationName ||
                        status.locationName,
                      isFr
                    )}
                  </Typography>
                  <Stack
                    direction="row"
                    spacing={0.5}
                    alignItems="center"
                    sx={{ mt: 0.25 }}
                  >
                    {loc.completed && (
                      <CheckCircleOutline
                        color="success"
                        sx={{ fontSize: 16 }}
                      />
                    )}
                    <Typography
                      variant="caption"
                      color={loc.completed ? 'success.main' : 'text.secondary'}
                    >
                      {formatSetupStatus(loc, isFr)}
                    </Typography>
                  </Stack>
                </Box>
                <LocationTypeChip isRestaurant={loc.isRestaurant} />
                <ChevronRight color="action" fontSize="small" />
              </ButtonBase>
            ))}
          </Box>
        )}
        <Box>
          <Button
            variant="contained"
            onClick={() => onOpen()}
            data-testid="finish-store-setup-open"
            sx={{ textTransform: 'none', fontWeight: 700, borderRadius: 2 }}
          >
            {incomplete.length > 1
              ? t('common.continue', 'Continue')
              : t('presignup.finishStoreTitle', 'Finish your store')}
          </Button>
        </Box>
      </Stack>
    </Paper>
  );
};
