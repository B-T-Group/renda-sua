import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { Button, Icon, Text } from 'react-native-paper';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { observer } from 'mobx-react-lite';
import { useTheme } from '../../../contexts/ThemeContext';
import { BusinessChoiceCard } from '../../../components/business/home/BusinessChoiceCard';
import { useStore } from '../../../stores/RootStore';
import { recordBusinessOnboardingFocus } from '../../../utils/dashboardDataCache';
import {
  fetchMobileBusinessOnboardingStatus,
  saveMobileBusinessOnboardingActivities,
  PENDING_ONBOARDING_REFERRAL_KEY,
  saveMobileBusinessOnboardingAddress,
  saveMobileBusinessOnboardingName,
  type MobileBusinessActivity,
  type MobileBusinessOnboardingStep,
} from '../../../services/signupDraftService';
import { AddressAutocompleteInput } from '../../../components/forms/AddressAutocompleteInput';
import { useAddressFromCurrentLocation } from '../../../hooks/useAddressFromCurrentLocation';
import {
  SignupCountryPicker,
  initialSignupCountry,
} from '../../../components/signup/SignupCountryPicker';
import { tryResolveDeviceCountryCode } from '../../../utils/deviceDefaultCountry';
import { getSupportedCountries, type SupportedCountry } from '../../../services/supportedCountriesApi';
import { hideSignupPostalCode, signupAddressCopy } from '../../../utils/signupAddress';
import { alignGeocodeToCscFields } from '../../../utils/addressRegionMatch';
import type { GeocodeApiResult } from '../../../types/googleMapsApi';

type ActiveStep = Exclude<MobileBusinessOnboardingStep, 'done'>;

const ORDER: MobileBusinessActivity[] = ['store', 'restaurant', 'rentals'];

