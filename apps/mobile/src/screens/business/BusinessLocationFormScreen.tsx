import React, { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { KeyboardAwareScrollView } from '../../components/layout/KeyboardAwareScrollView';
import { useTranslation } from 'react-i18next';
import {
  ActivityIndicator,
  Button,
  HelperText,
  Text,
  TextInput,
} from 'react-native-paper';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useTheme } from '../../contexts/ThemeContext';
import type { BusinessRootStackParamList } from '../../navigation/types';
import { SignupAddressModal } from '../../components/signup/SignupAddressModal';
import { MobilePaymentPhoneChooserSheet } from '../../components/dialogs/MobilePaymentPhoneChooserSheet';
import { MobilePaymentPhoneVerifyModal } from '../../components/dialogs/MobilePaymentPhoneVerifyModal';
import { BusinessLocationEditView } from '../../components/business/BusinessLocationEditView';
import { useBusinessLocationForm } from '../../hooks/business/useBusinessLocationForm';
import type {
  MobilePaymentPhone,
  MobilePaymentPhoneModalMode,
} from '../../types/mobilePaymentPhone';
import { spacing } from '../../theme/spacing';
import { LocationEditorBack } from '../../components/business/locations/LocationEditorBack';
import { ProgressTrail } from '../../components/common/ProgressTrail';
import { RestaurantSetupStep } from '../../components/business/location-setup/RestaurantSetupStep';
import { CommissionModelSetupStep } from '../../components/business/location-setup/CommissionModelSetupStep';
import { WorkingHoursSetupStep } from '../../components/business/location-setup/WorkingHoursSetupStep';
import {
  NewLocationReviewStep,
  type NewLocationReviewEditTarget,
} from '../../components/business/location-setup/NewLocationReviewStep';
import { useMarketBusinessPricing } from '../../hooks/useMarketBusinessPricing';
import {
  canSubmitWorkingHours,
  currencyForCountryCode,
  resolveWorkingHoursPayload,
} from '../../utils/locationSetupHelpers';
import { useKeyboardFieldNavigation } from '../../hooks/useKeyboardFieldNavigation';

type Props = NativeStackScreenProps<BusinessRootStackParamList, 'BusinessLocationForm'>;

type CreateLocationStep =
  | 'details'
  | 'restaurant'
  | 'commissionModel'
  | 'workingHours'
  | 'review';

const CREATE_STEPS: CreateLocationStep[] = [
  'details',
  'restaurant',
  'commissionModel',
  'workingHours',
  'review',
];

