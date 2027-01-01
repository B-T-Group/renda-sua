import { useCallback, useEffect, useMemo, useState } from 'react';
import * as ImagePicker from 'expo-image-picker';
import { useTranslation } from 'react-i18next';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { BusinessRootStackParamList } from '../../navigation/types';
import { businessApi } from '../../services/businessApi';
import { uploadBusinessLocationLogo } from '../../services/businessLocationLogoUpload';
import type {
  BusinessLocation,
  UpdateBusinessLocationPayload,
} from '../../types/business/locations';
import type { MobilePaymentPhone } from '../../types/mobilePaymentPhone';
import type { DeliveryAddressFormValue } from '../../components/forms/DeliveryAddressForm';
import {
  basicsLocationPatch,
  createLocationPayload,
} from '../../utils/locationWritePayload';
import {
  IMAGE_LIBRARY_PICKER_OPTIONS,
  isSupportedImageAsset,
} from '../../utils/supportedImageFormats';
import { useProfileMe } from '../useProfileMe';
import { useIsStripeRail } from '../useIsStripeRail';
import { useBusinessVerificationStatus } from '../useBusinessVerificationStatus';
import { useMobilePaymentPhones } from '../useMobilePaymentPhones';
import {
  NEW_LOCATION_COMMISSION_PRICING_MODE,
  normalizeCommissionPricingMode,
  type CommissionPricingMode,
} from '../../utils/buyerPrice';
import {
  cachedLocationsSnapshot,
  invalidateLocationsCache,
  isLocationsCacheFresh,
  publishLocationPricingChange,
} from '../../utils/locationsListCache';
import { getDashboardCacheGeneration } from '../../utils/dashboardDataCache';
import type { OperatingHours } from '../../utils/operatingHours';
import {
  getPrimaryLocationSetupPrefill,
  PRESET_MON_SAT_HOURS,
  resolveWorkingHoursPayload,
  type WorkingHoursSelectionMode,
} from '../../utils/locationSetupHelpers';

const LOCATION_TYPES: BusinessLocation['location_type'][] = [
  'store',
  'warehouse',
  'office',
  'pickup_point',
];

function normalizeOrderAlertPhone(value: string): string | null {
  const raw = value.trim();
  if (!raw) return null;
  const digits = raw.replace(/^\+/, '').replace(/\D/g, '');
  return digits ? `+${digits}` : null;
}

/** Prefer primary location’s verified phone, else any verified location, else registry. */
function resolveDefaultMobilePaymentPhoneId(
  locations: BusinessLocation[],
  phones: MobilePaymentPhone[]
): string | null {
  const primary = locations.find((l) => l.is_primary) ?? locations[0];
  if (primary?.mobile_payment_phone?.is_verified) {
    return (
      primary.mobile_payment_phone_id ??
      primary.mobile_payment_phone.id ??
      null
    );
  }
  const verifiedLoc = locations.find((l) => l.mobile_payment_phone?.is_verified);
  if (verifiedLoc) {
    return (
      verifiedLoc.mobile_payment_phone_id ??
      verifiedLoc.mobile_payment_phone?.id ??
      null
    );
  }
  return phones.find((p) => p.is_verified)?.id ?? null;
}

function ownerErrorMessage(
  err: unknown,
  t: (key: string, fallback: string) => string
): string {
  const status = (err as { response?: { status?: number } })?.response?.status;
  if (status === 403) {
    return t(
      'business.locations.payAfter.ownerOnly',
      'Only the business owner can change this.'
    );
  }
  return err instanceof Error
    ? err.message
    : t('business.locations.saveError', 'Failed to save location');
}

type Nav = NativeStackNavigationProp<BusinessRootStackParamList>;

