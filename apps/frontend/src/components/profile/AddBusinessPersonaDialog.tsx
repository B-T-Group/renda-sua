import {
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControl,
  InputLabel,
  LinearProgress,
  MenuItem,
  Select,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  NEW_LOCATION_COMMISSION_PRICING_MODE,
  type CommissionPricingMode,
} from '../../utils/buyerPrice';
import type { OperatingHours } from '../../utils/operatingHours';
import type { ServiceHoursValue } from '../admin/ServiceHoursEditor';
import {
  CommissionModelSetupStep,
  createDefaultCustomHoursValue,
  resolveOperatingHoursFromChoice,
  RestaurantSetupStep,
  validateWorkingHoursSelection,
  type WorkingHoursChoice,
  WorkingHoursSetupStep,
} from '../business/location-setup';
import ReferralCodeEntryButton from '../common/ReferralCodeEntryButton';

export interface AddBusinessPersonaPayload {
  name: string;
  main_interest: 'sell_items' | 'rent_items' | 'both';
  referral_agent_code?: string;
  is_restaurant: boolean;
  commission_pricing_mode: CommissionPricingMode;
  operating_hours?: OperatingHours;
}

export interface AddBusinessPersonaDialogProps {
  open: boolean;
  onClose: () => void;
  onSubmit: (payload: AddBusinessPersonaPayload) => void | Promise<void>;
  submitting?: boolean;
  defaultFirstName?: string | null;
  countryCode?: string | null;
  initialReferralCode?: string;
}

type PersonaStepId =
  | 'details'
  | 'restaurant'
  | 'commissionModel'
  | 'workingHours';

const STEPS: PersonaStepId[] = [
  'details',
  'restaurant',
  'commissionModel',
  'workingHours',
];

export const AddBusinessPersonaDialog: React.FC<
  AddBusinessPersonaDialogProps
