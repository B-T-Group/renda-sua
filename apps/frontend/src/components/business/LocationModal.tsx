import AccessTimeOutlinedIcon from '@mui/icons-material/AccessTimeOutlined';
import ContentCopyOutlinedIcon from '@mui/icons-material/ContentCopyOutlined';
import LocalOfferOutlinedIcon from '@mui/icons-material/LocalOfferOutlined';
import LocationOnOutlinedIcon from '@mui/icons-material/LocationOnOutlined';
import RestaurantOutlinedIcon from '@mui/icons-material/RestaurantOutlined';
import StorefrontOutlinedIcon from '@mui/icons-material/StorefrontOutlined';
import {
  Alert,
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  LinearProgress,
  MenuItem,
  Paper,
  Select,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import React, { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { Address } from '../../contexts/UserProfileContext';
import { useUserProfileContext } from '../../contexts/UserProfileContext';
import { useIsStripeRail } from '../../hooks/useIsStripeRail';
import {
  AddBusinessLocationData,
  BusinessLocation,
  UpdateBusinessLocationData,
} from '../../hooks/useBusinessLocations';
import { useMobilePaymentPhones } from '../../hooks/useMobilePaymentPhones';
import { usePublicBusinessPricing } from '../../hooks/usePublicBusinessPricing';
import {
  NEW_LOCATION_COMMISSION_PRICING_MODE,
  type CommissionPricingMode,
  priceBreakdownForMode,
} from '../../utils/buyerPrice';
import { getCountryStateCity } from '../../utils/countryStateCityLoader';
import { formatOperatingHoursSummary } from '../../utils/operatingHours';
import { formatCatalogMoney } from '../../utils/rentalRequestDisplay';
import type { ServiceHoursValue } from '../admin/ServiceHoursEditor';
import AddressDialog, { AddressFormData } from '../dialogs/AddressDialog';
import { MobilePaymentPhoneVerifyModal } from '../dialogs/MobilePaymentPhoneVerifyModal';
import {
  CommissionModelSetupStep,
  createDefaultCustomHoursValue,
  examplePriceForMarket,
  getPrimaryLocationPrefill,
  resolveOperatingHoursFromChoice,
  RestaurantSetupStep,
  validateWorkingHoursSelection,
  type WorkingHoursChoice,
  WorkingHoursSetupStep,
} from './location-setup';

async function profileAddressToFormData(addr: Address): Promise<AddressFormData> {
  const { State } = await getCountryStateCity();
  const state = State.getStateByCodeAndCountry(addr.state, addr.country);
  return {
    address_line_1: addr.address_line_1,
    address_line_2: addr.address_line_2 || '',
    city: addr.city,
    state: state?.name ?? addr.state,
    postal_code: addr.postal_code,
    country: addr.country,
    instructions: addr.instructions || '',
  };
}

type CreateStepId =
  | 'details'
  | 'restaurant'
  | 'commissionModel'
  | 'workingHours'
  | 'review';

const CREATE_STEPS: CreateStepId[] = [
  'details',
  'restaurant',
  'commissionModel',
  'workingHours',
  'review',
];

interface LocationModalProps {
  open: boolean;
  onClose: () => void;
  onSave: (
    data: AddBusinessLocationData | UpdateBusinessLocationData
  ) => Promise<void>;
  location?: BusinessLocation | null;
  /** Already-loaded business locations used for primary-location prefill (zero extra fetches). */
  existingLocations?: BusinessLocation[];
  businessPrimaryCountry?: string | null;
  businessId?: string | null;
  loading?: boolean;
  error?: string | null;
  warning?: string | null;
}

const EMPTY_ADDRESS: AddressFormData = {
  address_line_1: '',
  address_line_2: '',
  city: '',
  state: '',
  postal_code: '',
  country: '',
  instructions: '',
};

/** Create-only location dialog with guided setup steps. Editing happens on the location settings page. */
const LocationModal: React.FC<LocationModalProps> = ({
  open,
  onClose,
  onSave,
  location,
  existingLocations = [],
  businessPrimaryCountry = null,
  businessId = null,
  loading = false,
  error = null,
  warning = null,
}) => {
  const { t, i18n } = useTranslation();
  const { isStripeRail, loading: railLoading } = useIsStripeRail();
  const { phones, fetchPhones } = useMobilePaymentPhones(!isStripeRail && open);
  const { profile } = useUserProfileContext();

  const prefill = useMemo(
    () => getPrimaryLocationPrefill(existingLocations),
    [existingLocations]
  );

  const [step, setStep] = useState<CreateStepId>('details');
  const [locationType, setLocationType] = useState<
    BusinessLocation['location_type']
  >('store');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [paymentPhoneId, setPaymentPhoneId] = useState<string | null>(null);
  const [address, setAddress] = useState<AddressFormData>(EMPTY_ADDRESS);
  const [reuseProfile, setReuseProfile] = useState(false);
  const [addressOpen, setAddressOpen] = useState(false);
  const [phoneModalOpen, setPhoneModalOpen] = useState(false);
  const [nameError, setNameError] = useState<string | null>(null);
  const [addressError, setAddressError] = useState<string | null>(null);

  const [isRestaurant, setIsRestaurant] = useState<boolean | null>(null);
  const [restaurantError, setRestaurantError] = useState<string | null>(null);
  const [commissionPricingMode, setCommissionPricingMode] =
    useState<CommissionPricingMode>(NEW_LOCATION_COMMISSION_PRICING_MODE);
  const [workingHoursChoice, setWorkingHoursChoice] =
    useState<WorkingHoursChoice>('mon_sat');
  const [customHours, setCustomHours] = useState<ServiceHoursValue>(() =>
    createDefaultCustomHoursValue()
  );
  const [hoursError, setHoursError] = useState<string | null>(null);

  const businessProfileAddress = useMemo(() => {
    const list = profile?.addresses;
    if (!list?.length) return null;
    return list.find((item) => item.is_primary) ?? list[0];
  }, [profile?.addresses]);

  const effectiveCountry =
    address.country?.trim() ||
    businessProfileAddress?.country?.trim() ||
    businessPrimaryCountry?.trim() ||
    prefill.primaryLocation?.address?.country?.trim() ||
    null;

  const { pricing } = usePublicBusinessPricing(effectiveCountry, {
    enabled: open,
  });

  useEffect(() => {
    if (!open) return;
    setStep('details');
    setName('');
    setLocationType('store');
    setPhone('');
    setPaymentPhoneId(null);
    setReuseProfile(false);
    setNameError(null);
    setAddressError(null);
    setAddress({ ...EMPTY_ADDRESS, country: businessPrimaryCountry ?? '' });
    setIsRestaurant(null);
    setRestaurantError(null);
    setCommissionPricingMode(prefill.commissionPricingMode);
    setWorkingHoursChoice(
      prefill.confirmedPrimaryHours ? 'same_as_primary' : 'mon_sat'
    );
    setCustomHours(createDefaultCustomHoursValue());
    setHoursError(null);
  }, [
    open,
    businessPrimaryCountry,
    location,
    businessId,
    prefill.commissionPricingMode,
    prefill.confirmedPrimaryHours,
  ]);

  const stepIndex = CREATE_STEPS.indexOf(step);
  const progressPercent = ((stepIndex + 1) / CREATE_STEPS.length) * 100;

  const stepLabels: Record<CreateStepId, string> = {
    details: t('locationSetup.steps.details', 'Details'),
    restaurant: t('locationSetup.steps.restaurant', 'Restaurant'),
    commissionModel: t('locationSetup.steps.commissionModel', 'Commission model'),
    workingHours: t('locationSetup.steps.workingHours', 'Working hours'),
    review: t('locationSetup.steps.review', 'Review'),
  };

  const handleNextFromDetails = () => {
    let ok = true;
    if (!name.trim()) {
      setNameError(t('business.locations.basics.nameRequired', 'Enter a name.'));
      ok = false;
    } else {
      setNameError(null);
    }
    if (!hasLocationAddress(reuseProfile, address)) {
      setAddressError(
        t(
          'business.locations.basics.addressRequired',
          'Add an address for this location.'
        )
      );
      ok = false;
    } else {
      setAddressError(null);
    }
    if (ok) setStep('restaurant');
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

  const handleNextFromCommission = () => {
    setStep('workingHours');
  };

  const handleNextFromHours = () => {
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
    setHoursError(null);
    setStep('review');
  };

  const handleSkipHours = () => {
    setWorkingHoursChoice('skip');
    setHoursError(null);
    setStep('review');
  };

  const handleBack = () => {
    if (stepIndex > 0) {
      setStep(CREATE_STEPS[stepIndex - 1]);
    }
  };

  const save = async () => {
    const operatingHours = resolveOperatingHoursFromChoice(
      workingHoursChoice,
      customHours,
      prefill.confirmedPrimaryHours
    );
    await onSave(
      buildAddLocationPayload({
        name,
        locationType,
        isStripeRail,
        phone,
        paymentPhoneId,
        reuseProfile,
        businessProfileAddress,
        address,
        isRestaurant: isRestaurant === true,
        commissionPricingMode,
        operatingHours,
      })
    );
  };

  const effectivePct =
    isRestaurant === true
      ? pricing?.restaurantCommissionPercent ?? 5
      : pricing?.itemCommissionPercent ??
        (effectiveCountry?.toUpperCase() === 'CA' ? 12 : 7);

  const { currency, samplePrice } = examplePriceForMarket(effectiveCountry);
  const money = (amount: number) =>
    formatCatalogMoney(amount, currency, i18n?.language);
  const reviewBreakdown = priceBreakdownForMode(
    samplePrice,
    effectivePct,
    currency,
    commissionPricingMode
  );

  const resolvedAddressForReview =
    reuseProfile && businessProfileAddress
      ? copiedProfileAddress(businessProfileAddress)
      : address;
  const formattedAddress = [
    resolvedAddressForReview.address_line_1,
    resolvedAddressForReview.city,
    resolvedAddressForReview.state,
    resolvedAddressForReview.country,
  ]
    .filter(Boolean)
    .join(', ');

  const resolvedHoursForReview = resolveOperatingHoursFromChoice(
    workingHoursChoice,
    customHours,
    prefill.confirmedPrimaryHours
  );
  const hoursSummary = resolvedHoursForReview
    ? formatOperatingHoursSummary(resolvedHoursForReview, (key, fallback) =>
        t(key, fallback)
      )
    : t(
        'locationSetup.review.hoursSkipped',
        'Set later (Mon–Fri · 08:00–20:00 until changed)'
      );

  const dialogTitleText = name.trim()
    ? `${t('business.locations.addLocation', 'Add location')} · ${name.trim()}`
    : t('business.locations.addLocation', 'Add location');

  return (
    <Dialog
      open={open}
      onClose={loading ? undefined : onClose}
      fullWidth
      maxWidth="sm"
    >
      <DialogTitle sx={{ pb: 1 }}>
        <Typography variant="h6" component="span" sx={{ fontWeight: 700 }}>
          {dialogTitleText}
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
              total: CREATE_STEPS.length,
            })}
          </Typography>
          <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 600 }}>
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
        <Stack spacing={2} sx={{ pt: 1 }}>
          {error ? <Alert severity="error">{error}</Alert> : null}
          {warning ? <Alert severity="warning">{warning}</Alert> : null}

          {step === 'details' ? (
            <>
              <Select
                value={locationType}
                onChange={(event) =>
                  setLocationType(
                    event.target.value as BusinessLocation['location_type']
                  )
                }
                inputProps={{
                  'aria-label': t('business.locations.more.kind', 'Kind of place'),
                }}
              >
                {(['store', 'warehouse', 'office', 'pickup_point'] as const).map(
                  (type) => (
                    <MenuItem key={type} value={type}>
                      {t(
                        `business.locations.${type}`,
                        type === 'pickup_point' ? 'Pickup point' : type
                      )}
                    </MenuItem>
                  )
                )}
              </Select>
              <TextField
                label={t('business.locations.locationName', 'Location name')}
                value={name}
                onChange={(event) => {
                  setName(event.target.value);
                  if (nameError) setNameError(null);
                }}
                error={!!nameError}
                helperText={
                  nameError ||
                  t(
                    'business.locations.locationNameHintWithoutLogo',
                    'Enter your shop name and the city, e.g. Rendasua – Akwa'
                  )
                }
                required
                fullWidth
              />
              <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1}>
                {businessProfileAddress ? (
                  <Button
                    variant="outlined"
                    onClick={() => {
                      setAddressError(null);
                      void reuseAddress(
                        businessProfileAddress,
                        setReuseProfile,
                        setAddress
                      );
                    }}
                  >
                    {t(
                      'business.locations.useBusinessProfileAddress',
                      'Use my business address'
                    )}
                  </Button>
                ) : null}
                <Button variant="text" onClick={() => setAddressOpen(true)}>
                  {t(
                    'business.locations.addLocationAddress',
                    'Add a different address'
                  )}
                </Button>
              </Stack>
              {addressError ? (
                <Typography variant="body2" color="error">
                  {addressError}
                </Typography>
              ) : null}
              {reuseProfile ? (
                <Typography variant="body2" color="text.secondary">
                  {t(
                    'business.locations.usingBusinessProfileAddress',
                    'Using your business profile address'
                  )}
                </Typography>
              ) : null}
              {railLoading ? null : isStripeRail ? (
                <TextField
                  label={t('business.locations.phone', 'Phone')}
                  value={phone}
                  onChange={(event) => setPhone(event.target.value)}
                  fullWidth
                />
              ) : (
                <MomoPicker
                  phones={phones}
                  value={paymentPhoneId}
                  onChange={setPaymentPhoneId}
                  onAdd={() => setPhoneModalOpen(true)}
                />
              )}
            </>
          ) : null}

          {step === 'restaurant' ? (
            <RestaurantSetupStep
              value={isRestaurant}
              onChange={(val) => {
                setIsRestaurant(val);
                setRestaurantError(null);
              }}
              countryCode={effectiveCountry}
              error={restaurantError}
            />
          ) : null}

          {step === 'commissionModel' ? (
            <CommissionModelSetupStep
              value={commissionPricingMode}
              onChange={setCommissionPricingMode}
              isRestaurant={isRestaurant === true}
              countryCode={effectiveCountry}
              onChangeRestaurant={() => setStep('restaurant')}
              prefilledFromName={
                prefill.hasPrimaryMode ? prefill.primaryLocation?.name ?? null : null
              }
            />
          ) : null}

          {step === 'workingHours' ? (
            <WorkingHoursSetupStep
              choice={workingHoursChoice === 'skip' ? 'mon_sat' : workingHoursChoice}
              onChoiceChange={(next) => {
                setWorkingHoursChoice(next);
                setHoursError(null);
              }}
              customValue={customHours}
              onCustomChange={(next) => {
                setCustomHours(next);
                setHoursError(null);
              }}
              isRestaurant={isRestaurant === true}
              primaryLocationName={prefill.primaryLocation?.name ?? null}
              primaryConfirmedHours={prefill.confirmedPrimaryHours}
              error={hoursError}
            />
          ) : null}

          {step === 'review' ? (
            <Stack spacing={1.5} data-testid="location-review-step">
              <Typography variant="h6" sx={{ fontWeight: 700 }}>
                {t('locationSetup.review.title', 'Review your new location')}
              </Typography>

              {prefill.hasPrimaryMode && prefill.primaryLocation ? (
                <Paper
                  variant="outlined"
                  sx={{
                    px: 1.5,
                    py: 1,
                    borderRadius: 1.5,
                    bgcolor: 'rgba(25, 118, 210, 0.06)',
                    borderColor: 'rgba(25, 118, 210, 0.25)',
                  }}
                >
                  <Stack direction="row" spacing={1} alignItems="flex-start">
                    <ContentCopyOutlinedIcon
                      fontSize="small"
                      color="primary"
                      sx={{ mt: 0.2, flexShrink: 0 }}
                    />
                    <Box>
                      <Typography
                        variant="body2"
                        sx={{ fontWeight: 600, color: 'primary.dark' }}
                      >
                        {t(
                          'locationSetup.prefillBanner',
                          'Prefilled from your primary location — change if needed'
                        )}
                      </Typography>
                      <Typography variant="caption" color="text.secondary">
                        {prefill.primaryLocation.name}
                      </Typography>
                    </Box>
                  </Stack>
                </Paper>
              ) : null}

              <ReviewRow
                icon={<LocationOnOutlinedIcon fontSize="small" />}
                label={t('locationSetup.review.locationLabel', 'Location')}
                title={name.trim()}
                subtitle={formattedAddress}
                onEdit={() => setStep('details')}
                editTestId="review-edit-details"
              />

              <ReviewRow
                icon={
                  isRestaurant ? (
                    <RestaurantOutlinedIcon fontSize="small" />
                  ) : (
                    <StorefrontOutlinedIcon fontSize="small" />
                  )
                }
                label={t('locationSetup.steps.restaurant', 'Restaurant')}
                title={
                  isRestaurant
                    ? t(
                        'locationSetup.restaurant.yesTitle',
                        'Yes, we serve prepared meals / food'
                      )
                    : t(
                        'locationSetup.restaurant.noTitle',
                        'No, retail / products / other'
                      )
                }
                subtitle={t(
                  'locationSetup.review.commissionRate',
                  '{{pct}}% commission',
                  { pct: effectivePct }
                )}
                onEdit={() => setStep('restaurant')}
                editTestId="review-edit-restaurant"
              />

              <ReviewRow
                icon={<LocalOfferOutlinedIcon fontSize="small" />}
                label={t(
                  'locationSetup.steps.commissionModel',
                  'Commission model'
                )}
                title={
                  commissionPricingMode === 'included_in_price'
                    ? t(
                        'business.locations.commissionMode.includedTitle',
                        'Included in your price'
                      )
                    : t(
                        'business.locations.commissionMode.addedTitle',
                        'Added to buyer price'
                      )
                }
                subtitle={
                  reviewBreakdown
                    ? t(
                        'locationSetup.review.commissionExample',
                        'You enter {{entered}} → buyers see {{buyer}} → you receive {{net}}',
                        {
                          entered: money(reviewBreakdown.listedPrice),
                          buyer: money(reviewBreakdown.buyerPrice),
                          net: money(reviewBreakdown.merchantNet),
                        }
                      )
                    : ''
                }
                onEdit={() => setStep('commissionModel')}
                editTestId="review-edit-commission"
              />

              <ReviewRow
                icon={<AccessTimeOutlinedIcon fontSize="small" />}
                label={t('locationSetup.steps.workingHours', 'Working hours')}
                title={hoursSummary}
                onEdit={() => setStep('workingHours')}
                editTestId="review-edit-hours"
              />
            </Stack>
          ) : null}
        </Stack>
      </DialogContent>

      <DialogActions sx={{ px: 3, pb: 2, flexWrap: 'wrap', gap: 1 }}>
        {step === 'details' ? (
          <>
            <Button onClick={onClose} disabled={loading}>
              {t('common.cancel', 'Cancel')}
            </Button>
            <Button
              variant="contained"
              onClick={handleNextFromDetails}
              disabled={loading}
              data-testid="location-modal-next"
            >
              {t('signupPage.next', 'Next')}
            </Button>
          </>
        ) : null}

        {step === 'restaurant' ? (
          <>
            <Button onClick={handleBack} disabled={loading}>
              {t('signupPage.back', 'Back')}
            </Button>
            <Button
              variant="contained"
              onClick={handleNextFromRestaurant}
              disabled={loading}
              data-testid="location-modal-next"
            >
              {t('signupPage.next', 'Next')}
            </Button>
          </>
        ) : null}

        {step === 'commissionModel' ? (
          <>
            <Button onClick={handleBack} disabled={loading}>
              {t('signupPage.back', 'Back')}
            </Button>
            <Button
              variant="contained"
              onClick={handleNextFromCommission}
              disabled={loading}
              data-testid="location-modal-next"
            >
              {t('signupPage.next', 'Next')}
            </Button>
          </>
        ) : null}

        {step === 'workingHours' ? (
          <>
            <Button onClick={handleBack} disabled={loading}>
              {t('signupPage.back', 'Back')}
            </Button>
            <Button
              variant="outlined"
              onClick={handleSkipHours}
              disabled={loading}
              data-testid="location-modal-skip-hours"
            >
              {t('locationSetup.workingHours.setLater', 'Set later')}
            </Button>
            <Button
              variant="contained"
              onClick={handleNextFromHours}
              disabled={loading}
              data-testid="location-modal-review-btn"
            >
              {t('locationSetup.steps.review', 'Review')}
            </Button>
          </>
        ) : null}

        {step === 'review' ? (
          <>
            <Button onClick={handleBack} disabled={loading}>
              {t('signupPage.back', 'Back')}
            </Button>
            <Button
              variant="contained"
              onClick={() => void save()}
              disabled={loading}
              data-testid="location-modal-create-btn"
            >
              {t('locationSetup.review.createLocation', 'Create location')}
            </Button>
          </>
        ) : null}
      </DialogActions>

      <AddressDialog
        open={addressOpen}
        onClose={() => setAddressOpen(false)}
        addressData={address}
        onAddressChange={setAddress}
        onSave={() => {
          setReuseProfile(false);
          setAddressOpen(false);
          setAddressError(null);
        }}
        title={t(
          'business.locations.addLocationAddress',
          'Add location address'
        )}
      />
      <MobilePaymentPhoneVerifyModal
        open={phoneModalOpen}
        mode="add"
        onClose={() => setPhoneModalOpen(false)}
        onCompleted={(saved) => {
          setPaymentPhoneId(saved.id);
          void fetchPhones();
          setPhoneModalOpen(false);
        }}
      />
    </Dialog>
  );
};

