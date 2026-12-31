import React, { useEffect, useRef, useState } from 'react';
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
import { observer } from 'mobx-react-lite';
import { useStore } from '../../../stores/RootStore';
import { useTheme } from '../../../contexts/ThemeContext';
import SignupErrorBoundary from '../../../components/common/SignupErrorBoundary';
import type { AgentFocus } from '../../../types/agentFocus';
import { socialSignupCopy, type SocialSignupState } from '../../../utils/socialSignup';

const OPTIONS: Array<{ id: AgentFocus; icon: string; key: string; title: string; subKey: string; sub: string }> = [
  { id: 'delivery', icon: 'moped-outline', key: 'presignup.agentDeliveries', title: 'Deliver orders', subKey: 'presignup.agentDeliveriesSub', sub: 'Pick up and deliver packages in your area' },
  { id: 'commercial', icon: 'storefront-outline', key: 'presignup.agentReferrals', title: 'Refer businesses', subKey: 'presignup.agentReferralsSub', sub: 'Bring stores onto Rendasua and earn on sales' },
  { id: 'both', icon: 'truck-delivery', key: 'presignup.agentBoth', title: 'Both', subKey: 'presignup.agentBothSub', sub: 'Deliver orders and refer businesses' },
];

/** Authenticated agent details. AppNavigator resumes this screen from saved per-user state. */
function AgentOnboardingContent({ pending }: { pending: SocialSignupState }) {
  const { auth, persona } = useStore();
  const { t, i18n } = useTranslation();
  const { colors, spacing, typography } = useTheme();
  const insets = useSafeAreaInsets();
  const copy = socialSignupCopy(i18n?.language);
  const saved = pending.agentOnboarding;
  const [focus, setFocus] = useState<AgentFocus>(saved?.focus ?? 'both');
  const [referral, setReferral] = useState(saved?.referralCode ?? pending.referralCode ?? '');
  const [referralOpen, setReferralOpen] = useState(Boolean(saved?.referralCode ?? pending.referralCode));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inFlight = useRef(false);
  const enrolled = useRef(Boolean(saved?.enrolled));

  const assertCurrent = () => {
    if (!auth.isAuthenticated || auth.user?.id !== pending.userId) {
      throw new Error('SESSION_CHANGED');
    }
  };

  const back = () => {
    if (inFlight.current || enrolled.current) return;
    auth.updateAgentOnboarding(undefined);
  };

  const backRef = useRef(back);
  backRef.current = back;
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      backRef.current();
      return true;
    });
    return () => sub.remove();
  }, []);

  const chooseFocus = (next: AgentFocus) => {
    if (inFlight.current || enrolled.current) return;
    setFocus(next);
    auth.updateAgentOnboarding({ focus: next, referralCode: referral });
  };

  const changeReferral = (value: string) => {
    const next = value.toUpperCase().slice(0, 6);
    setReferral(next);
    auth.updateAgentOnboarding({ focus, referralCode: next });
  };

  const complete = async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    setSaving(true);
    setError(null);
    try {
      await persona.waitForReadySession();
      assertCurrent();
      if (!enrolled.current) {
        await persona.enrollPersona('agent', {
          agent_focus: focus,
          referral_agent_code: referral.trim() || undefined,
        });
        assertCurrent();
        enrolled.current = true;
      }
      auth.updateAgentOnboarding({ focus, referralCode: referral, enrolled: true });
      await persona.refreshPersonasFromServer();
      assertCurrent();
      if (!persona.personas.includes('agent')) throw new Error('PERSONA_NOT_AVAILABLE');
      await persona.selectPersona('agent');
      assertCurrent();
      auth.completeSocialSignupOnboarding();
    } catch {
      if (auth.isAuthenticated && auth.user?.id === pending.userId) {
        setError(copy.roleFailed);
      }
    } finally {
      inFlight.current = false;
      setSaving(false);
    }
  };

  const locked = saving || Boolean(saved?.enrolled) || enrolled.current;

  return (
    <KeyboardAvoidingView
      testID="agent-onboarding-screen"
      style={{ flex: 1, backgroundColor: colors.pageBackground }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <View style={[styles.header, { paddingTop: insets.top + spacing.sm, paddingHorizontal: spacing.md }]}>
        <Pressable
          onPress={back}
          disabled={locked}
          accessibilityRole="button"
          accessibilityLabel={t('common.back', 'Back')}
          style={{ padding: 8, opacity: locked ? 0.4 : 1 }}
        >
          <Icon source="arrow-left" size={24} color={colors.text.primary} />
        </Pressable>
        <Text style={{ color: colors.text.secondary, fontWeight: '600' }}>
          {t('presignup.stepOf', 'Step {{current}} of {{total}}', { current: 2, total: 2 })}
        </Text>
      </View>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingHorizontal: spacing.lg, paddingBottom: insets.bottom + spacing.xl }}
      >
        <Text
          accessibilityRole="header"
          style={{
            fontSize: typography.h1.fontSize,
            lineHeight: typography.h1.lineHeight,
            fontWeight: '700',
            color: colors.text.primary,
            marginBottom: spacing.xs,
          }}
        >
          {t('presignup.agentFocusTitle', 'How do you want to earn?')}
        </Text>
        <Text style={{ fontSize: 15, marginBottom: 20, color: colors.text.secondary }}>
          {t('presignup.agentFocusSubtitle', 'You can change this anytime.')}
        </Text>
        {OPTIONS.map((opt) => {
          const on = focus === opt.id;
          return (
            <Pressable
              key={opt.id}
              accessibilityRole="radio"
              accessibilityState={{ checked: on, disabled: locked }}
              disabled={locked}
              onPress={() => chooseFocus(opt.id)}
              testID={'agent-onboarding-' + opt.id}
              style={[
                styles.card,
                {
                  backgroundColor: colors.surface,
                  borderColor: on ? colors.primary.main : colors.divider,
                  borderWidth: on ? 2 : 1,
                },
              ]}
            >
              <View style={[styles.icon, { backgroundColor: colors.primary.main }]}>
                <Icon source={opt.icon} size={26} color="#fff" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 16, fontWeight: '700', color: colors.text.primary }}>
                  {t(opt.key, opt.title)}
                </Text>
                <Text style={{ color: colors.text.secondary }}>{t(opt.subKey, opt.sub)}</Text>
              </View>
            </Pressable>
          );
        })}
        <View style={{ marginTop: 14 }}>
          {referralOpen ? (
            <TextInput
              value={referral}
              editable={!locked}
              onChangeText={changeReferral}
              placeholder={t('presignup.referralLabel', 'Referral code (optional)')}
              accessibilityLabel={t('presignup.referralLabel', 'Referral code (optional)')}
              placeholderTextColor={colors.text.secondary}
              autoCapitalize="characters"
              maxLength={6}
              style={[styles.input, { backgroundColor: colors.surface, borderColor: colors.divider, color: colors.text.primary }]}
              testID="agent-onboarding-referral"
            />
          ) : (
            <Pressable accessibilityRole="button" disabled={locked} onPress={() => setReferralOpen(true)}>
              <Text style={{ color: colors.primary.main, fontWeight: '600' }}>
                {t('presignup.haveReferral', 'Have a referral code?')}
              </Text>
            </Pressable>
          )}
        </View>
        {error ? (
          <Text accessibilityRole="alert" style={{ color: '#DC2626', marginTop: 12, fontWeight: '600' }}>
            {error}
          </Text>
        ) : null}
        <Button
          mode="contained"
          loading={saving}
          disabled={saving}
          onPress={() => void complete()}
          style={{ marginTop: 16, borderRadius: 12 }}
          testID="agent-onboarding-finish"
        >
          {copy.finish}
        </Button>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const ObservedContent = observer(AgentOnboardingContent);

function AgentOnboardingScreen() {
  const { auth } = useStore();
  const pending = auth.socialSignupOnboarding;
  if (!auth.hasSocialSignupOnboarding || !pending?.agentOnboarding) return null;
  return (
    <SignupErrorBoundary onBack={() => auth.completeSocialSignupOnboarding()}>
      <ObservedContent key={pending.userId} pending={pending} />
    </SignupErrorBoundary>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  card: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16, borderRadius: 16, marginBottom: 12 },
  icon: { width: 48, height: 48, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  input: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12, fontSize: 16 },
});

export default observer(AgentOnboardingScreen);
