import React, { useEffect, useState } from 'react';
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
import { MobileSocialAuthButtons } from '../../../components/auth/MobileSocialAuthButtons';
import type { SignupParams } from '../../../navigation/types';

export type BusinessActivity = 'store' | 'restaurant' | 'rentals';
export type PresignupRole = 'client' | 'business' | 'agent';

export type PresignupResult = NonNullable<SignupParams['presignup']>;

type Stage = 'activities' | 'businessName' | 'account';

type Props = {
  role: PresignupRole;
  initialStage?: Stage;
  initialActivities?: BusinessActivity[];
  onBackToChooser: () => void;
  onEmailPhone: (result: PresignupResult) => void;
  onLogin: () => void;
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

/** null = must still ask (restaurant mixed with other activities). */
export function restaurantAnswerForActivities(activities: BusinessActivity[]): boolean | null {
  if (!activities.length) return null;
  if (!activities.includes('restaurant')) return false;
  return activities.length === 1 ? true : null;
}

export function PreSignupFlowScreen({
  role,
  initialStage,
  initialActivities,
  onBackToChooser,
  onEmailPhone,
  onLogin,
}: Props) {
  const { t } = useTranslation();
  const { colors, spacing } = useTheme();
  const insets = useSafeAreaInsets();
  const seller = role === 'business';
  const [stage, setStage] = useState<Stage>(initialStage ?? (seller ? 'activities' : 'account'));
  const [activities, setActivities] = useState<BusinessActivity[]>(initialActivities ?? []);
  const [businessName, setBusinessName] = useState('');
  const [nameError, setNameError] = useState(false);
  const [referralCode, setReferralCode] = useState('');
  const [referralOpen, setReferralOpen] = useState(false);

  const total = seller ? 4 : 2;
  const index = stage === 'activities' ? 2 : stage === 'businessName' ? 3 : total;

  const result = (): PresignupResult => ({
    role,
    activities: seller ? activities : [],
    businessName: businessName.trim(),
    referralCode: referralCode.trim().toUpperCase(),
  });

  const goBack = () => {
    if (stage === 'account') {
      if (seller) setStage('businessName');
      else onBackToChooser();
    } else if (stage === 'businessName') setStage('activities');
    else onBackToChooser();
  };

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (stage === 'account') {
        if (seller) setStage('businessName');
        else onBackToChooser();
      } else if (stage === 'businessName') setStage('activities');
      else onBackToChooser();
      return true;
    });
    return () => sub.remove();
  }, [stage, seller, onBackToChooser]);

  const toggle = (id: BusinessActivity) =>
    setActivities((prev) => {
      const next = prev.includes(id) ? prev.filter((a) => a !== id) : [...prev, id];
      return ORDER.filter((a) => next.includes(a));
    });

  const activityCards: Array<{ id: BusinessActivity; icon: string; title: string; sub: string }> = [
    { id: 'store', icon: 'storefront-outline', title: t('presignup.store', 'Store items'), sub: t('presignup.storeSub', 'Fashion, electronics, home goods') },
    { id: 'restaurant', icon: 'silverware-fork-knife', title: t('presignup.restaurant', 'Restaurant / meals'), sub: t('presignup.restaurantSub', 'Put your menu online') },
    { id: 'rentals', icon: 'key-variant', title: t('presignup.rentals', 'Item rentals'), sub: t('presignup.rentalsSub', 'Offer your items for rent') },
  ];

  const shortName: Record<BusinessActivity, string> = {
    store: t('presignup.storeShort', 'Store'),
    restaurant: t('presignup.restaurantShort', 'Restaurant'),
    rentals: t('presignup.rentalsShort', 'Rentals'),
  };
  const roleLabel =
    role === 'client'
      ? t('presignup.buy', 'Buy or rent')
      : role === 'agent'
        ? t('presignup.deliver', 'Deliver and earn')
        : t('presignup.sell', 'Sell');
  const chip = seller && activities.length
    ? roleLabel + ' · ' + activities.map((a) => shortName[a]).join(' + ')
    : roleLabel;

  const titleStyle = [styles.title, { color: colors.text.primary }];

  return (
    <KeyboardAvoidingView
      style={[styles.root, { backgroundColor: colors.pageBackground, paddingTop: insets.top + spacing.sm }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <View style={[styles.progressRow, { paddingHorizontal: spacing.lg }]}>
        <Pressable onPress={goBack} accessibilityRole="button" accessibilityLabel={t('common.back', 'Back')} hitSlop={12} testID="presignup-back">
          <Icon source="arrow-left" size={24} color={colors.text.primary} />
        </Pressable>
        <View style={styles.bars}>
          {Array.from({ length: total }).map((_, i) => (
            <View
              key={i}
              style={[styles.bar, { backgroundColor: i < index ? colors.primary.main : colors.divider }]}
            />
          ))}
        </View>
        <Text style={{ color: colors.text.secondary }}>
          {t('presignup.stepOf', 'Step {{current}} of {{total}}', { current: index, total })}
        </Text>
      </View>

      <ScrollView
        contentContainerStyle={{ paddingHorizontal: spacing.lg, paddingBottom: insets.bottom + spacing.xl }}
        keyboardShouldPersistTaps="handled"
      >
        {stage === 'activities' && (
          <View testID="presignup-activities">
            <Text accessibilityRole="header" style={titleStyle}>{t('presignup.activitiesTitle', 'What do you offer?')}</Text>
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
                    { backgroundColor: colors.surface, borderColor: on ? colors.primary.main : colors.divider, borderWidth: on ? 2 : 1 },
                  ]}
                >
                  <View style={[styles.iconBox, { backgroundColor: colors.primary.main }]}>
                    <Icon source={c.icon} size={28} color="#fff" />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.cardTitle, { color: colors.text.primary }]}>{c.title}</Text>
                    <Text style={{ color: colors.text.secondary }}>{c.sub}</Text>
                  </View>
                  <Icon source={on ? 'checkbox-marked' : 'checkbox-blank-outline'} size={26} color={on ? colors.primary.main : colors.text.secondary} />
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
              contentStyle={styles.cta}
              testID="presignup-activities-continue"
            >
              {t('presignup.continue', 'Continue')}
            </Button>
          </View>
        )}

        {stage === 'businessName' && (
          <View testID="presignup-business-name-step">
            <Text accessibilityRole="header" style={titleStyle}>{t('presignup.nameTitle', 'What is your business name?')}</Text>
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
              autoFocus
              maxLength={120}
              returnKeyType="done"
              onSubmitEditing={() => {
                if (!businessName.trim()) setNameError(true);
                else setStage('account');
              }}
              testID="presignup-business-name"
              style={[styles.input, styles.bigInput, { borderColor: nameError ? colors.error.main : colors.primary.main, color: colors.text.primary }]}
            />
            {nameError ? (
              <Text style={{ color: colors.error.main, marginTop: 6 }}>{t('presignup.nameRequired', 'Enter your business name.')}</Text>
            ) : null}
            <Button
              mode="contained"
              onPress={() => {
                if (!businessName.trim()) setNameError(true);
                else setStage('account');
              }}
              contentStyle={styles.cta}
              style={{ marginTop: spacing.lg }}
              testID="presignup-name-continue"
            >
              {t('presignup.continue', 'Continue')}
            </Button>
          </View>
        )}

        {stage === 'account' && (
          <View testID="presignup-account">
            <Text accessibilityRole="header" style={titleStyle}>{t('presignup.accountTitle', 'Create your account')}</Text>
            <Text style={[styles.subtitle, { color: colors.text.secondary }]}>
              {t('presignup.accountSubtitle', 'Choose the easiest way for you.')}
            </Text>
            <View style={[styles.chip, { backgroundColor: '#E8F0FE' }]}>
              <Text style={{ flex: 1, fontWeight: '600', color: colors.text.primary }}>{chip}</Text>
              <Pressable onPress={() => (seller ? setStage('activities') : onBackToChooser())} hitSlop={8} testID="presignup-change">
                <Text style={{ color: colors.primary.main, fontWeight: '700' }}>{t('presignup.change', 'Change')}</Text>
              </Pressable>
            </View>

            <MobileSocialAuthButtons
              surface="signup"
              intent={intentForPresignup(role, seller ? activities : [])}
              businessActivities={seller ? activities : undefined}
              referralCode={referralCode.trim() || undefined}
              presignup={result()}
            />

            <Button
              mode="outlined"
              icon="email-outline"
              onPress={() => onEmailPhone(result())}
              contentStyle={styles.cta}
              testID="presignup-email-phone"
            >
              {t('presignup.emailPhone', 'Continue with email or phone')}
            </Button>

            <View style={{ marginTop: spacing.lg }}>
              {referralOpen ? (
                <TextInput
                  value={referralCode}
                  onChangeText={(v) => setReferralCode(v.toUpperCase())}
                  placeholder={t('presignup.referralLabel', 'Referral code (optional)')}
                  placeholderTextColor={colors.text.secondary}
                  autoCapitalize="characters"
                  maxLength={6}
                  testID="presignup-referral"
                  style={[styles.input, { borderColor: colors.divider, color: colors.text.primary }]}
                />
              ) : (
                <Pressable onPress={() => setReferralOpen(true)} hitSlop={8} testID="presignup-referral-link">
                  <Text style={{ color: colors.primary.main, fontWeight: '600' }}>{t('presignup.haveReferral', 'Have a referral code?')}</Text>
                </Pressable>
              )}
            </View>

            <Text style={[styles.login, { color: colors.text.secondary }]}>
              {t('presignup.alreadyAccount', 'Already have an account?')}{' '}
              <Text onPress={onLogin} style={{ color: colors.primary.main, fontWeight: '700' }}>
                {t('presignup.logIn', 'Log in')}
              </Text>
            </Text>
          </View>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  progressRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 16, minHeight: 44 },
  bars: { flex: 1, flexDirection: 'row', gap: 6 },
  bar: { flex: 1, height: 4, borderRadius: 2 },
  title: { fontSize: 30, lineHeight: 36, fontWeight: '800', marginTop: 8 },
  subtitle: { fontSize: 16, marginTop: 6, marginBottom: 20 },
  card: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 14, borderRadius: 16, marginBottom: 12, minHeight: 84 },
  iconBox: { width: 52, height: 52, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  cardTitle: { fontSize: 17, fontWeight: '700' },
  note: { textAlign: 'center', marginVertical: 8 },
  cta: { minHeight: 50 },
  input: { borderWidth: 1.5, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12, fontSize: 16, backgroundColor: '#fff' },
  bigInput: { fontSize: 20, paddingVertical: 16 },
  chip: { flexDirection: 'row', alignItems: 'center', padding: 12, borderRadius: 12, marginBottom: 18 },
  login: { textAlign: 'center', marginTop: 24 },
});

export default PreSignupFlowScreen;