export default function BusinessLocationFormScreen({ route, navigation }: Props) {
  const { locationId } = route.params ?? {};
  const { t } = useTranslation();
  const { colors } = useTheme();
  const form = useBusinessLocationForm(locationId, navigation);

  const keyboard = useKeyboardFieldNavigation([
    { name: 'name' },
    { name: 'phone', available: !form.railLoading && form.isStripeRail },
  ]);
  const [step, setStep] = useState<CreateLocationStep>('details');
  const [chooserOpen, setChooserOpen] = useState(false);
  const [phoneModalOpen, setPhoneModalOpen] = useState(false);
  const [phoneModalMode, setPhoneModalMode] = useState<MobilePaymentPhoneModalMode>('add');
  const [phoneModalInitial, setPhoneModalInitial] = useState<MobilePaymentPhone | null>(null);

  const locationCountry = form.addressForm.country || form.primaryCountry || null;
  const marketPricing = useMarketBusinessPricing(
    locationCountry,
    !locationId && !form.isEditing
  );
  const currency = useMemo(
    () => currencyForCountryCode(locationCountry, form.currency),
    [locationCountry, form.currency]
  );

  const selectedPhoneLabel = form.mobilePaymentPhoneId
    ? form.phones.find((p) => p.id === form.mobilePaymentPhoneId)?.phone_e164 ??
      t('business.locations.mobilePaymentPhone', 'Mobile money number')
    : t('mobilePaymentPhone.setCta', 'Set mobile money number');

  React.useEffect(() => {
    if (!locationId) return;
    navigation.replace('BusinessLocationDetail', { locationId });
  }, [locationId, navigation]);

  if (locationId || form.loading) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.pageBackground }}>
        <LocationEditorBack onPress={() => navigation.goBack()} />
        <ActivityIndicator style={styles.loader} />
      </View>
    );
  }

  if (form.isEditing) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.background.default }}>
        <LocationEditorBack onPress={() => navigation.goBack()} />
        <KeyboardAwareScrollView
          avoidingViewStyle={{ flex: 1, backgroundColor: colors.background.default }}
          contentContainerStyle={styles.editForm}
        >
          <BusinessLocationEditView form={form} navigation={navigation} />
          <SignupAddressModal
            visible={form.addressModalOpen}
            value={form.addressForm}
            onChange={form.setAddressForm}
            onDismiss={() => form.setAddressModalOpen(false)}
            onSave={() => {
              void form.saveAddress();
              form.setAddressModalOpen(false);
            }}
          />
        </KeyboardAwareScrollView>
      </View>
    );
  }

  const stepIndex = CREATE_STEPS.indexOf(step);
  const detailsValid =
    Boolean(form.name.trim()) &&
    Boolean(form.addressForm.address_line_1.trim()) &&
    Boolean(form.addressForm.city.trim());
  const restaurantValid = form.isRestaurant !== null;
  const hoursValid = canSubmitWorkingHours(
    form.workingHoursMode,
    form.customOperatingHours,
    form.primaryPrefill.primaryConfirmedHours,
    form.isRestaurant === true
  );

  const commissionPercent =
    form.isRestaurant === true
      ? marketPricing.restaurantCommissionPercent
      : marketPricing.itemCommissionPercent;

  const resolvedHours = resolveWorkingHoursPayload(
    form.workingHoursMode,
    form.customOperatingHours,
    form.primaryPrefill.primaryConfirmedHours
  );

  const addressSummary = [
    form.addressForm.address_line_1.trim(),
    form.addressForm.city.trim(),
    form.addressForm.country || form.primaryCountry || '',
  ]
    .filter(Boolean)
    .join(', ');

  const handleBack = () => {
    form.setSaveError(null);
    if (stepIndex <= 0) {
      navigation.goBack();
      return;
    }
    setStep(CREATE_STEPS[stepIndex - 1]);
  };

  const handleNext = () => {
    form.setSaveError(null);
    if (step === 'details') {
      if (!form.name.trim()) {
        form.setSaveError(t('business.locations.basics.nameRequired', 'Enter a name.'));
        return;
      }
      if (!form.addressForm.address_line_1.trim() || !form.addressForm.city.trim()) {
        form.setSaveError(
          t('business.locations.basics.addressRequired', 'Add an address for this location.')
        );
        return;
      }
      setStep('restaurant');
      return;
    }
    if (step === 'restaurant') {
      if (!restaurantValid) return;
      setStep('commissionModel');
      return;
    }
    if (step === 'commissionModel') {
      setStep('workingHours');
      return;
    }
    if (step === 'workingHours') {
      if (!hoursValid) return;
      setStep('review');
    }
  };

  const handleSkipHours = () => {
    form.setSaveError(null);
    form.setWorkingHoursMode('skip');
    setStep('review');
  };

  const stepHeader = (() => {
    switch (step) {
      case 'details':
        return {
          title: t('business.locations.addLocationTitle', 'Add a new location'),
          subtitle: t(
            'business.locations.addLocationSubtitle',
            'Enter the name, phone, and address for this location.'
          ),
        };
      case 'restaurant':
        return {
          title: t('locationSetup.restaurant.title', 'Is this location a restaurant?'),
          subtitle: t(
            'locationSetup.restaurant.subtitle',
            'Your answer determines your commission and where customers find you.'
          ),
        };
      case 'commissionModel':
        return {
          title: t(
            'locationSetup.commission.title',
            'How should Rendasua’s commission work?'
          ),
          subtitle: t(
            'locationSetup.commission.subtitle',
            'Choose how you set prices at this location.'
          ),
        };
      case 'workingHours':
        return {
          title: t(
            'locationSetup.hours.locationTitle',
            'When is this location open?'
          ),
          subtitle: form.name.trim()
            ? t(
                'locationSetup.hours.locationSubtitleNamed',
                'Choose the hours for {{name}}.',
                { name: form.name.trim() }
              )
            : t(
                'locationSetup.hours.subtitle',
                'Let customers know when they can visit or order from you.'
              ),
        };
      case 'review':
        return {
          title: t('locationSetup.review.title', 'Review your new location'),
          subtitle: t(
            'locationSetup.review.subtitle',
            'Check your settings before creating this location.'
          ),
        };
    }
  })();

  return (
    <View style={{ flex: 1, backgroundColor: colors.pageBackground }}>
      <LocationEditorBack onPress={handleBack} />
      <View style={styles.progressWrap}>
        <ProgressTrail
          steps={CREATE_STEPS.length}
          current={stepIndex}
          accessibilityLabel={t(
            'auth.signupFlow.stepProgress',
            'Step {{current}} of {{total}}',
            { current: stepIndex + 1, total: CREATE_STEPS.length }
          )}
        />
      </View>

      <KeyboardAwareScrollView
        avoidingViewStyle={{ flex: 1, backgroundColor: colors.pageBackground }}
        contentContainerStyle={styles.form}
      >
        <Text variant="titleLarge" style={{ color: colors.text.primary, fontWeight: '700' }}>
          {stepHeader.title}
        </Text>
        <Text
          variant="bodyMedium"
          style={{ color: colors.text.secondary, marginBottom: spacing.sm }}
        >
          {stepHeader.subtitle}
        </Text>

        {form.saveError ? (
          <HelperText type="error" visible>
            {form.saveError}
          </HelperText>
        ) : null}

        {step === 'details' ? (
          <>
            <TextInput
              {...keyboard('name')}
              label={t('business.locations.locationName', 'Location name')}
              value={form.name}
              onChangeText={form.setName}
              mode="outlined"
              testID="new-location-name-input"
            />
            <HelperText type="info" visible>
              {form.nameHint}
            </HelperText>

            {form.railLoading ? null : !form.isStripeRail ? (
              <Button
                mode="outlined"
                onPress={() => {
                  void form.fetchPhones();
                  setChooserOpen(true);
                }}
                style={styles.field}
              >
                {selectedPhoneLabel}
              </Button>
            ) : (
              <TextInput
                {...keyboard('phone')}
                label={t('business.locations.phone', 'Phone')}
                value={form.phone}
                onChangeText={(text: string) => form.setPhone(text)}
                mode="outlined"
                style={styles.field}
              />
            )}

            <Button
              mode="outlined"
              onPress={() => form.setAddressModalOpen(true)}
              style={styles.field}
              testID="new-location-address-button"
            >
              {form.addressForm.address_line_1
                ? `${form.addressForm.address_line_1}, ${form.addressForm.city}`
                : t('business.locations.addLocationAddress', 'Add location address')}
            </Button>
            {form.primaryCountry ? (
              <HelperText type="info" visible>
                {t(
                  'business.locations.countryReadOnly',
                  'Country is set from your business address and cannot be changed.'
                )}{' '}
                ({form.primaryCountry})
              </HelperText>
            ) : null}
          </>
        ) : null}

        {step === 'restaurant' ? (
          <RestaurantSetupStep
            value={form.isRestaurant}
            onChange={form.setIsRestaurant}
            itemCommissionPercent={marketPricing.itemCommissionPercent}
            restaurantCommissionPercent={marketPricing.restaurantCommissionPercent}
            countryName={locationCountry}
            disabled={form.saving}
          />
        ) : null}

        {step === 'commissionModel' ? (
          <CommissionModelSetupStep
            countryCode={locationCountry}
            value={form.commissionPricingMode}
            onChange={form.setCommissionPricingMode}
            isRestaurant={form.isRestaurant === true}
            commissionPercent={commissionPercent}
            currency={currency}
            countryName={locationCountry}
            prefilledFromPrimaryName={
              form.primaryPrefill.hasPrimaryLocation
                ? form.primaryPrefill.primaryLocationName
                : null
            }
            onPressChangeRestaurant={() => setStep('restaurant')}
            disabled={form.saving}
          />
        ) : null}

        {step === 'workingHours' ? (
          <WorkingHoursSetupStep
            mode={form.workingHoursMode}
            onChangeMode={form.setWorkingHoursMode}
            customHours={form.customOperatingHours}
            onChangeCustomHours={form.setCustomOperatingHours}
            isRestaurant={form.isRestaurant === true}
            primaryLocationName={form.primaryPrefill.primaryLocationName}
            primaryConfirmedHours={form.primaryPrefill.primaryConfirmedHours}
            disabled={form.saving}
          />
        ) : null}

        {step === 'review' ? (
          <NewLocationReviewStep
            locationName={form.name.trim()}
            addressSummary={addressSummary}
            isRestaurant={form.isRestaurant === true}
            commissionPercent={commissionPercent}
            commissionPricingMode={form.commissionPricingMode}
            currency={currency}
            workingHoursMode={form.workingHoursMode}
            resolvedHours={resolvedHours}
            primaryLocationName={
              form.primaryPrefill.hasPrimaryLocation
                ? form.primaryPrefill.primaryLocationName
                : null
            }
            onEditStep={(target: NewLocationReviewEditTarget) => setStep(target)}
            disabled={form.saving}
          />
        ) : null}

        <View style={styles.footerActions}>
          <View style={styles.navRow}>
            {stepIndex > 0 ? (
              <Button
                mode="outlined"
                onPress={handleBack}
                disabled={form.saving}
                style={styles.backBtn}
              >
                {t('common.back', 'Back')}
              </Button>
            ) : null}
            {step === 'review' ? (
              <Button
                mode="contained"
                loading={form.saving}
                disabled={form.saving}
                onPress={() => void form.save()}
                style={styles.primaryBtn}
                testID="new-location-create-btn"
              >
                {t('locationSetup.review.createCta', 'Create location')}
              </Button>
            ) : (
              <Button
                mode="contained"
                onPress={handleNext}
                disabled={
                  form.saving ||
                  (step === 'details' && !detailsValid) ||
                  (step === 'restaurant' && !restaurantValid) ||
                  (step === 'workingHours' && !hoursValid)
                }
                style={styles.primaryBtn}
                testID="new-location-next-btn"
              >
                {step === 'workingHours'
                  ? t('locationSetup.hours.reviewCta', 'Review')
                  : t('common.next', 'Next')}
              </Button>
            )}
          </View>
          {step === 'workingHours' ? (
            <Button
              mode="outlined"
              onPress={handleSkipHours}
              disabled={form.saving}
              style={styles.setLaterBtn}
              testID="new-location-hours-set-later"
            >
              {t('locationSetup.hours.setLater', 'Set later')}
            </Button>
          ) : null}
        </View>
      </KeyboardAwareScrollView>

      <SignupAddressModal
        visible={form.addressModalOpen}
        value={form.addressForm}
        onChange={form.setAddressForm}
        onDismiss={() => form.setAddressModalOpen(false)}
        onSave={() => form.setAddressModalOpen(false)}
      />

      <MobilePaymentPhoneChooserSheet
        visible={chooserOpen}
        phones={form.phones}
        verificationMethod={form.verificationMethod}
        selectedPhoneId={form.mobilePaymentPhoneId}
        allowNone
        onDismiss={() => setChooserOpen(false)}
        onSelect={(phone) => {
          form.setMobilePaymentPhoneId(phone.id);
          form.setPhone(phone.phone_e164);
          setChooserOpen(false);
        }}
        onSelectNone={() => {
          form.setMobilePaymentPhoneId(null);
          form.setPhone('');
          setChooserOpen(false);
        }}
        onAddNew={() => {
          setChooserOpen(false);
          setPhoneModalMode('add');
          setPhoneModalInitial(null);
          setPhoneModalOpen(true);
        }}
        onVerify={(phone) => {
          setChooserOpen(false);
          setPhoneModalMode('verify');
          setPhoneModalInitial(phone);
          setPhoneModalOpen(true);
        }}
      />

      <MobilePaymentPhoneVerifyModal
        visible={phoneModalOpen}
        mode={phoneModalMode}
        initialPhone={phoneModalInitial}
        onDismiss={() => {
          setPhoneModalOpen(false);
          setPhoneModalInitial(null);
        }}
        onCompleted={(phone) => {
          void form.fetchPhones();
          form.setMobilePaymentPhoneId(phone.id);
          form.setPhone(phone.phone_e164);
          setPhoneModalOpen(false);
          setPhoneModalInitial(null);
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  loader: { marginTop: 48 },
  progressWrap: {
    paddingHorizontal: spacing.md,
    paddingBottom: spacing.xs,
  },
  form: { padding: spacing.md, paddingBottom: 40, gap: spacing.xs },
  editForm: { paddingBottom: spacing.xl2 },
  field: { marginTop: spacing.sm },
  footerActions: {
    marginTop: spacing.lg,
    gap: spacing.xs,
  },
  navRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  backBtn: { flex: 1 },
  primaryBtn: { flex: 2 },
  setLaterBtn: { width: '100%' },
});
