import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { observer } from 'mobx-react-lite';
import { Banner, Button, SegmentedButtons, Text, TextInput } from 'react-native-paper';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useTheme } from '@/contexts/ThemeContext';
import { useStore } from '@/stores/RootStore';
import { navigateAfterPersonaEnrolled } from '@/utils/navigateAfterPersonaEnrolled';
import { ReferralCodeEntryButton } from '@/components/signup/ReferralCodeEntryButton';
import {
  type AgentReferralLookupResult,
  useAgentReferralLookup,
} from '@/hooks/useAgentReferralLookup';
import { useAddresses } from '@/hooks/useAddresses';
import { useCompleteAddressPrompt } from '@/hooks/useCompleteAddressPrompt';
import { useProfileMe } from '@/hooks/useProfileMe';
import { useMarketBusinessPricing } from '@/hooks/useMarketBusinessPricing';
import {
  isAddressComplete,
  pickPrimaryOrFirstAddress,
} from '@/utils/addressCompleteness';
import { getDeviceDefaultCountryCode } from '@/utils/deviceDefaultCountry';
import {
  NEW_LOCATION_COMMISSION_PRICING_MODE,
  type CommissionPricingMode,
} from '@/utils/buyerPrice';
import type { OperatingHours } from '@/utils/operatingHours';
import {
  canSubmitWorkingHours,
  currencyForCountryCode,
  PRESET_MON_SAT_HOURS,
  type SignupWorkingHoursMode,
} from '@/utils/locationSetupHelpers';
import { buildEnrollBusinessPersonaPayload } from '@/utils/enrollBusinessPersonaPayload';
import type { EnrollStackParamList } from '@/navigation/types';
import {
  enrollCtaDefault,
  enrollCtaKey,
  enrollTitleDefault,
  enrollTitleKey,
} from '@/components/enroll/personaEnrollUi';
import { AgentFocusStep } from '@/components/signup/steps/AgentFocusStep';
import { ProgressTrail } from '@/components/common/ProgressTrail';
import { RestaurantSetupStep } from '@/components/business/location-setup/RestaurantSetupStep';
import { CommissionModelSetupStep } from '@/components/business/location-setup/CommissionModelSetupStep';
import { WorkingHoursSetupStep } from '@/components/business/location-setup/WorkingHoursSetupStep';
import type { AgentFocus } from '@/types/agentFocus';

type Props = NativeStackScreenProps<EnrollStackParamList, 'EnrollPersonaSetup'>;

type BusinessEnrollStep =
  | 'details'
  | 'restaurant'
  | 'commissionModel'
  | 'workingHours';

const BUSINESS_ENROLL_STEPS: BusinessEnrollStep[] = [
  'details',
  'restaurant',
  'commissionModel',
  'workingHours',
];