export function useBusinessLocationForm(
  locationId: string | undefined,
  navigation: Nav
) {
  const { t } = useTranslation();
  const { me } = useProfileMe();
  const { isStripeRail, loading: railLoading } = useIsStripeRail();
  const { status: verificationStatus } = useBusinessVerificationStatus(true);
  const isCashOnlyMarket =
    verificationStatus?.cashOnlyMarket === true ||
    verificationStatus?.paymentRail === 'cash_only';
  const { phones, fetchPhones, verificationMethod } = useMobilePaymentPhones(!isStripeRail);
  const businessId = me?.business?.id ?? '';
  const isEditing = !!locationId;

  const [loading, setLoading] = useState(!!locationId);
  const [saving, setSaving] = useState(false);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [primaryCountry, setPrimaryCountry] = useState<string | null>(null);
  const [existingLocations, setExistingLocations] = useState<BusinessLocation[]>(
    []
  );
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [orderAlertPhone, setOrderAlertPhone] = useState('');
  const [mobilePaymentPhoneId, setMobilePaymentPhoneId] = useState<string | null>(null);
  const [email, setEmail] = useState('');
  const [logoUrl, setLogoUrl] = useState('');
  const [autoWithdraw, setAutoWithdraw] = useState(!isStripeRail);
  const [payAtConfirm, setPayAtConfirm] = useState(false);
  const [allowCashAtPickup, setAllowCashAtPickup] = useState(true);
  const [commissionPricingMode, setCommissionPricingMode] = useState<CommissionPricingMode>(
    NEW_LOCATION_COMMISSION_PRICING_MODE
  );
  const [isRestaurant, setIsRestaurant] = useState<boolean | null>(null);
  const [workingHoursMode, setWorkingHoursMode] = useState<WorkingHoursSelectionMode>('mon_sat');
  const [customOperatingHours, setCustomOperatingHours] = useState<OperatingHours>(PRESET_MON_SAT_HOURS);
  const canEditCommissionPricingMode =
    me?.is_superuser === true || me?.active_context?.kind !== 'delegation';
  const currency = me?.currency ?? null;
  const [maxCashOrderAmount, setMaxCashOrderAmount] = useState('');
  const [locationType, setLocationType] = useState<BusinessLocation['location_type']>('store');
  const [isPrimary, setIsPrimary] = useState(false);
  const [addressForm, setAddressForm] = useState<DeliveryAddressFormValue>({
    address_line_1: '',
    address_line_2: '',
    city: '',
    state: '',
    postal_code: '',
    country: '',
  });
  const [addressModalOpen, setAddressModalOpen] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [location, setLocation] = useState<BusinessLocation | null>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const cached =
          locationId && isLocationsCacheFresh()
            ? cachedLocationsSnapshot()
            : null;
        const res = cached
          ? {
              success: true,
              data: {
                business_locations: cached.value,
                primary_address_country: cached.primaryAddressCountry,
              },
            }
          : await businessApi.locations.list();
        if (cancelled) return;
        if (!res.success) return;
        setPrimaryCountry(res.data.primary_address_country ?? null);
        setExistingLocations(res.data.business_locations ?? []);
        if (!locationId) {
          const locations = res.data.business_locations ?? [];
          const prefill = getPrimaryLocationSetupPrefill(locations);
          setCommissionPricingMode(prefill.commissionPricingMode);
          if (prefill.primaryConfirmedHours) {
            setWorkingHoursMode('primary');
            setCustomOperatingHours(prefill.primaryConfirmedHours);
          } else {
            setWorkingHoursMode('mon_sat');
            setCustomOperatingHours(PRESET_MON_SAT_HOURS);
          }
          setAddressForm((prev) => ({
            ...prev,
            country: res.data.primary_address_country ?? prev.country,
          }));
          return;
        }
        const loc = res.data.business_locations.find((l) => l.id === locationId);
        if (!loc) return;
        setLocation(loc);
        setName(loc.name);
        setPhone(loc.phone ?? '');
        setOrderAlertPhone(loc.order_alert_phone ?? '');
        setMobilePaymentPhoneId(
          loc.mobile_payment_phone_id ?? loc.mobile_payment_phone?.id ?? null
        );
        setEmail(loc.email ?? '');
        setLogoUrl(loc.logo_url ?? '');
        setAutoWithdraw(loc.auto_withdraw_commissions !== false);
        setPayAtConfirm(loc.pay_at_confirm === true);
        setAllowCashAtPickup(loc.allow_cash_at_pickup !== false);
        setCommissionPricingMode(normalizeCommissionPricingMode(loc.commission_pricing_mode));
        setMaxCashOrderAmount(
          loc.max_cash_order_amount != null ? String(loc.max_cash_order_amount) : ''
        );
        setLocationType(loc.location_type);
        setIsPrimary(loc.is_primary);
        setAddressForm({
          address_line_1: loc.address.address_line_1,
          address_line_2: loc.address.address_line_2 ?? '',
          city: loc.address.city,
          state: loc.address.state,
          postal_code: loc.address.postal_code ?? '',
          country: loc.address.country,
          latitude: loc.address.latitude ? Number(loc.address.latitude) : undefined,
          longitude: loc.address.longitude ? Number(loc.address.longitude) : undefined,
        });
      } catch {
        if (!cancelled)
          setSaveError(
            t('locationPicker.loadError', 'Could not load locations.')
          );
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [locationId]);

  useEffect(() => {
    if (isEditing || isStripeRail || mobilePaymentPhoneId) return;
    const defaultPhoneId = resolveDefaultMobilePaymentPhoneId(
      existingLocations,
      phones
    );
    if (defaultPhoneId) setMobilePaymentPhoneId(defaultPhoneId);
  }, [
    isEditing,
    isStripeRail,
    mobilePaymentPhoneId,
    existingLocations,
    phones,
  ]);

  const hasLogo = !!logoUrl.trim();
  const nameHint = hasLogo
    ? t(
        'business.locations.locationNameHintWithLogo',
        'If a logo is set, enter only the city where this shop is located (the logo already identifies your business).'
      )
    : t(
        'business.locations.locationNameHintWithoutLogo',
        'Without a logo, enter your shop name and the city, e.g. Rendasua - Akwa.'
      );

  const pickLogo = useCallback(async () => {
    if (!businessId) return;
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) return;
    const result = await ImagePicker.launchImageLibraryAsync({
      ...IMAGE_LIBRARY_PICKER_OPTIONS,
    });
    if (result.canceled || !result.assets[0]) return;
    if (!isSupportedImageAsset(result.assets[0])) {
      setSaveError(
        t(
          'business.images.upload.unsupportedFormat',
          'Unsupported image format. Please use JPEG, PNG, or WebP.'
        )
      );
      return;
    }
    setUploadingLogo(true);
    setSaveError(null);
    try {
      const url = await uploadBusinessLocationLogo(result.assets[0], businessId);
      setLogoUrl(url);
    } catch (err: unknown) {
      setSaveError(
        err instanceof Error
          ? err.message
          : t('business.locations.logoUploadError', 'Failed to upload logo')
      );
    } finally {
      setUploadingLogo(false);
    }
  }, [businessId, t]);

  const save = useCallback(async () => {
    if (!name.trim()) {
      setSaveError(t('business.locations.basics.nameRequired', 'Enter a name.'));
      return;
    }
    if (!addressForm.address_line_1.trim() || !addressForm.city.trim()) {
      setSaveError(t('business.locations.basics.addressRequired', 'Add an address for this location.'));
      return;
    }
    setSaving(true);
    setSaveError(null);
    const logo = logoUrl.trim() ? logoUrl.trim() : null;

    try {
      if (locationId) {
        const updatePayload: UpdateBusinessLocationPayload = {
          name: name.trim(),
          ...(isStripeRail
            ? { phone: phone.trim() || undefined }
            : { mobile_payment_phone_id: mobilePaymentPhoneId }),
          order_alert_phone: normalizeOrderAlertPhone(orderAlertPhone),
          email: email.trim() || undefined,
          location_type: locationType,
          is_primary: isPrimary,
          logo_url: logo,
        };
        if (!isStripeRail) {
          updatePayload.auto_withdraw_commissions = autoWithdraw;
          updatePayload.pay_at_confirm = payAtConfirm;
        }
        await businessApi.locations.update(locationId, updatePayload);
        await businessApi.locations.patchAddress(locationId, {
          address_line_1: addressForm.address_line_1.trim(),
          address_line_2: addressForm.address_line_2?.trim() || undefined,
          city: addressForm.city.trim(),
          state: addressForm.state,
          postal_code: addressForm.postal_code?.trim() || undefined,
          country: addressForm.country || undefined,
          latitude: addressForm.latitude,
          longitude: addressForm.longitude,
        });
      } else {
        const prefill = getPrimaryLocationSetupPrefill(existingLocations);
        const operatingHours = resolveWorkingHoursPayload(
          workingHoursMode,
          customOperatingHours,
          prefill.primaryConfirmedHours
        );
        await businessApi.locations.create(createLocationPayload({
          name,
          isStripeRail,
          phone,
          mobilePaymentPhoneId,
          addressForm,
          isRestaurant: isRestaurant === true,
          commissionPricingMode,
          operatingHours,
        }));
        invalidateLocationsCache();
      }
      navigation.goBack();
    } catch (err: unknown) {
      setSaveError(
        err instanceof Error ? err.message : t('business.locations.saveError', 'Failed to save location')
      );
    } finally {
      setSaving(false);
    }
  }, [
    name,
    phone,
    orderAlertPhone,
    email,
    locationType,
    isPrimary,
    autoWithdraw,
    payAtConfirm,
    logoUrl,
    addressForm,
    locationId,
    navigation,
    t,
    mobilePaymentPhoneId,
    isStripeRail,
    existingLocations,
    workingHoursMode,
    customOperatingHours,
    isRestaurant,
    commissionPricingMode,
  ]);

  const patchFields = useCallback(
    async (payload: UpdateBusinessLocationPayload) => {
      if (!locationId) return;
      setSaving(true);
      setSaveError(null);
      try {
        await businessApi.locations.update(locationId, payload);
        invalidateLocationsCache();
        const res = await businessApi.locations.list();
        const next = res.data?.business_locations?.find((item) => item.id === locationId);
        if (next) setLocation(next);
      } catch (err: unknown) {
        setSaveError(ownerErrorMessage(err, t));
        throw err;
      } finally {
        setSaving(false);
      }
    },
    [locationId, t]
  );

  const saveBasics = useCallback(async () => {
    if (!name.trim()) {
      setSaveError(t('business.locations.basics.nameRequired', 'Enter a name.'));
      return;
    }
    await patchFields(basicsLocationPatch({
      name,
      email,
      logoUrl,
      isStripeRail,
      phone,
    }));
  }, [email, isStripeRail, logoUrl, name, patchFields, phone, t]);

  const savePayments = useCallback(async (nextAuto?: boolean, phoneId?: string | null) => {
    if (isStripeRail) {
      await patchFields({ phone: phone.trim() || undefined });
      return;
    }
    await patchFields({
      mobile_payment_phone_id: phoneId !== undefined ? phoneId : mobilePaymentPhoneId,
      auto_withdraw_commissions: nextAuto ?? autoWithdraw,
    });
  }, [autoWithdraw, isStripeRail, mobilePaymentPhoneId, patchFields, phone]);

  const saveCommissionPricingMode = useCallback(
    async (next: CommissionPricingMode) => {
      if (!locationId) return;
      if (!canEditCommissionPricingMode) {
        const message = t(
          'business.locations.payAfter.ownerOnly',
          'Only the business owner can change this.'
        );
        setSaveError(message);
        throw new Error(message);
      }
      setSaving(true);
      setSaveError(null);
      const generation = getDashboardCacheGeneration();
      try {
        const res = await businessApi.locations.update(locationId, {
          commission_pricing_mode: next,
        });
        if (res && res.success === false) {
          throw new Error(t('business.locations.saveError', 'Failed to save location'));
        }
        setCommissionPricingMode(next);
        setLocation((prev) => (prev ? { ...prev, commission_pricing_mode: next } : prev));
        setExistingLocations((prev) =>
          prev.map((item) =>
            item.id === locationId ? { ...item, commission_pricing_mode: next } : item
          )
        );
        if (generation === getDashboardCacheGeneration()) {
          publishLocationPricingChange(
            { locationId, mode: next },
            existingLocations.length > 0 ? existingLocations : location ? [location] : [],
            primaryCountry
          );
          try {
            const { clearRestaurantCaches } = await import('../../services/restaurantsApi');
            clearRestaurantCaches();
          } catch {
            // The pricing model is saved; restaurant cache entries expire within a minute.
          }
        }
      } catch (err: unknown) {
        setSaveError(ownerErrorMessage(err, t));
        throw err;
      } finally {
        setSaving(false);
      }
    },
    [locationId, canEditCommissionPricingMode, existingLocations, location, primaryCountry, t]
  );

  const savePayAtConfirm = useCallback(
    async (next: boolean) => {
      await patchFields({ pay_at_confirm: next });
      setPayAtConfirm(next);
    },
    [patchFields]
  );

  const saveCashAtPickup = useCallback(
    async (nextAllow?: boolean, nextMaxRaw?: string) => {
      const allow = isCashOnlyMarket ? true : (nextAllow ?? allowCashAtPickup);
      const raw = (nextMaxRaw ?? maxCashOrderAmount).trim();
      let maxAmount: number | null = null;
      if (raw !== '') {
        const parsed = Number(raw);
        if (!Number.isFinite(parsed) || parsed <= 0) {
          setSaveError(
            t(
              'cashAtPickup.locationSettings.invalidMaxAmount',
              'Enter a valid positive amount or leave blank for no limit.'
            )
          );
          return;
        }
        maxAmount = parsed;
      }
      await patchFields({
        allow_cash_at_pickup: allow,
        max_cash_order_amount: maxAmount,
      });
      setAllowCashAtPickup(allow);
      setMaxCashOrderAmount(maxAmount != null ? String(maxAmount) : '');
    },
    [allowCashAtPickup, isCashOnlyMarket, maxCashOrderAmount, patchFields, t]
  );

  const saveAlerts = useCallback(async () => {
    const trimmed = orderAlertPhone.trim();
    if (trimmed && !trimmed.startsWith('+')) {
      setSaveError(t('business.locations.alerts.countryCode', 'Enter the number with its country code.'));
      return;
    }
    await patchFields({ order_alert_phone: normalizeOrderAlertPhone(orderAlertPhone) });
  }, [orderAlertPhone, patchFields, t]);

  const saveAddress = useCallback(async () => {
    if (!locationId) return;
    setSaving(true);
    setSaveError(null);
    try {
      await businessApi.locations.patchAddress(locationId, {
        address_line_1: addressForm.address_line_1.trim(),
        address_line_2: addressForm.address_line_2?.trim() || undefined,
        city: addressForm.city.trim(),
        state: addressForm.state,
        postal_code: addressForm.postal_code?.trim() || undefined,
        country: addressForm.country || undefined,
        latitude: addressForm.latitude,
        longitude: addressForm.longitude,
      });
    } catch (err: unknown) {
      setSaveError(ownerErrorMessage(err, t));
      throw err;
    } finally {
      setSaving(false);
    }
  }, [addressForm, locationId, t]);

  const makeMain = useCallback(async () => {
    if (!locationId) return;
    const previous = existingLocations.find(
      (item) => item.is_primary && item.id !== locationId
    );
    await patchFields({ is_primary: true });
    if (!previous) return;
    try {
      await businessApi.locations.update(previous.id, { is_primary: false });
    } catch {
      setSaveError(
        t(
          'business.locations.more.mainPartial',
          'This location is main, but the previous one could not be updated. You may have two main locations until you try again.'
        )
      );
    }
  }, [existingLocations, locationId, patchFields, t]);

  const saveActive = useCallback(
    async (next: boolean) => {
      await patchFields({ is_active: next });
    },
    [patchFields]
  );

  const primaryPrefill = useMemo(
    () => getPrimaryLocationSetupPrefill(existingLocations),
    [existingLocations]
  );

  const locationTypeOptions = useMemo(
    () =>
      LOCATION_TYPES.map((value) => ({
        value,
        label: t(`business.locations.${value}`, value),
      })),
    [t]
  );

  return {
    existingLocations,
    loading,
    saving,
    uploadingLogo,
    isEditing,
    primaryCountry,
    name,
    setName,
    nameHint,
    phone,
    setPhone,
    orderAlertPhone,
    setOrderAlertPhone,
    mobilePaymentPhoneId,
    setMobilePaymentPhoneId,
    phones,
    verificationMethod,
    fetchPhones,
    isStripeRail,
    email,
    setEmail,
    logoUrl,
    setLogoUrl,
    pickLogo,
    autoWithdraw,
    setAutoWithdraw,
    payAtConfirm,
    setPayAtConfirm,
    isCashOnlyMarket,
    allowCashAtPickup,
    setAllowCashAtPickup,
    maxCashOrderAmount,
    setMaxCashOrderAmount,
    saveCashAtPickup,
    locationType,
    setLocationType,
    locationTypeOptions,
    isPrimary,
    setIsPrimary,
    addressForm,
    setAddressForm,
    addressModalOpen,
    setAddressModalOpen,
    saveError,
    setSaveError,
    save,
    isRestaurant,
    setIsRestaurant,
    setCommissionPricingMode,
    workingHoursMode,
    setWorkingHoursMode,
    customOperatingHours,
    setCustomOperatingHours,
    primaryPrefill,
    location,
    railLoading,
    saveBasics,
    savePayments,
    commissionPricingMode,
    canEditCommissionPricingMode,
    currency,
    saveCommissionPricingMode,
    savePayAtConfirm,
    saveAlerts,
    saveAddress,
    saveActive,
    makeMain,
    patchFields,
  };
}
