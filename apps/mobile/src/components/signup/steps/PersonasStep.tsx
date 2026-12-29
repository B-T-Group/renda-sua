import React, { useEffect, useState } from 'react';
import {
  LayoutAnimation,
  Platform,
  Pressable,
  StyleSheet,
  UIManager,
  View,
} from 'react-native';
import { useTranslation } from 'react-i18next';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { ActivityIndicator, HelperText, Text, TextInput } from 'react-native-paper';
import { useTheme } from '../../../contexts/ThemeContext';
import { PERSONA_ACCENT } from '../../../constants/personaTheme';
import type { SignupStartPersona } from '../../../services/publicAuthApi';
import {
  useAgentReferralLookup,
  type AgentReferralLookupResult,
} from '@/hooks/useAgentReferralLookup';
import { useKeyboardFieldNavigation } from '../../../hooks/useKeyboardFieldNavigation';

if (
  Platform.OS === 'android' &&
  UIManager.setLayoutAnimationEnabledExperimental
) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

type PersonaOption = SignupStartPersona;

const PERSONA_ICONS: Record<
  PersonaOption,
  React.ComponentProps<typeof MaterialCommunityIcons>['name']
> = {
  client: 'account-circle-outline',
  agent: 'bike-fast',
  business: 'store-outline',
};

const PERSONA_OPTIONS: PersonaOption[] = ['client', 'agent', 'business'];

const TAGLINE_DEFAULTS: Record<PersonaOption, string> = {
  client: 'Shop nearby · track every order',
  agent: 'Deliver on your schedule · get paid',
  business: 'List products · manage orders',
};

export interface PersonasStepProps {
  personas: SignupStartPersona[];
  businessName: string;
  /** Optional business website (business persona). */
  businessWebsite?: string;
  businessWebsiteError?: string | null;
  referralAgentCode: string;
  disabled?: boolean;
  onTogglePersona: (p: SignupStartPersona) => void;
  onChangeBusinessName: (v: string) => void;
  onChangeBusinessWebsite?: (v: string) => void;
  onChangeReferralAgentCode: (v: string) => void;
  onVerifiedReferralLookup?: (result: AgentReferralLookupResult | null) => void;
}

function personaTitleKey(p: PersonaOption): string {
  if (p === 'client') return 'persona.clientTitle';
  if (p === 'agent') return 'persona.agentTitle';
  return 'persona.businessTitle';
}

function personaTaglineKey(p: PersonaOption): string {
  return `signup.benefits.${p}.tagline`;
}