function EnrollPersonaSetupScreenBase({ navigation, route }: Props) {
  const { targetPersona } = route.params;
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const { colors, spacing } = useTheme();
  const { persona, ftue } = useStore();
  const { me } = useProfileMe();

  const [businessStep, setBusinessStep] = useState<BusinessEnrollStep>('details');
  const [businessName, setBusinessName] = useState('');
  const [mainInterest, setMainInterest] = useState<'sell_items' | 'rent_items' | 'both'>('sell_items');
  const [isRestaurant, setIsRestaurant] = useState<boolean | null>(null);
  const [commissionPricingMode, setCommissionPricingMode] =
    useState<CommissionPricingMode>(
      NEW_LOCATION_COMMISSION_PRICING_MODE
    );
  const [workingHoursMode, setWorkingHoursMode] =
    useState<SignupWorkingHoursMode>('mon_sat');
  const [customHours, setCustomHours] = useState<OperatingHours>(PRESET_MON_SAT_HOURS);

  const [agentFocus, setAgentFocus] = useState<AgentFocus | ''>('');
  const [referralAgentCode, setReferralAgentCode] = useState('');
  const [verifiedReferral, setVerifiedReferral] =
    useState<AgentReferralLookupResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [checkingAddress, setCheckingAddress] = useState(false);

  const { result: referralLookup, loading: referralLookupLoading, error: referralLookupError } =
    useAgentReferralLookup(referralAgentCode);
  const effectiveReferralLookup =
    referralLookup ??
    (referralLookupLoading &&
    verifiedReferral &&
    verifiedReferral.agentCode.toUpperCase() ===
      referralAgentCode.trim().toUpperCase()
      ? verifiedReferral
      : null);
  const { addresses, refetch: refetchAddresses } = useAddresses();
  const { openPrompt, Prompt: CompleteAddressPromptEl } = useCompleteAddressPrompt();

  const userCountry = useMemo(() => {
    const primaryAddr = pickPrimaryOrFirstAddress(addresses);
    return primaryAddr?.country || getDeviceDefaultCountryCode();
  }, [addresses]);

  const marketPricing = useMarketBusinessPricing(
    userCountry,
    targetPersona === 'business'
  );
  const currency = useMemo(
    () => currencyForCountryCode(userCountry, me?.currency),
    [userCountry, me?.currency]
  );

  const loading = persona.enrollingPersona === targetPersona || checkingAddress;
  const businessStepIndex = BUSINESS_ENROLL_STEPS.indexOf(businessStep);
  const isBusinessFinalStep =
    targetPersona === 'business' && businessStep === 'workingHours';

  const hoursValid = canSubmitWorkingHours(
    workingHoursMode,
    customHours,
    null,
    isRestaurant === true
  );

  const canSubmit = useMemo(() => {
    if (targetPersona === 'agent') return Boolean(agentFocus);
    if (targetPersona === 'business') {
      if (businessStep === 'details') return businessName.trim().length > 0;
      if (businessStep === 'restaurant') return isRestaurant !== null;
      if (businessStep === 'commissionModel') return true;
      return isRestaurant !== null && hoursValid;
    }
    return false;
  }, [agentFocus, businessName, businessStep, hoursValid, isRestaurant, targetPersona]);

  const validateReferral = useCallback((): string | null => {
    const trimmed = referralAgentCode.trim();
    if (!trimmed) return null;
    if (trimmed.length !== 6) {
      return t('referrals.invalidCodeLength', 'Referral code must be 6 characters.');
    }
    if (referralLookupLoading && !effectiveReferralLookup) {
      return t('agent.referrals.lookupLoading', 'Looking up agent...');
    }
    if (
      !effectiveReferralLookup ||
      (referralLookupError && !effectiveReferralLookup) ||
      effectiveReferralLookup.agentCode !== trimmed.toUpperCase()
    ) {
      return t('agent.referrals.lookupError', 'No agent found for this code');
    }
    return null;
  }, [
    effectiveReferralLookup,
    referralAgentCode,
    referralLookupError,
    referralLookupLoading,
    t,
  ]);

  const enrollAndSucceed = useCallback(
    async (opts?: { skipWorkingHours?: boolean }) => {
      const trimmedReferral = referralAgentCode.trim();
      const referralPayload = trimmedReferral
        ? { referral_agent_code: trimmedReferral.toUpperCase() }
        : {};
      if (targetPersona === 'agent') {
        await persona.enrollPersona('agent', {
          vehicle_type_id: 'other',
          agent_focus: agentFocus || 'both',
          ...referralPayload,
        });
      } else if (targetPersona === 'business') {
        const body = buildEnrollBusinessPersonaPayload({
          businessName,
          mainInterest,
          referralAgentCode,
          isRestaurant: isRestaurant === true,
          commissionPricingMode,
          workingHoursMode,
          customHours,
          skipWorkingHours: opts?.skipWorkingHours === true,
        });
        await persona.enrollPersona('business', body);
      }
      navigateAfterPersonaEnrolled(navigation, targetPersona, (p) =>
        ftue.shouldShowRoleIntro(p)
      );
    },
    [
      agentFocus,
      businessName,
      commissionPricingMode,
      customHours,
      ftue,
      isRestaurant,
      mainInterest,
      navigation,
      persona,
      referralAgentCode,
      targetPersona,
      workingHoursMode,
    ]
  );

  const handleSubmit = useCallback(
    async (opts?: { skipWorkingHours?: boolean }) => {
      setError(null);
      const referralErr =
        targetPersona === 'business' || targetPersona === 'agent'
          ? validateReferral()
          : null;
      if (referralErr) {
        setError(referralErr);
        return;
      }

      try {
        if (targetPersona === 'business') {
          setCheckingAddress(true);
          const list = await refetchAddresses();
          const source = pickPrimaryOrFirstAddress(list ?? []);
          if (!isAddressComplete(source)) {
            setCheckingAddress(false);
            openPrompt({
              address: source,
              reason: 'enroll',
              onSaved: async () => {
                const refreshed = await refetchAddresses();
                const next = pickPrimaryOrFirstAddress(refreshed ?? []);
                if (!isAddressComplete(next)) {
                  setError(
                    t(
                      'addresses.completePrompt.saveError',
                      'Could not save address. Try again.'
                    )
                  );
                  return;
                }
                try {
                  await enrollAndSucceed(opts);
                } catch (e: unknown) {
                  const msg =
                    e instanceof Error
                      ? e.message
                      : t('enrollPersona.errors.generic', 'Could not add this role.');
                  setError(msg);
                }
              },
            });
            return;
          }
          setCheckingAddress(false);
        }
        await enrollAndSucceed(opts);
      } catch (e: unknown) {
        const msg =
          e instanceof Error
            ? e.message
            : t('enrollPersona.errors.generic', 'Could not add this role.');
        setError(msg);
        setCheckingAddress(false);
      }
    },
    [
      enrollAndSucceed,
      openPrompt,
      refetchAddresses,
      t,
      targetPersona,
      validateReferral,
    ]
  );

  const handleBusinessNext = useCallback(() => {
    setError(null);
    if (businessStep === 'details') {
      const referralErr = validateReferral();
      if (referralErr) {
        setError(referralErr);
        return;
      }
      if (!businessName.trim()) return;
      setBusinessStep('restaurant');
      return;
    }
    if (businessStep === 'restaurant') {
      if (isRestaurant === null) return;
      setBusinessStep('commissionModel');
      return;
    }
    if (businessStep === 'commissionModel') {
      setBusinessStep('workingHours');
    }
  }, [businessName, businessStep, isRestaurant, validateReferral]);

  const handleBackPress = useCallback(() => {
    setError(null);
    if (targetPersona === 'business' && businessStepIndex > 0) {
      setBusinessStep(BUSINESS_ENROLL_STEPS[businessStepIndex - 1]);
      return;
    }
    navigation.goBack();
  }, [businessStepIndex, navigation, targetPersona]);

  useEffect(() => {
    if (targetPersona === 'client') {
      navigation.replace('EnrollPersonaExplain', { targetPersona });
    }
  }, [navigation, targetPersona]);

  if (targetPersona === 'client') {
    return null;
  }

  const businessHeader = (() => {
    if (businessStep === 'restaurant') {
      return {
        title: t('locationSetup.restaurant.title', 'Is this location a restaurant?'),
        subtitle: t(
          'locationSetup.restaurant.subtitle',
          'Your answer determines your commission and where customers find you.'
        ),
      };
    }
    if (businessStep === 'commissionModel') {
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
    }
    if (businessStep === 'workingHours') {
      return {
        title: t('locationSetup.hours.title', 'What are your working hours?'),
        subtitle: t(
          'locationSetup.hours.subtitle',
          'Let customers know when they can visit or order from you.'
        ),
      };
    }
    return {
      title: t(enrollTitleKey(targetPersona), enrollTitleDefault(targetPersona)),
      subtitle: t(
        'enrollPersona.setup.subtitle',
        'A few details before we add this role to your account.'
      ),
    };
  })();

  const commissionPercent =
    isRestaurant === true
      ? marketPricing.restaurantCommissionPercent
      : marketPricing.itemCommissionPercent;

  return (
    <View
      style={[
        styles.root,
        { backgroundColor: colors.pageBackground, paddingBottom: insets.bottom + spacing.md },
      ]}
    >
      {targetPersona === 'business' ? (
        <View style={{ paddingHorizontal: spacing.md, paddingTop: spacing.sm }}>
          <ProgressTrail
            steps={BUSINESS_ENROLL_STEPS.length}
            current={businessStepIndex}
            accessibilityLabel={t(
              'auth.signupFlow.stepProgress',
              'Step {{current}} of {{total}}',
              { current: businessStepIndex + 1, total: BUSINESS_ENROLL_STEPS.length }
            )}
          />
        </View>
      ) : null}

      <ScrollView
        contentContainerStyle={[styles.scroll, { padding: spacing.md }]}
        keyboardShouldPersistTaps="handled"
      >
        <Text variant="headlineSmall" style={[styles.title, { color: colors.text.primary }]}>
          {targetPersona === 'business'
            ? businessHeader.title
            : t(enrollTitleKey(targetPersona), enrollTitleDefault(targetPersona))}
        </Text>
        <Text variant="bodyMedium" style={{ color: colors.text.secondary, marginBottom: spacing.md }}>
          {targetPersona === 'business'
            ? businessHeader.subtitle
            : t(
                'enrollPersona.setup.subtitle',
                'A few details before we add this role to your account.'
              )}
        </Text>

        {targetPersona === 'agent' ? (
          <>
            <Text variant="bodyMedium" style={{ color: colors.text.secondary, marginBottom: spacing.md }}>
              {t(
                'enrollPersona.agent.setupNote',
                'Tell us how you want to earn so we can tailor your agent home.'
              )}
            </Text>
            <AgentFocusStep
              value={agentFocus}
              onChange={setAgentFocus}
              disabled={loading}
            />
            <ReferralCodeEntryButton
              value={referralAgentCode}
              onChange={setReferralAgentCode}
              onVerifiedLookup={setVerifiedReferral}
              disabled={loading}
            />
          </>
        ) : null}

        {targetPersona === 'business' && businessStep === 'details' ? (
          <>
            <TextInput
              mode="outlined"
              label={t('enrollPersona.business.nameLabel', 'Business name')}
              value={businessName}
              onChangeText={setBusinessName}
              autoCapitalize="words"
              disabled={loading}
              style={{ marginBottom: spacing.md }}
            />
            <Text variant="labelLarge" style={{ color: colors.text.primary, marginBottom: 8 }}>
              {t('enrollPersona.business.focusLabel', 'What is your main focus?')}
            </Text>
            <SegmentedButtons
              value={mainInterest}
              onValueChange={(v) => setMainInterest(v as 'sell_items' | 'rent_items' | 'both')}
              buttons={[
                {
                  value: 'sell_items',
                  label: t('enrollPersona.business.focusSellShort', 'Sell'),
                  disabled: loading,
                },
                {
                  value: 'rent_items',
                  label: t('enrollPersona.business.focusRentShort', 'Rent'),
                  disabled: loading,
                },
                {
                  value: 'both',
                  label: t('enrollPersona.business.focusBoth', 'Both'),
                  disabled: loading,
                },
              ]}
              style={{ marginBottom: 8 }}
            />
            <ReferralCodeEntryButton
              value={referralAgentCode}
              onChange={setReferralAgentCode}
              onVerifiedLookup={setVerifiedReferral}
              disabled={loading}
            />
          </>
        ) : null}

        {targetPersona === 'business' && businessStep === 'restaurant' ? (
          <RestaurantSetupStep
            value={isRestaurant}
            onChange={setIsRestaurant}
            itemCommissionPercent={marketPricing.itemCommissionPercent}
            restaurantCommissionPercent={marketPricing.restaurantCommissionPercent}
            countryName={userCountry}
            disabled={loading}
          />
        ) : null}

        {targetPersona === 'business' && businessStep === 'commissionModel' ? (
          <CommissionModelSetupStep
            countryCode={userCountry}
            value={commissionPricingMode}
            onChange={setCommissionPricingMode}
            isRestaurant={isRestaurant === true}
            commissionPercent={commissionPercent}
            currency={currency}
            countryName={userCountry}
            onPressChangeRestaurant={() => setBusinessStep('restaurant')}
            disabled={loading}
          />
        ) : null}

        {targetPersona === 'business' && businessStep === 'workingHours' ? (
          <WorkingHoursSetupStep
            mode={workingHoursMode}
            onChangeMode={(mode) => {
              if (mode === 'primary') return;
              setWorkingHoursMode(mode);
            }}
            customHours={customHours}
            onChangeCustomHours={setCustomHours}
            isRestaurant={isRestaurant === true}
            disabled={loading}
          />
        ) : null}

        {error ? (
          <Banner visible icon="alert-circle-outline" style={{ marginTop: 12 }}>
            {error}
          </Banner>
        ) : null}
      </ScrollView>

      <View style={[styles.footer, { paddingHorizontal: spacing.md, borderTopColor: colors.divider }]}>
        {targetPersona === 'business' && !isBusinessFinalStep ? (
          <Button
            mode="contained"
            onPress={handleBusinessNext}
            disabled={loading || !canSubmit}
            testID="enroll-business-next-btn"
          >
            {t('common.next', 'Next')}
          </Button>
        ) : (
          <Button
            mode="contained"
            onPress={() => void handleSubmit()}
            loading={loading}
            disabled={loading || !canSubmit}
            testID="enroll-persona-submit-btn"
          >
            {t(enrollCtaKey(targetPersona), enrollCtaDefault(targetPersona))}
          </Button>
        )}
        {isBusinessFinalStep ? (
          <Button
            mode="outlined"
            onPress={() => void handleSubmit({ skipWorkingHours: true })}
            disabled={loading}
            style={{ marginTop: 8 }}
            testID="enroll-business-hours-set-later"
          >
            {t('locationSetup.hours.setLater', 'Set later')}
          </Button>
        ) : null}
        <Button mode="text" onPress={handleBackPress} disabled={loading} style={{ marginTop: 4 }}>
          {t('common.back', 'Back')}
        </Button>
      </View>
      {CompleteAddressPromptEl}
    </View>
  );
}

export const EnrollPersonaSetupScreen = observer(EnrollPersonaSetupScreenBase);

const styles = StyleSheet.create({
  root: { flex: 1 },
  scroll: { paddingBottom: 32 },
  title: { fontWeight: '700', marginBottom: 4 },
  footer: { paddingTop: 12, borderTopWidth: StyleSheet.hairlineWidth },
});
