import React from 'react';
import { View } from 'react-native';
import { Button, Text } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useTheme } from '../../../contexts/ThemeContext';
import { fontFamily } from '../../../theme/fonts';
import type { BusinessRootStackParamList } from '../../../navigation/types';
import { useBoostEligibility } from '../../../hooks/business/useBusinessBoosts';
import type { BoostEligibility } from '../../../utils/boostEligibility';

/** Shown instead of boost controls when the business cannot promote (or eligibility could not load). */
export function BoostUnavailable({
  eligibility,
  onBehalf = false,
  showHistory = false,
  showBack = true,
  onRetry,
  children,
}: {
  eligibility?: BoostEligibility | null;
  onBehalf?: boolean;
  showHistory?: boolean;
  showBack?: boolean;
  onRetry?: () => void;
  children?: React.ReactNode;
}) {
  const { t } = useTranslation();
  const { colors, spacing, borderRadius } = useTheme();
  const navigation = useNavigation<NativeStackNavigationProp<BusinessRootStackParamList>>();
  const reasons = eligibility ? (eligibility.reasons?.length ? eligibility.reasons : eligibility.reason ? [eligibility.reason] : []) : [];
  const needsItems = reasons.includes('not_enough_items');

  return (
    <View
      testID="boost-unavailable"
      style={{
        padding: spacing.md,
        gap: spacing.sm,
        backgroundColor: colors.surface,
        borderColor: colors.divider,
        borderWidth: 1,
        borderRadius: borderRadius.lg,
      }}
    >
      <Text style={{ color: colors.text.primary, fontFamily: fontFamily.display, fontSize: 18 }}>
        {eligibility
          ? t('business.boosts.eligibility.unavailableTitle', 'Boosts are not available yet')
          : t('business.boosts.home.title', 'Boost your business')}
      </Text>
      {!eligibility ? (
        <Text style={{ color: colors.text.secondary }}>
          {t('business.boosts.eligibility.loadError', 'We couldn’t check whether you can promote your business. Please try again.')}
        </Text>
      ) : null}
      {reasons.includes('payment_country_unsupported') ? (
        <Text style={{ color: colors.text.secondary }}>
          {t('business.boosts.eligibility.countryUnsupported', 'Boosts are not available in your country yet. They are available in countries where online payments are supported.')}
        </Text>
      ) : null}
      {eligibility && needsItems ? (
        <Text style={{ color: colors.text.secondary }}>
          {t('business.boosts.eligibility.notEnoughItems', 'Add at least {{min}} items to promote your business. You currently have {{count}}.', {
            min: eligibility.minItemsRequired,
            count: eligibility.itemCount,
          })}
        </Text>
      ) : null}
      {showHistory ? (
        <Text style={{ color: colors.text.secondary }}>
          {t('business.boosts.eligibility.history', 'You can still view and manage your previous boosts.')}
        </Text>
      ) : null}
      {!eligibility && onRetry ? (
        <Button testID="boost-unavailable-retry" mode="contained" onPress={onRetry}>
          {t('common.retry', 'Retry')}
        </Button>
      ) : null}
      {needsItems && !onBehalf && !reasons.includes('payment_country_unsupported') ? (
        <Button testID="boost-unavailable-items" mode="contained" buttonColor={colors.primary.main} onPress={() => navigation.navigate('BusinessItemsList')}>
          {t('business.boosts.eligibility.addItems', 'Go to my items')}
        </Button>
      ) : null}
      {children}
      {showBack ? (
        <Button
          testID="boost-unavailable-back"
          mode="text"
          onPress={() => {
            if (navigation.canGoBack()) navigation.goBack();
            else navigation.navigate('BusinessMainTabs');
          }}
        >
          {t('common.back', 'Back')}
        </Button>
      ) : null}
    </View>
  );
}

/** Store page shortcut; reuses the eligibility Home or another boost screen already loaded. */
export function BoostStoreButton({ onPress }: { onPress: () => void }) {
  const { t } = useTranslation();
  const eligibility = useBoostEligibility(null, 'refresh');
  if (!eligibility.data?.eligible) return null;
  return (
    <Button testID="location-boost" mode="text" onPress={onPress}>
      {t('business.boosts.store.boost', 'Boost this store')}
    </Button>
  );
}