function BusinessOnboardingScreen() {
  const { t, i18n } = useTranslation();
  const isFr = Boolean(i18n?.language?.toLowerCase().startsWith('fr'));
  const { colors, spacing, borderRadius } = useTheme();
  const insets = useSafeAreaInsets();
  const { auth, persona } = useStore();
  const addressCopy = signupAddressCopy(isFr);
  const { detect: detectLocation } = useAddressFromCurrentLocation(false);

  const [loading, setLoading] = useState(true);
  const [step, setStep] = useState<ActiveStep>('activities');
  const [activities, setActivities] = useState<MobileBusinessActivity[]>([]);
  const [businessName, setBusinessName] = useState('');
  const [country, setCountry] = useState(() =>
    initialSignupCountry(tryResolveDeviceCountryCode())
  );
  const [street, setStreet] = useState('');
  const [region, setRegion] = useState('');
  const [city, setCity] = useState('');
  const [postalCode, setPostalCode] = useState('');
  const [coordinates, setCoordinates] = useState<{ latitude: number; longitude: number } | null>(
    null
  );
  const [addressReset, setAddressReset] = useState(0);
  const [resolvingLocation, setResolvingLocation] = useState(false);
  const [locationNotice, setLocationNotice] = useState<string | null>(null);
  const [supportedCountries, setSupportedCountries] = useState<SupportedCountry[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const addressRevision = useRef(0);

  const hasDualLocations = useMemo(
    () =>
      activities.includes('restaurant') &&
      (activities.includes('store') || activities.includes('rentals')),
    [activities]
  );

  const hidePostal = hideSignupPostalCode(
    country,
    supportedCountries.find((c) => c.code?.toUpperCase() === country?.toUpperCase())
  );

  useEffect(() => {
    let active = true;
    void getSupportedCountries()
      .then((list) => {
        if (active) setSupportedCountries(list);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    setLoading(true);
    void fetchMobileBusinessOnboardingStatus()
      .then((status) => {
        if (!active) return;
        if (status.hasLocations && status.nextStep === 'done') {
          auth.dismissBusinessOnboarding();
          return;
        }
        if (status.activities.length > 0) setActivities(status.activities);
        if (status.businessName) setBusinessName(status.businessName);
        if (status.country) setCountry(status.country);
        // A social sign-in from Login can create a named business before any
        // activity was chosen. Ask for activities first so locations are not
        // defaulted to a single store.
        const startAtActivities =
          !status.hasLocations && status.activities.length === 0;
        setStep(
          startAtActivities || status.nextStep === 'done'
            ? 'activities'
            : status.nextStep
        );
      })
      .catch((err: unknown) => {
        if (!active) return;
        setError(
          (err as Error)?.message ||
            (isFr
              ? 'Impossible de charger votre progression.'
              : 'Could not load your business setup progress.')
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [auth, isFr]);

  const toggleActivity = (id: MobileBusinessActivity) => {
    setError(null);
    setActivities((prev) => {
      const next = prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id];
      return ORDER.filter((x) => next.includes(x));
    });
  };

  const handleSaveActivities = useCallback(async () => {
    if (activities.length === 0) {
      setError(
        isFr ? 'Sélectionnez au moins une activité.' : 'Please select at least one activity.'
      );
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const pendingReferral = await AsyncStorage.getItem(
        PENDING_ONBOARDING_REFERRAL_KEY
      ).catch(() => null);
      const saved = await saveMobileBusinessOnboardingActivities({
        activities,
        ...(pendingReferral?.trim()
          ? { referralCode: pendingReferral.trim() }
          : {}),
      });
      recordBusinessOnboardingFocus(
        saved.businessId,
        saved.activities?.length ? saved.activities : activities
      );
      if (pendingReferral) {
        await AsyncStorage.removeItem(PENDING_ONBOARDING_REFERRAL_KEY).catch(
          () => undefined
        );
      }
      setStep('name');
    } catch (err: unknown) {
      setError(
        (err as Error)?.message ||
          (isFr
            ? 'Impossible d’enregistrer vos activités. Réessayez.'
            : 'Could not save your activities. Please try again.')
      );
    } finally {
      setSaving(false);
    }
  }, [activities, isFr]);

  const handleSaveName = useCallback(async () => {
    const trimmed = businessName.trim();
    if (trimmed.length < 2) {
      setError(
        isFr
          ? 'Saisissez le nom de votre entreprise (au moins 2 caractères).'
          : 'Please enter your business name (at least 2 characters).'
      );
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await saveMobileBusinessOnboardingName({ name: trimmed });
      setStep('address');
    } catch (err: unknown) {
      setError(
        (err as Error)?.message ||
          (isFr
            ? 'Impossible d’enregistrer le nom. Réessayez.'
            : 'Could not save your business name. Please try again.')
      );
    } finally {
      setSaving(false);
    }
  }, [businessName, isFr]);

  const invalidateAddressLookup = () => {
    addressRevision.current += 1;
    setResolvingLocation(false);
  };

  const editAddress = (setter: (v: string) => void, value: string) => {
    if (setter !== setStreet) setAddressReset((n) => n + 1);
    invalidateAddressLookup();
    setter(value);
    setCoordinates(null);
    setLocationNotice(null);
    setError(null);
  };

  const handleSelectedPlace = async (result: GeocodeApiResult) => {
    const rev = ++addressRevision.current;
    setResolvingLocation(false);
    if (
      result.country_code &&
      country &&
      result.country_code.toUpperCase() !== country.toUpperCase()
    ) {
      setLocationNotice(addressCopy.countryMismatch);
      return;
    }
    let aligned: { state: string; city: string };
    try {
      aligned = await alignGeocodeToCscFields(result);
    } catch {
      aligned = { state: result.state || '', city: result.city || '' };
    }
    if (rev !== addressRevision.current) return;
    setStreet((result.address_line_1 || result.formatted_address || street).slice(0, 255));
    setRegion((aligned.state || '').slice(0, 120));
    setCity((aligned.city || '').slice(0, 120));
    setPostalCode((result.postal_code || '').slice(0, 32));
    setCoordinates(
      typeof result.latitude === 'number' && typeof result.longitude === 'number'
        ? { latitude: result.latitude, longitude: result.longitude }
        : null
    );
    setError(null);
    setLocationNotice(null);
  };

  const handleUseCurrentLocation = async () => {
    const rev = ++addressRevision.current;
    setAddressReset((n) => n + 1);
    setLocationNotice(null);
    setResolvingLocation(true);
    try {
      const res = await detectLocation();
      if (rev !== addressRevision.current) return;
      if (res.status === 'success' && res.value) {
        const d = res.value;
        if (d.country && country && d.country.toUpperCase() !== country.toUpperCase()) {
          setLocationNotice(addressCopy.countryMismatch);
          return;
        }
        setStreet(d.address_line_1.slice(0, 255));
        setRegion(d.state.slice(0, 120));
        setCity(d.city.slice(0, 120));
        setPostalCode(d.postal_code.slice(0, 32));
        setCoordinates(
          typeof d.latitude === 'number' && typeof d.longitude === 'number'
            ? { latitude: d.latitude, longitude: d.longitude }
            : null
        );
        setError(null);
        return;
      }
      setLocationNotice(res.status === 'denied' ? addressCopy.denied : addressCopy.failed);
    } catch {
      if (rev === addressRevision.current) setLocationNotice(addressCopy.failed);
    } finally {
      if (rev === addressRevision.current) setResolvingLocation(false);
    }
  };

  const handleSaveAddress = useCallback(async () => {
    if (!street.trim() || !region.trim() || !city.trim()) {
      setError(
        isFr
          ? 'Saisissez la rue, la région et la ville.'
          : 'Please enter your street address, region, and city.'
      );
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const res = await saveMobileBusinessOnboardingAddress({
        country: (country || 'CM').toUpperCase(),
        street: street.trim(),
        region: region.trim(),
        city: city.trim(),
        postal_code: !hidePostal && postalCode.trim() ? postalCode.trim() : undefined,
        ...(coordinates ?? {}),
        name: businessName.trim() || undefined,
      });
      if (activities.length > 0) {
        recordBusinessOnboardingFocus(res.businessId, activities);
      }
      if (persona) {
        await persona.refreshPersonasFromServer().catch(() => undefined);
        if (persona.personas.includes('business')) {
          await persona.selectPersona('business').catch(() => undefined);
        }
      }
      auth.completeBusinessOnboarding(res.locations);
    } catch (err: unknown) {
      setError(
        (err as Error)?.message ||
          (isFr
            ? 'Impossible d’enregistrer votre adresse. Réessayez.'
            : 'Could not save your store address. Please try again.')
      );
    } finally {
      setSaving(false);
    }
  }, [activities, auth, businessName, city, coordinates, country, hidePostal, isFr, postalCode, region, street]);

  const activityCards: Array<{
    id: MobileBusinessActivity;
    icon: string;
    title: string;
    sub: string;
  }> = [
    {
      id: 'store',
      icon: 'storefront-outline',
      title: isFr ? 'Articles en boutique' : 'Store items',
      sub: isFr
        ? 'Ajoutez vos produits, recevez des commandes et remettez-les pour la livraison ou le retrait.'
        : 'Add your products, receive orders and hand them over for delivery or pickup.',
    },
    {
      id: 'restaurant',
      icon: 'silverware-fork-knife',
      title: isFr ? 'Restaurant ou repas' : 'Restaurant or meals',
      sub: isFr
        ? 'Plats préparés, à emporter ou livrés.'
        : 'Prepared meals, for takeaway or delivery.',
    },
    {
      id: 'rentals',
      icon: 'key-outline',
      title: isFr ? 'Location d’articles' : 'Item rentals',
      sub: isFr
        ? 'Proposez ce que vous louez et suivez les remises et retours.'
        : 'List the items you rent out and track handovers and returns.',
    },
  ];

  const stepNumber = step === 'activities' ? 2 : step === 'name' ? 3 : 4;

  if (loading) {
    return (
      <View
        style={[
          styles.centered,
          { backgroundColor: colors.pageBackground, paddingTop: insets.top },
        ]}
      >
        <ActivityIndicator size="large" color={colors.primary.main} />
      </View>
    );
  }

  return (
    <KeyboardAvoidingView
      style={[styles.root, { backgroundColor: colors.pageBackground }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView
        contentContainerStyle={[
          styles.scroll,
          {
            paddingTop: insets.top + spacing.md,
            paddingBottom: Math.max(insets.bottom, spacing.xl),
            paddingHorizontal: spacing.lg,
          },
        ]}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.topRow}>
          {step !== 'activities' ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={isFr ? 'Retour' : 'Back'}
              disabled={saving}
              onPress={() => {
                setError(null);
                setStep(step === 'address' ? 'name' : 'activities');
              }}
              style={styles.backBtn}
            >
              <Icon source="arrow-left" size={22} color={colors.text.primary} />
            </Pressable>
          ) : (
            <View style={styles.backBtn} />
          )}
          <Text style={[styles.stepCounter, { color: colors.text.secondary }]}>
            {isFr ? `Étape ${stepNumber} sur 4` : `Step ${stepNumber} of 4`}
          </Text>
          <View style={styles.backBtn} />
        </View>

        {error ? (
          <View
            testID="business-onboarding-error"
            style={[styles.errorBox, { borderColor: colors.error?.main ?? '#D32F2F' }]}
          >
            <Text style={{ color: colors.error?.main ?? '#D32F2F' }}>{error}</Text>
          </View>
        ) : null}

        {step === 'activities' && (
          <View testID="business-onboarding-step-activities">
            <Text style={[styles.title, { color: colors.text.primary }]}>
              {isFr ? 'Que proposez-vous ?' : 'What do you offer?'}
            </Text>
            <Text style={[styles.subtitle, { color: colors.text.secondary }]}>
              {isFr
                ? 'Sélectionnez une ou plusieurs options.'
                : 'Select one or more options.'}
            </Text>
            <View style={styles.activityList}>
              {activityCards.map((item) => (
                <BusinessChoiceCard
                  key={item.id}
                  testID={`onboarding-activity-${item.id}`}
                  icon={item.icon}
                  title={item.title}
                  description={item.sub}
                  selected={activities.includes(item.id)}
                  disabled={saving}
                  onPress={() => toggleActivity(item.id)}
                  multiple
                />
              ))}
            </View>
          </View>
        )}

        {step === 'name' && (
          <View testID="business-onboarding-step-name">
            <Text style={[styles.title, { color: colors.text.primary }]}>
              {isFr
                ? 'Quel est le nom de votre entreprise ?'
                : 'What is your business name?'}
            </Text>
            <Text style={[styles.subtitle, { color: colors.text.secondary }]}>
              {hasDualLocations
                ? isFr
                  ? 'Ce nom et la même adresse seront utilisés pour votre boutique et votre restaurant.'
                  : 'Both your Store and Restaurant locations will use this name and the same address.'
                : isFr
                ? 'Les clients verront ce nom sur Rendasua.'
                : 'Customers will see this name on Rendasua.'}
            </Text>
            <TextInput
              value={businessName}
              onChangeText={(v) => {
                setBusinessName(v);
                setError(null);
              }}
              placeholder={isFr ? 'Nom de l’entreprise' : 'Business name'}
              placeholderTextColor={colors.text.secondary}
              testID="business-onboarding-name-input"
              style={[
                styles.input,
                {
                  backgroundColor: colors.surface,
                  borderColor: colors.divider,
                  color: colors.text.primary,
                },
              ]}
            />
            <Button
              mode="contained"
              loading={saving}
              disabled={saving || businessName.trim().length < 2}
              onPress={() => void handleSaveName()}
              style={styles.cta}
              testID="business-onboarding-name-next"
            >
              {isFr ? 'Continuer' : 'Continue'}
            </Button>
          </View>
        )}

        {step === 'address' && (
          <View testID="business-onboarding-step-address">
            <Text style={[styles.title, { color: colors.text.primary }]}>
              {isFr
                ? 'Où se trouve votre boutique ?'
                : 'Where is your store located?'}
            </Text>
            <Text style={[styles.subtitle, { color: colors.text.secondary }]}>
              {hasDualLocations
                ? isFr
                  ? 'Cette adresse sera utilisée pour votre boutique et votre restaurant.'
                  : 'This address will be used for both your Store and Restaurant.'
                : isFr
                ? 'Cette adresse permet d’afficher votre boutique aux clients proches.'
                : 'This helps nearby shoppers find your store and arrange delivery.'}
            </Text>
            <View style={{ marginBottom: 12 }}>
              <SignupCountryPicker
                value={country}
                onChange={(code) => {
                  setCountry(code);
                  setError(null);
                }}
              />
            </View>
            <View style={{ marginBottom: 10 }}>
              <AddressAutocompleteInput
                label={t('presignup.addressStreet', 'Street address')}
                value={street}
                country={country}
                disabled={saving}
                appearance="presignup"
                resetSignal={addressReset}
                onChangeText={(v) => editAddress(setStreet, v)}
                onSelectionStart={invalidateAddressLookup}
                onSelectPlace={(result) => void handleSelectedPlace(result)}
              />
            </View>
            <Button
              mode="outlined"
              icon="crosshairs-gps"
              onPress={() => void handleUseCurrentLocation()}
              loading={resolvingLocation}
              disabled={saving || resolvingLocation}
              style={{ marginBottom: 10, borderRadius: 12 }}
              testID="business-onboarding-use-current-location"
            >
              {t('addresses.capture.autoDetectBtn', 'Use my current location')}
            </Button>
            {locationNotice ? (
              <Text style={{ color: colors.text.secondary, marginBottom: 10 }}>
                {locationNotice}
              </Text>
            ) : null}
            <TextInput
              value={region}
              onChangeText={(v) => editAddress(setRegion, v)}
              placeholder={t('presignup.addressRegion', 'Region / Province')}
              placeholderTextColor={colors.text.secondary}
              testID="business-onboarding-region-input"
              style={[
                styles.input,
                {
                  backgroundColor: colors.surface,
                  borderColor: colors.divider,
                  color: colors.text.primary,
                },
              ]}
            />
            <TextInput
              value={city}
              onChangeText={(v) => editAddress(setCity, v)}
              placeholder={t('presignup.addressCity', 'City')}
              placeholderTextColor={colors.text.secondary}
              testID="business-onboarding-city-input"
              style={[
                styles.input,
                {
                  backgroundColor: colors.surface,
                  borderColor: colors.divider,
                  color: colors.text.primary,
                },
              ]}
            />
            {!hidePostal ? (
              <TextInput
                value={postalCode}
                onChangeText={(v) => editAddress(setPostalCode, v)}
                placeholder={t('presignup.addressPostalCode', 'Postal code (optional)')}
                placeholderTextColor={colors.text.secondary}
                style={[
                  styles.input,
                  {
                    backgroundColor: colors.surface,
                    borderColor: colors.divider,
                    color: colors.text.primary,
                  },
                ]}
              />
            ) : null}
            <Button
              mode="contained"
              loading={saving}
              disabled={saving}
              onPress={() => void handleSaveAddress()}
              style={styles.cta}
              testID="business-onboarding-address-submit"
            >
              {isFr
                ? hasDualLocations
                  ? 'Créer mes boutiques'
                  : 'Créer ma boutique'
                : hasDualLocations
                ? 'Create my stores'
                : 'Create my store'}
            </Button>
          </View>
        )}
      </ScrollView>
      {step === 'activities' && (
        <View
          testID="business-onboarding-activities-footer"
          style={[
            styles.activityFooter,
            {
              backgroundColor: colors.pageBackground,
              paddingHorizontal: spacing.lg,
              paddingTop: spacing.sm,
              paddingBottom: insets.bottom + spacing.md,
            },
          ]}
        >
          <Button
            mode="contained"
            loading={saving}
            disabled={saving || activities.length === 0}
            onPress={() => void handleSaveActivities()}
            contentStyle={{ height: 48 }}
            style={{ borderRadius: borderRadius?.button ?? 12 }}
            labelStyle={{ fontWeight: '700', fontSize: 16 }}
            testID="business-onboarding-activities-next"
          >
            {isFr ? 'Continuer' : 'Continue'}
          </Button>
          <Text
            variant="bodySmall"
            style={{ color: colors.text.secondary, textAlign: 'center' }}
          >
            {isFr
              ? 'Vous pourrez changer plus tard depuis l’accueil.'
              : 'You can change this later from home.'}
          </Text>
        </View>
      )}
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  centered: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  scroll: { flexGrow: 1 },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 16,
  },
  backBtn: { width: 40, height: 40, justifyContent: 'center', alignItems: 'center' },
  stepCounter: { fontSize: 13, fontWeight: '600' },
  title: { fontSize: 24, fontWeight: '700', marginBottom: 8 },
  subtitle: { fontSize: 14, lineHeight: 20, marginBottom: 20 },
  activityList: { gap: 12 },
  activityFooter: { gap: 8 },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 16,
    borderRadius: 14,
    borderWidth: 1.5,
    marginBottom: 12,
  },
  cardTitle: { fontSize: 16, fontWeight: '700', marginBottom: 2 },
  input: {
    borderWidth: 1.2,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    marginBottom: 12,
  },
  cta: { marginTop: 12, borderRadius: 12 },
  errorBox: {
    borderWidth: 1,
    borderRadius: 10,
    padding: 12,
    marginBottom: 16,
  },
});

export default observer(BusinessOnboardingScreen);
