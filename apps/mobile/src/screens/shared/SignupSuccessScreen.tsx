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
  const { t, i18n } = useTranslation();
  const isFr = Boolean(i18n?.language?.toLowerCase().startsWith('fr'));
  const { colors, spacing } = useTheme();
  const insets = useSafeAreaInsets();
  const { auth } = useStore();

  const persona: WelcomePersona = useMemo(() => {
    const chosen = auth.signupWelcomePersona;
    if (chosen === 'client' || chosen === 'agent' || chosen === 'business') return chosen;
    return 'client';
  }, [auth.signupWelcomePersona]);

  const createdLocations = auth.createdOnboardingLocations ?? [];
  const isNewBusinessStores = persona === 'business' && createdLocations.length > 0;

  const title = isNewBusinessStores
    ? createdLocations.length > 1
      ? isFr
        ? 'Vos boutiques sont prêtes'
        : 'Your stores are ready'
      : isFr
      ? 'Votre boutique est prête'
      : 'Your store is ready'
    : t('auth.signupWelcome.title', "You're in!");

  const body = isNewBusinessStores
    ? isFr
      ? 'Ajoutez vos horaires et vos paramètres de tarification pour commencer à publier.'
      : 'Set your hours and pricing model to start publishing items.'
    : personaBody(persona, t);

  const steps = useMemo(() => nextStepsFor(persona, t), [persona, t]);

  const handlePrimaryCta = () => {
    if (isNewBusinessStores) {
      auth.requestOpenFinishStore();
    }
    auth.dismissSignupWelcome();
    if (persona === 'agent') {
      openAgentDashboard();
    }
  };

  const handleGoDashboard = () => {
    auth.dismissSignupWelcome();
  };

  return (
    <View
      style={[
        styles.root,
        {
          backgroundColor: colors.pageBackground,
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

        {isNewBusinessStores ? (
          <View style={{ gap: 10 }} testID="signup-success-locations">
            {createdLocations.map((loc) => {
              const addr = [
                loc.address?.street,
                loc.address?.city,
                loc.address?.region,
              ]
                .filter(Boolean)
                .join(', ');
              return (
                <View
                  key={loc.id}
                  testID={`signup-success-location-${loc.isRestaurant ? 'restaurant' : 'store'}`}
                  style={[
                    styles.locationCard,
                    {
                      backgroundColor: colors.surface,
                      borderColor: colors.divider,
                    },
                  ]}
                >
                  <View style={styles.locationRow}>
                    <Text
                      style={[styles.locationName, { color: colors.text.primary }]}
                    >
                      {loc.name}
                    </Text>
                    <View
                      style={[
                        styles.typeBadge,
                        {
                          borderColor: loc.isRestaurant
                            ? '#ED6C02'
                            : colors.primary.main,
                        },
                      ]}
                    >
                      <Text
                        style={{
                          fontSize: 12,
                          fontWeight: '600',
                          color: loc.isRestaurant ? '#ED6C02' : colors.primary.main,
                        }}
                      >
                        {loc.isRestaurant
                          ? 'Restaurant'
                          : isFr
                          ? 'Boutique'
                          : 'Store'}
                      </Text>
                    </View>
                  </View>
                  {addr ? (
                    <Text
                      style={{ color: colors.text.secondary, fontSize: 13, marginTop: 4 }}
                    >
                      {addr}
                    </Text>
                  ) : null}
                </View>
              );
            })}
          </View>
        ) : (
          <SignupWelcomeNextSteps steps={steps} />
        )}

        {persona === 'agent' ? <AgentSignupQuickTips /> : null}
      </ScrollView>

      <View style={[styles.footer, { paddingHorizontal: spacing.lg, gap: 8 }]}>
        <Button
          mode="contained"
          onPress={handlePrimaryCta}
          contentStyle={styles.ctaContent}
          testID="signup-success-continue"
        >
          {isNewBusinessStores
            ? isFr
              ? 'Finaliser votre boutique'
              : 'Finish your store'
            : personaCta(persona, t)}
        </Button>
        {isNewBusinessStores ? (
          <Button
            mode="text"
            onPress={handleGoDashboard}
            testID="signup-success-dashboard"
          >
            {isFr ? 'Aller au tableau de bord' : 'Go to dashboard'}
          </Button>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: { alignItems: 'center', marginBottom: 8 },
  scrollContent: { flexGrow: 1, justifyContent: 'center', paddingVertical: 16 },
  hero: { alignItems: 'center' },
  title: { textAlign: 'center', fontWeight: '700' },
  body: { textAlign: 'center', lineHeight: 22 },
  footer: { paddingTop: 12 },
  ctaContent: { height: 48 },
  locationCard: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 14,
  },
  locationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  locationName: { fontSize: 15, fontWeight: '700', flex: 1 },
  typeBadge: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 2,
  },
});

export default observer(SignupSuccessScreen);
