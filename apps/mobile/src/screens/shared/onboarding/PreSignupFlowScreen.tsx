import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  BackHandler,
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
import { useTheme } from '../../../contexts/ThemeContext';
import SignupErrorBoundary from '../../../components/common/SignupErrorBoundary';
import { MobileSocialAuthButtons } from '../../../components/auth/MobileSocialAuthButtons';
import {
  saveMobilePresignupDraft,
  trackMobilePresignupSync,
  saveServerSignupDraftMobile,
  type MobileAgentFocus,
} from '../../../services/signupDraftService';
import type { SignupParams } from '../../../navigation/types';
import { tryResolveDeviceCountryCode } from '../../../utils/deviceDefaultCountry';
import { SignupConsentNotice } from '../../../components/signup/SignupConsentNotice';
import {
  SignupCountryPicker,
  initialSignupCountry,
} from '../../../components/signup/SignupCountryPicker';
import { socialSignupCopy, type SocialRoleDetails } from '../../../utils/socialSignup';
import { AddressAutocompleteInput } from '../../../components/forms/AddressAutocompleteInput';
import { useAddressFromCurrentLocation } from '../../../hooks/useAddressFromCurrentLocation';
import { getSupportedCountries, type SupportedCountry } from '../../../services/supportedCountriesApi';
import { hideSignupPostalCode, signupAddressCopy } from '../../../utils/signupAddress';
import { alignGeocodeToCscFields } from '../../../utils/addressRegionMatch';
import type { GeocodeApiResult } from '../../../types/googleMapsApi';

export type BusinessActivity = 'store' | 'restaurant' | 'rentals';
export type PresignupRole = 'client' | 'business' | 'agent';

export type PresignupResult = NonNullable<SignupParams['presignup']>;

type Stage = 'activities' | 'businessName' | 'storeAddress' | 'agentFocus' | 'account';

type Props = {
  role: PresignupRole;
  initialStage?: Stage;
  initialActivities?: BusinessActivity[];
  onBackToChooser: () => void;
  onEmailPhone: (result: PresignupResult) => void;
  onLogin: () => void;
  /** Account already exists after social sign-in: attach the chosen role to it. */
  postSignup?: {
    country: string;
    referralCode?: string;
    onComplete: (details: SocialRoleDetails) => Promise<void>;
  };
};

const ORDER: BusinessActivity[] = ['store', 'restaurant', 'rentals'];
export function intentForPresignup(role: PresignupRole, activities: BusinessActivity[]): string {
  if (role === 'client') return 'client';
  if (role === 'agent') return 'agent';
  if (activities.length === 1 && activities[0] === 'restaurant') return 'business_restaurant';
  if (activities.length === 1 && activities[0] === 'rentals') return 'business_rent';
  return 'business_sell';
}

export function mainInterestForActivities(
  activities: BusinessActivity[]
): 'sell_items' | 'rent_items' | 'both' {
  const sells = activities.includes('store') || activities.includes('restaurant');
  const rents = activities.includes('rentals');
  if (sells && rents) return 'both';
  if (rents) return 'rent_items';
  return 'sell_items';
}

export function restaurantAnswerForActivities(activities: BusinessActivity[]): boolean | null {
  if (!activities.length) return null;
  if (!activities.includes('restaurant')) return false;
  return activities.length === 1 ? true : null;
}