> = ({
  open,
  onClose,
  onSubmit,
  submitting = false,
  defaultFirstName = null,
  countryCode = null,
  initialReferralCode = '',
}) => {
  const { t } = useTranslation();

  const [step, setStep] = useState<PersonaStepId>('details');
  const [businessName, setBusinessName] = useState('');
  const [mainInterest, setMainInterest] = useState<
    'sell_items' | 'rent_items' | 'both'
  >('sell_items');
  const [referralCode, setReferralCode] = useState(initialReferralCode);
  const [isRestaurant, setIsRestaurant] = useState<boolean | null>(null);
  const [restaurantError, setRestaurantError] = useState<string | null>(null);
  const [commissionPricingMode, setCommissionPricingMode] =
    useState<CommissionPricingMode>(
      NEW_LOCATION_COMMISSION_PRICING_MODE
    );
  const [workingHoursChoice, setWorkingHoursChoice] =
    useState<Exclude<WorkingHoursChoice, 'same_as_primary'>>('mon_sat');
  const [customHours, setCustomHours] = useState<ServiceHoursValue>(() =>
    createDefaultCustomHoursValue()
  );
  const [hoursError, setHoursError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setStep('details');
    setBusinessName('');
    setMainInterest('sell_items');
    setReferralCode(initialReferralCode);
    setIsRestaurant(null);
    setRestaurantError(null);
    setCommissionPricingMode(NEW_LOCATION_COMMISSION_PRICING_MODE);
    setWorkingHoursChoice('mon_sat');
    setCustomHours(createDefaultCustomHoursValue());
    setHoursError(null);
  }, [open, initialReferralCode]);

  const stepIndex = STEPS.indexOf(step);
  const progressPercent = ((stepIndex + 1) / STEPS.length) * 100;

  const stepLabels: Record<PersonaStepId, string> = {
    details: t('locationSetup.steps.details', 'Details'),
    restaurant: t('locationSetup.steps.restaurant', 'Restaurant'),
    commissionModel: t('locationSetup.steps.commissionModel', 'Commission model'),
    workingHours: t('locationSetup.steps.workingHours', 'Working hours'),
  };

  const handleBack = () => {
    if (stepIndex > 0) setStep(STEPS[stepIndex - 1]);
  };

  const handleNextFromRestaurant = () => {
    if (typeof isRestaurant !== 'boolean') {
      setRestaurantError(
        t('locationSetup.restaurant.required', 'Please choose Yes or No.')
      );
      return;
    }
    setRestaurantError(null);
    setStep('commissionModel');
  };

  const buildPayload = (skipHours: boolean): AddBusinessPersonaPayload => {
    const fallback =
      defaultFirstName?.trim() != null && defaultFirstName.trim() !== ''
        ? `${defaultFirstName.trim()}'s Business`
        : t('profile.defaultBusinessName', 'My business');
    const name = businessName.trim() || fallback;
    const trimmedReferral = referralCode.trim();
    const operatingHours = skipHours
      ? undefined
      : resolveOperatingHoursFromChoice(workingHoursChoice, customHours);

    return {
      name,
      main_interest: mainInterest,
      ...(trimmedReferral
        ? { referral_agent_code: trimmedReferral.toUpperCase() }
        : {}),
      is_restaurant: isRestaurant === true,
      commission_pricing_mode: commissionPricingMode,
      ...(operatingHours ? { operating_hours: operatingHours } : {}),
    };
  };

  const handleSubmit = (skipHours: boolean) => {
    if (!skipHours) {
      const err = validateWorkingHoursSelection(
        workingHoursChoice,
        customHours,
        isRestaurant === true
      );
      if (err === 'invalid_range') {
        setHoursError(
          t(
            'locationSetup.workingHours.invalidRange',
            'Closing time must be after opening time.'
          )
        );
        return;
      }
      if (err === 'all_closed') {
        setHoursError(
          t(
            'locationSetup.workingHours.allClosedRestaurant',
            'Restaurants must be open at least one day.'
          )
        );
        return;
      }
    }
    setHoursError(null);
    void onSubmit(buildPayload(skipHours));
  };

  return (
    <Dialog
      open={open}
      onClose={() => !submitting && onClose()}
      fullWidth
      maxWidth="sm"
    >
      <DialogTitle sx={{ pb: 1 }}>
        <Typography variant="h6" component="span" sx={{ fontWeight: 700 }}>
          {t('profile.addBusinessDialogTitle', 'Business profile')}
        </Typography>
        <Stack
          direction="row"
          justifyContent="space-between"
          alignItems="center"
          sx={{ mt: 1, mb: 0.5 }}
        >
          <Typography variant="caption" color="text.secondary">
            {t('locationSetup.stepOf', 'Step {{current}} of {{total}}', {
              current: stepIndex + 1,
              total: STEPS.length,
            })}
          </Typography>
          <Typography
            variant="caption"
            color="text.secondary"
            sx={{ fontWeight: 600 }}
          >
            {stepLabels[step]}
          </Typography>
        </Stack>
        <LinearProgress
          variant="determinate"
          value={progressPercent}
          sx={{ height: 4, borderRadius: 2 }}
        />
      </DialogTitle>

      <DialogContent>
        <Stack spacing={2} sx={{ mt: 1 }}>
          {step === 'details' ? (
            <>
              <TextField
                fullWidth
                label={t('completeProfile.businessNameLabel', 'Business name')}
                value={businessName}
                onChange={(e) => setBusinessName(e.target.value)}
                placeholder={`${defaultFirstName ?? ''}'s Business`}
              />
              <FormControl fullWidth size="small">
                <InputLabel>
                  {t('completeProfile.mainInterestLabel', 'Focus')}
                </InputLabel>
                <Select
                  label={t('completeProfile.mainInterestLabel', 'Focus')}
                  value={mainInterest}
                  onChange={(e) =>
                    setMainInterest(
                      e.target.value as 'sell_items' | 'rent_items' | 'both'
                    )
                  }
                >
                  <MenuItem value="sell_items">
                    {t(
                      'completeProfile.mainInterest.sellItems',
                      'Selling products'
                    )}
                  </MenuItem>
                  <MenuItem value="rent_items">
                    {t(
                      'completeProfile.mainInterest.rentItems',
                      'Renting out items'
                    )}
                  </MenuItem>
                  <MenuItem value="both">
                    {t(
                      'completeProfile.mainInterest.both',
                      'Both selling and renting'
                    )}
                  </MenuItem>
                </Select>
              </FormControl>
              <ReferralCodeEntryButton
                value={referralCode}
                onChange={setReferralCode}
              />
            </>
          ) : null}

          {step === 'restaurant' ? (
            <RestaurantSetupStep
              value={isRestaurant}
              onChange={(val) => {
                setIsRestaurant(val);
                setRestaurantError(null);
              }}
              countryCode={countryCode}
              error={restaurantError}
            />
          ) : null}

          {step === 'commissionModel' ? (
            <CommissionModelSetupStep
              value={commissionPricingMode}
              onChange={setCommissionPricingMode}
              isRestaurant={isRestaurant === true}
              countryCode={countryCode}
              onChangeRestaurant={() => setStep('restaurant')}
            />
          ) : null}

          {step === 'workingHours' ? (
            <WorkingHoursSetupStep
              choice={workingHoursChoice}
              onChoiceChange={(next) => {
                if (next !== 'same_as_primary') {
                  setWorkingHoursChoice(next);
                  setHoursError(null);
                }
              }}
              customValue={customHours}
              onCustomChange={(next) => {
                setCustomHours(next);
                setHoursError(null);
              }}
              isRestaurant={isRestaurant === true}
              error={hoursError}
            />
          ) : null}
        </Stack>
      </DialogContent>

      <DialogActions sx={{ px: 3, pb: 2, flexWrap: 'wrap', gap: 1 }}>
        {step === 'details' ? (
          <>
            <Button onClick={onClose} disabled={submitting}>
              {t('common.cancel', 'Cancel')}
            </Button>
            <Button
              variant="contained"
              onClick={() => setStep('restaurant')}
              disabled={submitting}
              data-testid="add-business-persona-next"
            >
              {t('signupPage.next', 'Next')}
            </Button>
          </>
        ) : null}

        {step === 'restaurant' ? (
          <>
            <Button onClick={handleBack} disabled={submitting}>
              {t('signupPage.back', 'Back')}
            </Button>
            <Button
              variant="contained"
              onClick={handleNextFromRestaurant}
              disabled={submitting}
              data-testid="add-business-persona-next"
            >
              {t('signupPage.next', 'Next')}
            </Button>
          </>
        ) : null}

        {step === 'commissionModel' ? (
          <>
            <Button onClick={handleBack} disabled={submitting}>
              {t('signupPage.back', 'Back')}
            </Button>
            <Button
              variant="contained"
              onClick={() => setStep('workingHours')}
              disabled={submitting}
              data-testid="add-business-persona-next"
            >
              {t('signupPage.next', 'Next')}
            </Button>
          </>
        ) : null}

        {step === 'workingHours' ? (
          <>
            <Button onClick={handleBack} disabled={submitting}>
              {t('signupPage.back', 'Back')}
            </Button>
            <Button
              variant="outlined"
              onClick={() => handleSubmit(true)}
              disabled={submitting}
              data-testid="add-business-persona-skip-hours"
            >
              {t('locationSetup.workingHours.setLater', 'Set later')}
            </Button>
            <Button
              variant="contained"
              onClick={() => handleSubmit(false)}
              disabled={submitting}
              data-testid="add-business-persona-submit"
            >
              {t('profile.confirmAddBusiness', 'Enable business mode')}
            </Button>
          </>
        ) : null}
      </DialogActions>
    </Dialog>
  );
};

export default AddBusinessPersonaDialog;