function ReviewRow({
  icon,
  label,
  title,
  subtitle,
  onEdit,
  editTestId,
}: {
  icon: React.ReactNode;
  label: string;
  title: string;
  subtitle?: string;
  onEdit: () => void;
  editTestId: string;
}) {
  const { t } = useTranslation();
  return (
    <Paper variant="outlined" sx={{ p: 1.5, borderRadius: 2 }}>
      <Stack direction="row" spacing={1.5} alignItems="flex-start">
        <Box
          sx={{
            width: 34,
            height: 34,
            borderRadius: 1.5,
            bgcolor: 'action.hover',
            color: 'text.secondary',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            flexShrink: 0,
            mt: 0.25,
          }}
        >
          {icon}
        </Box>
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <Typography variant="caption" color="text.secondary">
            {label}
          </Typography>
          <Typography variant="subtitle2" sx={{ fontWeight: 700 }}>
            {title}
          </Typography>
          {subtitle ? (
            <Typography variant="body2" color="text.secondary">
              {subtitle}
            </Typography>
          ) : null}
        </Box>
        <Button
          size="small"
          variant="text"
          onClick={onEdit}
          data-testid={editTestId}
          sx={{ flexShrink: 0 }}
        >
          {t('common.edit', 'Edit')}
        </Button>
      </Stack>
    </Paper>
  );
}

