import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from 'react-native-paper';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useTranslation } from 'react-i18next';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useTheme } from '../../../contexts/ThemeContext';
import { fontFamily } from '../../../theme/fonts';
import type { BusinessRootStackParamList } from '../../../navigation/types';
import { shouldSuggestBoost, type BoostEligibility } from '../../../utils/boostEligibility';

/** Business Home: "Boost your business". Uses the eligibility already loaded with Home; no request. */
export function BusinessBoostHomeCard({ eligibility }: { eligibility?: BoostEligibility | null }) {
  const { t } = useTranslation();
  const { colors, spacing, borderRadius } = useTheme();
  const navigation = useNavigation<NativeStackNavigationProp<BusinessRootStackParamList>>();

  if (!eligibility) return null;

  // An ineligible business can still manage boosts it already has (pause, cancel, refund).
  if (!eligibility.eligible) {
    if (!eligibility.hasExistingBoosts) return null;
    return (
      <Pressable
        testID="home-boost-history"
        accessibilityRole="button"
        onPress={() => navigation.navigate('BusinessBoosts')}
        style={[styles.link, { alignSelf: 'flex-start', marginBottom: spacing.md }]}
      >
        <Text style={{ color: colors.primary.main, fontFamily: fontFamily.semibold }}>
          {t('business.boosts.home.myBoosts', 'My boosts')}
        </Text>
      </Pressable>
    );
  }

  const suggest = shouldSuggestBoost(eligibility);
  return (
    <View
      testID={suggest ? 'home-boost-nudge' : 'home-boost-card'}
      style={[
        styles.card,
        {
          borderColor: colors.accent.main,
          backgroundColor: colors.accent.tint,
          borderRadius: borderRadius.lg,
          padding: suggest ? spacing.lg : spacing.md,
          marginBottom: spacing.md,
        },
        suggest ? styles.nudge : null,
      ]}
    >
      <View style={styles.row}>
        <MaterialCommunityIcons name="bullhorn-outline" size={suggest ? 26 : 22} color={colors.accent.text} />
        <Text style={[styles.title, suggest ? styles.nudgeTitle : null, { color: colors.accent.text, flexShrink: 1 }]}>
          {suggest
            ? eligibility.lastSaleAt
              ? t('business.boosts.eligibility.nudgeTitle', 'No sales in the last 15 days')
              : t('business.boosts.eligibility.nudgeTitleNever', 'Help shoppers discover your store')
            : t('business.boosts.home.title', 'Boost your business')}
        </Text>
      </View>
      <Text variant="bodyMedium" style={{ color: colors.text.primary, marginTop: suggest ? 8 : 4 }}>
        {suggest
          ? t('business.boosts.eligibility.nudgeBody', 'Promote your business to get more eyeballs on your store. Your ad shows your products to more shoppers near you on Facebook, which can bring more visits and more orders.')
          : t('business.boosts.home.body', 'Show your store to more people nearby on Facebook.')}
      </Text>
      <View style={[styles.row, { marginTop: spacing.sm, gap: spacing.sm, flexWrap: 'wrap' }]}>
        <Pressable
          testID="home-boost-start"
          accessibilityRole="button"
          onPress={() => navigation.navigate('BusinessBoostCreate', undefined)}
          style={[styles.btn, { backgroundColor: colors.primary.main, borderRadius: borderRadius.button }]}
        >
          <Text style={{ color: '#FFFFFF', fontFamily: fontFamily.semibold }}>
            {suggest
              ? t('business.boosts.eligibility.nudgeCta', 'Promote my business')
              : t('business.boosts.home.start', 'Get started')}
          </Text>
        </Pressable>
        <Pressable
          testID="home-boost-list"
          accessibilityRole="button"
          onPress={() => navigation.navigate('BusinessBoosts')}
          style={styles.link}
        >
          <Text style={{ color: colors.primary.main, fontFamily: fontFamily.semibold }}>
            {t('business.boosts.home.myBoosts', 'My boosts')}
          </Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1.5 },
  nudge: { borderWidth: 2, marginTop: 12 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { fontFamily: fontFamily.display, fontSize: 17 },
  nudgeTitle: { fontSize: 20 },
  btn: { paddingHorizontal: 16, paddingVertical: 10 },
  link: { paddingHorizontal: 4, paddingVertical: 10 },
});