function PreSignupFlowContent({
  role,
  initialStage,
  initialActivities = [],
  onBackToChooser,
  onEmailPhone,
  onLogin,
  postSignup,
}: Props) {
  const { t, i18n } = useTranslation();
  const isFr = i18n?.language?.toLowerCase().startsWith('fr');
  const { colors, spacing, typography } = useTheme();
  const insets = useSafeAreaInsets();
  const seller = role === 'business';
  const agent = role === 'agent';

  const [stage, setStage] = useState<Stage>(
    initialStage ?? (seller ? 'activities' : agent ? 'agentFocus' : 'account')
  );
  const [activities, setActivities] = useState<BusinessActivity[]>(initialActivities);
  const [businessName, setBusinessName] = useState('');
  const [country, setCountry] = useState(() => initialSignupCountry(postSignup ? postSignup.country : tryResolveDeviceCountryCode()));
  const [street, setStreet] = useState('');
  const [region, setRegion] = useState('');
  const [city, setCity] = useState('');
  const [postalCode, setPostalCode] = useState('');
  const [coordinates, setCoordinates] = useState<{ latitude: number; longitude: number } | null>(null);
  const [addressReset, setAddressReset] = useState(0);
  const [locationNotice, setLocationNotice] = useState<string | null>(null);
  const [resolvingLocation, setResolvingLocation] = useState(false);
  const addressRevision = useRef(0);
  const { detect: detectLocation } = useAddressFromCurrentLocation(true);
  const [supportedCountries, setSupportedCountries] = useState<SupportedCountry[]>([]);
  const addressCopy = signupAddressCopy(Boolean(isFr));
  const [agentFocus, setAgentFocus] = useState<MobileAgentFocus>('both');
  const [referralCode, setReferralCode] = useState(postSignup?.referralCode ?? '');
  const [referralOpen, setReferralOpen] = useState(false);
  const [countryError, setCountryError] = useState(false);
  const [draftId, setDraftId] = useState<string | undefined>(undefined);
  const latestDraftId = useRef<string | undefined>(undefined);
  const [nameError, setNameError] = useState(false);
  const [addressError, setAddressError] = useState<string | null>(null);


  const hidePostal = hideSignupPostalCode(
    country,
    supportedCountries.find((c) => c.code?.toUpperCase() === country?.toUpperCase())
  );
  const savedPostalCode = hidePostal ? undefined : postalCode.trim() || undefined;

  useEffect(() => {
    if (!seller || stage !== 'storeAddress') return;
    let active = true;
    void getSupportedCountries()
      .then((list) => {
        if (active) setSupportedCountries(list);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [seller, stage]);

  useEffect(() => {
    addressRevision.current += 1;
    setResolvingLocation(false);
    return () => {
      addressRevision.current += 1;
    };
  }, [stage]);

  const invalidateAddressLookup = () => {
    addressRevision.current += 1;
    setResolvingLocation(false);
  };

  const editAddress = (setter: (value: string) => void, value: string) => {
    if (setter !== setStreet) setAddressReset((n) => n + 1);
    invalidateAddressLookup();
    setter(value);
    setCoordinates(null);
    setLocationNotice(null);
    if (addressError) setAddressError(null);
  };

  const handleSelectedPlace = async (result: GeocodeApiResult) => {
    const revision = ++addressRevision.current;
    setResolvingLocation(false);
    if (result.country_code && country && result.country_code.toUpperCase() !== country.toUpperCase()) {
      setLocationNotice(addressCopy.countryMismatch);
      return;
    }
    let aligned: { state: string; city: string };
    try {
      aligned = await alignGeocodeToCscFields(result);
    } catch {
      aligned = { state: result.state || '', city: result.city || '' };
    }
    if (revision !== addressRevision.current) return;
    setStreet((result.address_line_1 || result.formatted_address || street).slice(0, 255));
    setRegion((aligned.state || '').slice(0, 120));
    setCity((aligned.city || '').slice(0, 120));
    setPostalCode((result.postal_code || '').slice(0, 32));
    setCoordinates(
      typeof result.latitude === 'number' && typeof result.longitude === 'number'
        ? { latitude: result.latitude, longitude: result.longitude }
        : null
    );
    setAddressError(null);
    setLocationNotice(null);
  };

  const handleUseCurrentLocation = async () => {
    const revision = ++addressRevision.current;
    setAddressReset((n) => n + 1);
    setLocationNotice(null);
    setResolvingLocation(true);
    try {
      const res = await detectLocation();
      if (revision !== addressRevision.current) return;
      if (res.status === 'success' && res.value) {
        const detected = res.value;
        if (detected.country && country && detected.country.toUpperCase() !== country.toUpperCase()) {
          setLocationNotice(addressCopy.countryMismatch);
          return;
        }
        setStreet(detected.address_line_1.slice(0, 255));
        setRegion(detected.state.slice(0, 120));
        setCity(detected.city.slice(0, 120));
        setPostalCode(detected.postal_code.slice(0, 32));
        setCoordinates(
          typeof detected.latitude === 'number' && typeof detected.longitude === 'number'
            ? { latitude: detected.latitude, longitude: detected.longitude }
            : null
        );
        setAddressError(null);
        return;
      }
      setLocationNotice(res.status === 'denied' ? addressCopy.denied : addressCopy.failed);
    } catch {
      if (revision === addressRevision.current) setLocationNotice(addressCopy.failed);
    } finally {
      if (revision === addressRevision.current) setResolvingLocation(false);
    }
  };
  const [completing, setCompleting] = useState(false);
  const [completionError, setCompletionError] = useState<string | null>(null);
  const completingRef = useRef(false);
  const isPostSignup = Boolean(postSignup);

  const syncDraftNow = useCallback(
    async (overrideAcceptedTerms?: boolean): Promise<string | undefined> => {
      if (isPostSignup || !country) return undefined;
      const terms = overrideAcceptedTerms ?? false;
      const storeLocation =
        seller && street.trim() && city.trim() && region.trim()
          ? {
              street: street.trim(),
              city: city.trim(),
              region: region.trim(),
              postal_code: savedPostalCode,
              ...(coordinates ?? {}),
            }
          : undefined;
      const currentDraftId = latestDraftId.current ?? draftId;
      const localDraft = {
        role,
        activities,
        businessName: businessName.trim(),
        referralCode: referralCode.trim(),
        country,
        storeLocation: storeLocation ?? null,
        agentFocus: agent ? agentFocus : undefined,
        acceptedTerms: terms,
      };
      void saveMobilePresignupDraft({ ...localDraft, draftId: currentDraftId }).catch(() => {});
      try {
        const res = await saveServerSignupDraftMobile({
          draftId: currentDraftId,
          persona: role,
          country,
          language: isFr ? 'fr' : 'en',
          activities: seller && activities.length > 0 ? activities : undefined,
          businessName: seller && businessName.trim() ? businessName.trim() : undefined,
          storeLocation,
          agentFocus: agent && agentFocus ? agentFocus : undefined,
          referralCode: referralCode.trim() || undefined,
          acceptedTerms: terms,
        });
        if (res.draftId && res.draftId !== draftId) setDraftId(res.draftId);
        if (res.draftId) latestDraftId.current = res.draftId;
        // Persist the server id so a later manual sign-in can offer to add this business.
        await saveMobilePresignupDraft({
          ...localDraft,
          draftId: res.draftId || currentDraftId,
        }).catch(() => {});
        return res.draftId;
      } catch {
        return currentDraftId;
      }
    },
    [
      isPostSignup,
      activities,
      agent,
      agentFocus,
      businessName,
      city,
      coordinates,
      country,
      draftId,
      isFr,
      savedPostalCode,
      referralCode,
      region,
      role,
      seller,
      street,
    ]
  );

  const goBack = useCallback(() => {
    if (completingRef.current) return;
    if (stage === 'account') {
      if (seller) return setStage('storeAddress');
      if (agent) return setStage('agentFocus');
      return onBackToChooser();
    }
    if (stage === 'storeAddress') return setStage('businessName');
    if (stage === 'businessName') return setStage('activities');
    return onBackToChooser();
  }, [agent, onBackToChooser, seller, stage]);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      goBack();
      return true;
    });
    return () => sub.remove();
  }, [goBack]);

  const syncDraft = useCallback(
    (overrideAcceptedTerms?: boolean) =>
      trackMobilePresignupSync(syncDraftNow(overrideAcceptedTerms)),
    [syncDraftNow]
  );

  const completePostSignup = async () => {
    if (!postSignup || completingRef.current || (role !== 'business' && role !== 'agent')) return;
    completingRef.current = true;
    setCompleting(true);
    setCompletionError(null);
    try {
      await postSignup.onComplete({
        role,
        country,
        activities,
        businessName: businessName.trim(),
        referralCode: referralCode.trim(),
        agentFocus: agent && agentFocus ? agentFocus : undefined,
        storeLocation: seller
          ? {
              street: street.trim(),
              city: city.trim(),
              region: region.trim(),
              postal_code: savedPostalCode,
              ...(coordinates ?? {}),
            }
          : undefined,
      });
    } catch {
      setCompletionError(socialSignupCopy(i18n?.language).roleFailed);
    } finally {
      completingRef.current = false;
      setCompleting(false);
    }
  };

  const toggle = (id: BusinessActivity) => {
    setActivities((prev) => {
      const next = prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id];
      return ORDER.filter((x) => next.includes(x));
    });
  };

  const progress = isPostSignup
    ? seller
      ? {
          step: stage === 'activities' ? 1 : stage === 'businessName' ? 2 : 3,
          total: 3,
        }
      : { step: 1, total: 1 }
    : seller
    ? {
        step:
          stage === 'activities'
            ? 2
            : stage === 'businessName'
              ? 3
              : stage === 'storeAddress'
                ? 4
                : 5,
        total: 5,
      }
    : agent
      ? { step: stage === 'agentFocus' ? 2 : 3, total: 3 }
      : { step: 2, total: 2 };

  const titleStyle = {
    fontSize: typography.h1.fontSize,
    lineHeight: typography.h1.lineHeight,
    fontWeight: '700' as const,
    color: colors.text.primary,
    marginBottom: spacing.xs,
  };

  const activityCards: Array<{ id: BusinessActivity; icon: string; title: string; sub: string }> = [
    {
      id: 'store',
      icon: 'storefront-outline',
      title: t('presignup.actStore', 'Store items'),
      sub: t('presignup.actStoreSub', 'Products, fashion, electronics, groceries'),
    },
    {
      id: 'restaurant',
      icon: 'silverware-fork-knife',
      title: t('presignup.actRestaurant', 'Restaurant or meals'),
      sub: t('presignup.actRestaurantSub', 'Prepared food and takeaway'),
    },
    {
      id: 'rentals',
      icon: 'key-outline',
      title: t('presignup.actRentals', 'Item rentals'),
      sub: t('presignup.actRentalsSub', 'Cars, equipment, event gear'),
    },
  ];

  const agentFocusCards: Array<{ id: Exclude<MobileAgentFocus, ''>; icon: string; title: string; sub: string }> = [
    {
      id: 'delivery',
      icon: 'moped-outline',
      title: t('presignup.agentDeliveries', 'Deliver orders'),
      sub: t('presignup.agentDeliveriesSub', 'Pick up and deliver packages in your area'),
    },
    {
      id: 'commercial',
      icon: 'storefront-outline',
      title: t('presignup.agentReferrals', 'Refer businesses'),
      sub: t('presignup.agentReferralsSub', 'Bring stores onto Rendasua and earn on sales'),
    },
    {
      id: 'both',
      icon: 'truck-delivery-outline',
      title: t('presignup.agentBoth', 'Both'),
      sub: t('presignup.agentBothSub', 'Deliver orders and refer businesses'),
    },
  ];

  const countryPicker = (
    <View>
      <SignupCountryPicker
        value={country}
        onChange={(code) => {
          if (code !== country) {
            invalidateAddressLookup();
            setCoordinates(null);
            setLocationNotice(null);
          }
          setCountry(code);
          setCountryError(false);
        }}
        disabled={completing}
        error={countryError}
      />
      {countryError ? (
        <Text accessibilityRole="alert" style={styles.errorText}>
          {isFr ? 'Sélectionnez votre pays pour continuer.' : 'Select your country to continue.'}
        </Text>
      ) : null}
    </View>
  );

  const referralDisclosure = (
    <View style={{ marginTop: 14 }}>
      {referralOpen ? (
        <TextInput
          value={referralCode}
          onChangeText={(v) => setReferralCode(v.toUpperCase().slice(0, 6))}
          placeholder={t('presignup.referralLabel', 'Referral code (optional)')}
          placeholderTextColor={colors.text.secondary}
          autoCapitalize="characters"
          maxLength={6}
          style={[
            styles.input,
            { backgroundColor: colors.surface, borderColor: colors.divider, color: colors.text.primary },
          ]}
        />
      ) : (
        <Pressable onPress={() => setReferralOpen(true)}>
          <Text style={{ color: colors.primary.main, fontWeight: '600' }}>
            {t('presignup.haveReferral', 'Have a referral code?')}
          </Text>
        </Pressable>
      )}
    </View>
  );

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: colors.pageBackground }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <View
        style={{
          paddingTop: insets.top + spacing.sm,
          paddingHorizontal: spacing.md,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
        }}
      >
        <Pressable onPress={goBack} accessibilityLabel={t('common.back', 'Back')} style={{ padding: 8 }}>
          <Icon source="arrow-left" size={24} color={colors.text.primary} />
        </Pressable>
        <Text style={{ color: colors.text.secondary, fontWeight: '600' }}>
          {t('presignup.stepOf', 'Step {{current}} of {{total}}', { current: progress.step, total: progress.total })}
        </Text>
      </View>

      <ScrollView
        contentContainerStyle={{ paddingHorizontal: spacing.lg, paddingBottom: insets.bottom + spacing.xl }}
        keyboardShouldPersistTaps="handled"
      >
        {stage === 'activities' && (
          <View testID="presignup-activities">
            <Text accessibilityRole="header" style={titleStyle}>
              {t('presignup.activitiesTitle', 'What do you offer?')}
            </Text>
            <Text style={[styles.subtitle, { color: colors.text.secondary }]}>
              {t('presignup.activitiesSubtitle', 'You can choose more than one.')}
            </Text>
            {activityCards.map((c) => {
              const on = activities.includes(c.id);
              return (
                <Pressable
                  key={c.id}
                  onPress={() => toggle(c.id)}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: on }}
                  testID={'presignup-activity-' + c.id}
                  style={[
                    styles.card,
                    {
                      backgroundColor: colors.surface,
                      borderColor: on ? colors.primary.main : colors.divider,
                      borderWidth: on ? 2 : 1,
                    },
                  ]}
                >
                  <View style={[styles.iconBox, { backgroundColor: colors.primary.main }]}>
                    <Icon source={c.icon} size={28} color="#fff" />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.cardTitle, { color: colors.text.primary }]}>{c.title}</Text>
                    <Text style={{ color: colors.text.secondary }}>{c.sub}</Text>
                  </View>
                  <Icon
                    source={on ? 'checkbox-marked' : 'checkbox-blank-outline'}
                    size={26}
                    color={on ? colors.primary.main : colors.text.secondary}
                  />
                </Pressable>
              );
            })}
            <Text style={[styles.note, { color: colors.text.secondary }]}>
              {t('presignup.oneAccount', 'One account for all the activities you choose.')}
            </Text>
            <Button
              mode="contained"
              disabled={activities.length === 0}
              onPress={() => setStage('businessName')}
              style={styles.cta}
              testID="presignup-activities-continue"
            >
              {t('presignup.continue', 'Continue')}
            </Button>
          </View>
        )}

        {stage === 'businessName' && (
          <View testID="presignup-business-name-step">
            <Text accessibilityRole="header" style={titleStyle}>
              {t('presignup.nameTitle', 'What is your business name?')}
            </Text>
            <Text style={[styles.subtitle, { color: colors.text.secondary }]}>
              {t('presignup.nameHelper', 'This is the name your customers will see.')}
            </Text>
            <TextInput
              value={businessName}
              onChangeText={(v) => {
                setBusinessName(v);
                if (nameError) setNameError(false);
              }}
              placeholder={t('presignup.nameLabel', 'Business name')}
              placeholderTextColor={colors.text.secondary}
              maxLength={120}
              autoFocus
              testID="presignup-business-name-input"
              style={[
                styles.input,
                {
                  backgroundColor: colors.surface,
                  borderColor: nameError ? '#DC2626' : colors.divider,
                  color: colors.text.primary,
                },
              ]}
            />
            {nameError ? (
              <Text style={styles.errorText}>
                {t('presignup.nameRequired', 'Enter your business name.')}
              </Text>
            ) : null}
            {countryPicker}
            <Button
              mode="contained"
              onPress={() => {
                if (!businessName.trim()) {
                  setNameError(true);
                  return;
                }
                if (!country) {
                  setCountryError(true);
                  return;
                }
                void syncDraft();
                setStage('storeAddress');
              }}
              style={styles.cta}
              testID="presignup-name-continue"
            >
              {t('presignup.continue', 'Continue')}
            </Button>
          </View>
        )}

        {stage === 'storeAddress' && (
          <View testID="presignup-store-address-step">
            <Text accessibilityRole="header" style={titleStyle}>
              {t('presignup.addressTitle', 'Where is your store?')}
            </Text>
            <Text style={[styles.subtitle, { color: colors.text.secondary }]}>
              {t('presignup.addressHelper', 'Used for pickup and showing nearby customers.')}
            </Text>
            {addressError ? <Text style={styles.errorText}>{addressError}</Text> : null}
            <View style={{ marginBottom: 10 }}>
              <AddressAutocompleteInput
                label={t('presignup.addressStreet', 'Street address')}
                value={street}
                country={country}
                disabled={completing}
                appearance="presignup"
                anonymous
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
              disabled={completing || resolvingLocation}
              style={{ marginBottom: 10, borderRadius: 12 }}
              testID="presignup-use-current-location"
            >
              {t('addresses.capture.autoDetectBtn', 'Use my current location')}
            </Button>
            {locationNotice ? (
              <Text
                accessibilityLiveRegion="polite"
                style={{ color: colors.text.secondary, marginBottom: 10 }}
                testID="presignup-location-notice"
              >
                {locationNotice}
              </Text>
            ) : null}
            <TextInput
              value={region}
              onChangeText={(v) => editAddress(setRegion, v)}
              placeholder={t('presignup.addressRegion', 'Region / Province')}
              placeholderTextColor={colors.text.secondary}
              style={[
                styles.input,
                { backgroundColor: colors.surface, borderColor: colors.divider, color: colors.text.primary, marginBottom: 10 },
              ]}
            />
            <TextInput
              value={city}
              onChangeText={(v) => editAddress(setCity, v)}
              placeholder={t('presignup.addressCity', 'City')}
              placeholderTextColor={colors.text.secondary}
              style={[
                styles.input,
                { backgroundColor: colors.surface, borderColor: colors.divider, color: colors.text.primary, marginBottom: 10 },
              ]}
            />
            {!hidePostal && (
              <TextInput
                value={postalCode}
                onChangeText={(v) => {
                  invalidateAddressLookup();
                  setAddressReset((n) => n + 1);
                  setPostalCode(v);
                }}
                placeholder={t('addresses.postalCodeOptional', 'Postal code (optional)')}
                autoCapitalize="characters"
              autoComplete="postal-code"
              maxLength={32}
                placeholderTextColor={colors.text.secondary}
                style={[
                  styles.input,
                  { backgroundColor: colors.surface, borderColor: colors.divider, color: colors.text.primary, marginBottom: 10 },
                ]}
              />
            )}
            {referralDisclosure}
            {completionError ? (
              <Text accessibilityRole="alert" style={styles.errorText}>
                {completionError}
              </Text>
            ) : null}
            <Button
              mode="contained"
              loading={completing}
              disabled={completing}
              onPress={() => {
                if (!street.trim() || !region.trim() || !city.trim()) {
                  setAddressError(
                    t('presignup.addressIncomplete', 'Enter your street address, region and city.')
                  );
                  return;
                }
                invalidateAddressLookup();
                setAddressReset((n) => n + 1);
                setAddressError(null);
                if (postSignup) {
                  void completePostSignup();
                  return;
                }
                void syncDraft();
                setStage('account');
              }}
              style={styles.cta}
              testID="presignup-address-continue"
            >
              {postSignup ? socialSignupCopy(i18n?.language).finish : t('presignup.continue', 'Continue')}
            </Button>
          </View>
        )}

        {stage === 'agentFocus' && (
          <View testID="presignup-agent-focus-step">
            <Text accessibilityRole="header" style={titleStyle}>
              {t('presignup.agentFocusTitle', 'How do you want to earn?')}
            </Text>
            <Text style={[styles.subtitle, { color: colors.text.secondary }]}>
              {t('presignup.agentFocusSubtitle', 'You can change this anytime.')}
            </Text>
            {agentFocusCards.map((opt) => {
              const on = agentFocus === opt.id;
              return (
                <Pressable
                  key={opt.id}
                  onPress={() => setAgentFocus(opt.id)}
                  style={[
                    styles.card,
                    {
                      backgroundColor: colors.surface,
                      borderColor: on ? colors.primary.main : colors.divider,
                      borderWidth: on ? 2 : 1,
                    },
                  ]}
                >
                  <View style={[styles.iconBox, { backgroundColor: colors.primary.main }]}>
                    <Icon source={opt.icon} size={26} color="#fff" />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.cardTitle, { color: colors.text.primary }]}>{opt.title}</Text>
                    <Text style={{ color: colors.text.secondary }}>{opt.sub}</Text>
                  </View>
                </Pressable>
              );
            })}
            {countryPicker}
            {referralDisclosure}
            {completionError ? (
              <Text accessibilityRole="alert" style={styles.errorText}>
                {completionError}
              </Text>
            ) : null}
            <Button
              mode="contained"
              loading={completing}
              disabled={completing}
              onPress={() => {
                if (!country) {
                  setCountryError(true);
                  return;
                }
                if (postSignup) {
                  void completePostSignup();
                  return;
                }
                void syncDraft();
                setStage('account');
              }}
              style={styles.cta}
            >
              {postSignup ? socialSignupCopy(i18n?.language).finish : t('presignup.continue', 'Continue')}
            </Button>
          </View>
        )}

        {stage === 'account' && (
          <View testID="presignup-account-step">
            <Text accessibilityRole="header" style={titleStyle}>
              {t('presignup.accountTitle', 'Create your account')}
            </Text>
            <Text style={[styles.subtitle, { color: colors.text.secondary }]}>
              {t('presignup.accountSubtitle', 'Choose the easiest way for you.')}
            </Text>

            {!seller && !agent && countryPicker}

            <MobileSocialAuthButtons
              surface="signup"
              intent={intentForPresignup(role, activities)}
              businessActivities={seller ? activities : undefined}
              referralCode={referralCode.trim() || undefined}
              draftId={draftId}
              presignup={{
                role,
                activities,
                businessName: businessName.trim(),
                referralCode: referralCode.trim(),
              }}
              onCancel={() => onLogin()}
              onBeforeStart={async () => {
                if (!country) {
                  setCountryError(true);
                  return null;
                }
                const id = await syncDraft(true);
                return id ?? '';
              }}
            />

            <Button
              mode="outlined"
              icon="email-outline"
              onPress={async () => {
                if (!country) {
                  setCountryError(true);
                  return;
                }
                await syncDraft(true);
                onEmailPhone({
                  role,
                  activities,
                  businessName: businessName.trim(),
                  referralCode: referralCode.trim(),
                });
              }}
              style={{ marginTop: 10 }}
              testID="presignup-email-phone"
            >
              {t('presignup.emailPhone', 'Continue with email or phone')}
            </Button>

            <SignupConsentNotice />

            {!seller && !agent && referralDisclosure}

            <Pressable onPress={onLogin} style={{ marginTop: 24, alignItems: 'center' }}>
              <Text style={{ color: colors.text.secondary }}>
                {t('presignup.haveAccount', 'Already have an account?')}{' '}
                <Text style={{ color: colors.primary.main, fontWeight: '700' }}>
                  {t('presignup.logIn', 'Log in')}
                </Text>
              </Text>
            </Pressable>
          </View>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  subtitle: { fontSize: 15, marginBottom: 20 },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    padding: 16,
    borderRadius: 16,
    marginBottom: 12,
  },
  iconBox: {
    width: 48,
    height: 48,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardTitle: { fontSize: 17, fontWeight: '700' },
  note: { textAlign: 'center', marginTop: 8, marginBottom: 16 },
  cta: { marginTop: 16, borderRadius: 12 },
  input: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 16,
  },
  chip: {
    borderWidth: 1,
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingVertical: 8,
    marginRight: 8,
  },
  termsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 14,
  },
  errorText: { color: '#DC2626', marginTop: 6, marginBottom: 8, fontWeight: '600' },
});

export function PreSignupFlowScreen(props: Props) {
  return (
    <SignupErrorBoundary onBack={props.onBackToChooser}>
      <PreSignupFlowContent {...props} />
    </SignupErrorBoundary>
  );
}

export default PreSignupFlowScreen;