function hasLocationAddress(
  reuseProfile: boolean,
  address: AddressFormData
): boolean {
  return (
    reuseProfile ||
    (!!address.address_line_1.trim() &&
      !!address.city.trim() &&
      !!address.state.trim() &&
      !!address.country.trim())
  );
}

function buildAddLocationPayload(input: {
  name: string;
  locationType: BusinessLocation['location_type'];
  isStripeRail: boolean;
  phone: string;
  paymentPhoneId: string | null;
  reuseProfile: boolean;
  businessProfileAddress: Address | null;
  address: AddressFormData;
  isRestaurant: boolean;
  commissionPricingMode: CommissionPricingMode;
  operatingHours?: AddBusinessLocationData['operating_hours'];
}): AddBusinessLocationData {
  const payload: AddBusinessLocationData = {
    name: input.name.trim(),
    location_type: input.locationType,
    is_primary: false,
    auto_withdraw_commissions: input.isStripeRail ? false : true,
    phone: input.isStripeRail ? input.phone.trim() : undefined,
    mobile_payment_phone_id: input.isStripeRail ? null : input.paymentPhoneId,
    is_restaurant: input.isRestaurant,
    commission_pricing_mode: input.commissionPricingMode,
    ...(input.operatingHours ? { operating_hours: input.operatingHours } : {}),
  };
  if (input.reuseProfile && input.businessProfileAddress) {
    return {
      ...payload,
      address: copiedProfileAddress(input.businessProfileAddress),
    };
  }
  return {
    ...payload,
    address: {
      ...input.address,
      postal_code: input.address.postal_code?.trim() || '',
    },
  };
}