export function PersonasStep({
  personas,
  businessName,
  businessWebsite = '',
  businessWebsiteError,
  referralAgentCode,
  disabled,
  onTogglePersona,
  onChangeBusinessName,
  onChangeBusinessWebsite,
  onChangeReferralAgentCode,
  onVerifiedReferralLookup,
}: PersonasStepProps) {
  const { t } = useTranslation();
  const { colors, borderRadius, spacing } = useTheme();
  const selectedPersona = personas[0] ?? null;
  const hasBusiness = selectedPersona === 'business';
  const [referralExpanded, setReferralExpanded] = useState(
    () => referralAgentCode.trim().length > 0
  );

  const keyboard = useKeyboardFieldNavigation([
    { name: 'businessName', available: hasBusiness },
    { name: 'businessWebsite', available: hasBusiness },
    { name: 'referralCode', available: referralExpanded },
  ]);

  const trimmedCode = referralAgentCode.trim().toUpperCase();
  const {
    result: lookupResult,
    loading: lookupLoading,
    error: lookupError,
  } = useAgentReferralLookup(referralExpanded ? trimmedCode : '');

  const lookupMatches =
    trimmedCode.length === 6 &&
    lookupResult?.agentCode?.toUpperCase() === trimmedCode;

  useEffect(() => {
    if (!onVerifiedReferralLookup) return;
    if (lookupMatches && lookupResult) {
      onVerifiedReferralLookup(lookupResult);
    } else if (!trimmedCode) {
      onVerifiedReferralLookup(null);
    }
  }, [lookupMatches, lookupResult, onVerifiedReferralLookup, trimmedCode]);

  const titleDefaults: Record<PersonaOption, string> = {
    client: 'Client',
    agent: 'Agent',
    business: 'Business',
  };

  const selectPersona = (p: PersonaOption) => {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    onTogglePersona(p);
  };

  return (
    <View style={styles.wrap}>
      {PERSONA_OPTIONS.map((p) => {
        const selected = selectedPersona === p;
        const accent = PERSONA_ACCENT[p];
        const title = t(personaTitleKey(p), titleDefaults[p]);
        const tagline = t(personaTaglineKey(p), TAGLINE_DEFAULTS[p]);

        return (
          <Pressable
            key={p}
            onPress={() => selectPersona(p)}
            disabled={disabled}
            accessibilityRole="radio"
            accessibilityState={{ selected, disabled: !!disabled }}
            accessibilityLabel={title}
            style={({ pressed }) => [
              { opacity: pressed ? 0.92 : disabled ? 0.6 : 1 },
            ]}
          >
            <View
              style={[
                styles.card,
                {
                  borderRadius: borderRadius.lg,
                  borderColor: selected ? accent : colors.divider,
                  borderWidth: selected ? 2 : 1,
                  borderLeftWidth: 4,
                  borderLeftColor: accent,
                  backgroundColor: selected ? `${accent}14` : colors.surface,
                  paddingVertical: 12,
                  paddingHorizontal: spacing.md,
                },
              ]}
            >
              <View style={styles.cardRow}>
                <MaterialCommunityIcons
                  name={PERSONA_ICONS[p]}
                  size={26}
                  color={accent}
                />
                <View style={styles.cardTextCol}>
                  <Text
                    variant="titleSmall"
                    style={{ fontWeight: '700', color: colors.text.primary }}
                    numberOfLines={1}
                  >
                    {title}
                  </Text>
                  {/* Wrap instead of truncating: FR taglines are longer than EN. */}
                  <Text
                    variant="bodySmall"
                    style={[styles.cardTagline, { color: colors.text.secondary }]}
                  >
                    {tagline}
                  </Text>
                </View>
                <MaterialCommunityIcons
                  name={selected ? 'radiobox-marked' : 'radiobox-blank'}
                  size={24}
                  color={selected ? accent : colors.text.disabled}
                />
              </View>
            </View>
          </Pressable>
        );
      })}

      {hasBusiness ? (
        <TextInput
          {...keyboard('businessName')}
          mode="outlined"
          dense
          label={t('auth.signupFlow.businessName', 'Business name')}
          value={businessName}
          onChangeText={onChangeBusinessName}
          disabled={disabled}
          left={<TextInput.Icon icon="store-outline" />}
          style={styles.businessField}
        />
      ) : null}

      {hasBusiness && onChangeBusinessWebsite ? (
        <View>
          <TextInput
            {...keyboard('businessWebsite')}
            mode="outlined"
            dense
            label={t('auth.signupFlow.businessWebsite', 'Website (optional)')}
            placeholder="myremih.com"
            value={businessWebsite}
            onChangeText={onChangeBusinessWebsite}
            disabled={disabled}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
            maxLength={500}
            error={Boolean(businessWebsiteError)}
            left={<TextInput.Icon icon="web" />}
            style={styles.businessField}
            testID="signup-business-website"
          />
          <HelperText type={businessWebsiteError ? 'error' : 'info'} visible>
            {businessWebsiteError ??
              t(
                'auth.signupFlow.businessWebsiteHint',
                'Optional. Shoppers can see it in your store info. You can add it later.'
              )}
          </HelperText>
        </View>
      ) : null}

      {!referralExpanded ? (
        <Pressable
          onPress={() => setReferralExpanded(true)}
          disabled={disabled}
          accessibilityRole="button"
          style={styles.referralLink}
        >
          <Text
            variant="bodyMedium"
            style={{ color: colors.primary.main, fontWeight: '600' }}
          >
            {t('auth.signupFlow.haveReferralCode', 'Have a referral code?')}
          </Text>
        </Pressable>
      ) : (
        <View style={styles.referralBox}>
          <TextInput
            {...keyboard('referralCode')}
            mode="outlined"
            dense
            label={t('auth.signupFlow.referralCodeShort', 'Referral code (optional)')}
            value={referralAgentCode}
            onChangeText={(text) => onChangeReferralAgentCode(text.toUpperCase())}
            maxLength={6}
            autoCapitalize="characters"
            disabled={disabled}
            right={
              referralAgentCode.length > 0 ? (
                <TextInput.Icon
                  icon="close"
                  onPress={() => {
                    onChangeReferralAgentCode('');
                    onVerifiedReferralLookup?.(null);
                  }}
                />
              ) : undefined
            }
          />
          {trimmedCode.length === 6 && lookupLoading ? (
            <View style={styles.lookupRow}>
              <ActivityIndicator size="small" />
              <Text variant="bodySmall" style={{ color: colors.text.secondary }}>
                {t('agent.referrals.lookupLoading', 'Looking up referral code...')}
              </Text>
            </View>
          ) : null}
          {lookupMatches && !lookupLoading && lookupResult ? (
            <Text variant="bodySmall" style={{ color: colors.success.main }}>
              {t('agent.referrals.lookupSuccess', 'Referred by {{name}}', {
                name: lookupResult.firstName || lookupResult.fullName,
              })}
            </Text>
          ) : null}
          {trimmedCode.length === 6 && !lookupLoading && !lookupMatches && lookupError ? (
            <Text variant="bodySmall" style={{ color: colors.error.main }}>
              {t('agent.referrals.lookupError', 'No referrer found for this code')}
            </Text>
          ) : null}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 10 },
  card: {},
  cardRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  cardTextCol: { flex: 1, flexShrink: 1, minWidth: 0 },
  cardTagline: { marginTop: 2, lineHeight: 18, flexShrink: 1 },
  businessField: { marginTop: 2 },
  referralLink: {
    alignSelf: 'flex-start',
    paddingVertical: 6,
  },
  referralBox: {
    gap: 4,
    marginTop: 2,
  },
  lookupRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
});
