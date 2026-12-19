import React, { useMemo } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import { observer } from 'mobx-react-lite';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button, Text } from 'react-native-paper';
import Logo from '../../components/Logo';
import { SignupSuccessIllustration } from '../../components/illustrations/SignupSuccessIllustration';
import { StatusPill } from '../../components/common/StatusPill';
import { AgentSignupQuickTips } from '../../components/signup/AgentSignupQuickTips';
import {
  SignupWelcomeNextSteps,
  type WelcomeNextStep,
} from '../../components/signup/SignupWelcomeNextSteps';
import { useTheme } from '../../contexts/ThemeContext';
import { openAgentDashboard } from '../../navigation/rootNavigationRef';
import { useStore } from '../../stores/RootStore';

type WelcomePersona = 'client' | 'agent' | 'business';

function personaBody(persona: WelcomePersona, t: TFunction): string {
  const defaults: Record<WelcomePersona, string> = {
    client: 'Your account is ready. Browse local stores and place your first order.',
    agent: 'Your account is ready. Complete payout setup, then claim nearby delivery runs.',
    business: 'Your account is ready. Finish store setup to start accepting orders.',
  };
  return t(`auth.signupWelcome.body.${persona}`, defaults[persona]);
}

function personaCta(persona: WelcomePersona, t: TFunction): string {
  const defaults: Record<WelcomePersona, string> = {
    client: 'Browse items',
    agent: 'Access dashboard',
    business: 'Set up my store',
  };
  return t(`auth.signupWelcome.cta.${persona}`, defaults[persona]);
}

function nextStepsFor(persona: WelcomePersona, t: TFunction): WelcomeNextStep[] {
  const upcoming: Record<WelcomePersona, [string, string]> = {
    client: [
      t('auth.signupWelcome.next.clientBrowse', 'Browse nearby stores'),
      t('auth.signupWelcome.next.clientOrder', 'Place your first order'),
    ],
    agent: [
      t('auth.signupWelcome.next.agentPayout', 'Set up payouts'),
      t('auth.signupWelcome.next.agentClaim', 'Claim a nearby delivery'),
    ],
    business: [
      t('auth.signupWelcome.next.businessSetup', 'Finish store setup'),
      t('auth.signupWelcome.next.businessCatalog', 'Add products and go live'),
    ],
  };
  return [
    { label: t('auth.signupWelcome.stepDone', 'Account created'), done: true },
    { label: upcoming[persona][0] },
    { label: upcoming[persona][1] },
  ];
}

function SignupSuccessScreen() {
  const { t } = useTranslation();
  const { colors, spacing } = useTheme();
  const insets = useSafeAreaInsets();
  const { authStore, userStore } = useStore();

  const persona: WelcomePersona = useMemo(() => {
    const chosen = authStore.signupWelcomePersona;
    if (chosen === 'client' || chosen === 'agent' || chosen === 'business') return chosen;
    const raw = userStore.user?.user_type_id;
    if (raw === 'agent') return 'agent';
    if (raw === 'business') return 'business';
    return 'client';
  }, [authStore.signupWelcomePersona, userStore.user?.user_type_id]);

  const title = t('auth.signupWelcome.title', "You're in!");
  const body = personaBody(persona, t);
  const steps = useMemo(() => nextStepsFor(persona, t), [persona, t]);

  const handleContinue = () => {
    authStore.dismissSignupWelcome();
    if (persona === 'agent') {
      openAgentDashboard();
    }
  };

  return (
    <View
      style={[
        styles.root,
        {
          backgroundColor: colors.background,
          paddingTop: insets.top + spacing.lg,
          paddingBottom: Math.max(insets.bottom, spacing.lg),
        },
      ]}
    >
      <View style={[styles.header, { paddingHorizontal: spacing.lg }]}>
        <Logo size="small" />
      </View>

      <ScrollView
        contentContainerStyle={[
          styles.scrollContent,
          { paddingHorizontal: spacing.lg, gap: spacing.lg },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <View style={[styles.hero, { gap: spacing.md }]}>
          <SignupSuccessIllustration
            persona={persona}
            promo={false}
            accessibilityLabel={t(
              'auth.signupWelcome.illustrationAlt',
              'Welcome to Rendasua'
            )}
          />
          <StatusPill
            label={t('auth.signupWelcome.badge', 'Account ready')}
            tone="success"
          />
          <Text
            variant="headlineMedium"
            style={[styles.title, { color: colors.onBackground }]}
          >
            {title}
          </Text>
          <Text
            variant="bodyMedium"
            style={[styles.body, { color: colors.onSurfaceVariant }]}
          >
            {body}
          </Text>
        </View>

        <SignupWelcomeNextSteps steps={steps} />
        {persona === 'agent' ? <AgentSignupQuickTips /> : null}
      </ScrollView>

      <View style={[styles.footer, { paddingHorizontal: spacing.lg }]}>
        <Button
          mode="contained"
          onPress={handleContinue}
          contentStyle={styles.ctaContent}
          testID="signup-success-continue"
        >
          {personaCta(persona, t)}
        </Button>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  header: {
    alignItems: 'center',
    marginBottom: 8,
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingVertical: 16,
  },
  hero: {
    alignItems: 'center',
  },
  title: {
    textAlign: 'center',
    fontWeight: '700',
  },
  body: {
    textAlign: 'center',
    lineHeight: 22,
  },
  footer: {
    paddingTop: 12,
  },
  ctaContent: {
    height: 48,
  },
});

export default observer(SignupSuccessScreen);