function copiedProfileAddress(
  addr: Address
): NonNullable<AddBusinessLocationData['address']> {
  return {
    address_line_1: addr.address_line_1,
    address_line_2: addr.address_line_2 || '',
    city: addr.city,
    state: addr.state,
    postal_code: addr.postal_code || '',
    country: addr.country,
    instructions: addr.instructions || '',
  };
}

function reuseAddress(
  addr: Address,
  setReuse: (value: boolean) => void,
  setAddress: (value: AddressFormData) => void
) {
  setReuse(true);
  void profileAddressToFormData(addr).then(setAddress);
}

function MomoPicker({
  phones,
  value,
  onChange,
  onAdd,
}: {
  phones: Array<{ id: string; phone_e164: string; is_verified: boolean }>;
  value: string | null;
  onChange: (id: string | null) => void;
  onAdd: () => void;
}) {
  const { t } = useTranslation();
  return (
    <Stack spacing={1}>
      <Typography variant="body2">
        {t('business.locations.gettingPaid.momoLabel', 'Mobile Money number')}
      </Typography>
      <Select
        value={value ?? ''}
        displayEmpty
        onChange={(event) => onChange(event.target.value || null)}
      >
        <MenuItem value="">
          {t('business.locations.gettingPaid.noNumber', 'No number yet')}
        </MenuItem>
        {phones.map((phone) => (
          <MenuItem key={phone.id} value={phone.id}>
            {phone.phone_e164}
          </MenuItem>
        ))}
      </Select>
      <Button variant="text" onClick={onAdd}>
        {t('business.locations.gettingPaid.addNumber', 'Add a number')}
      </Button>
    </Stack>
  );
}

export default LocationModal;
