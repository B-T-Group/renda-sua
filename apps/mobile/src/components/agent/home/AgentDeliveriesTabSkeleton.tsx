import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../../contexts/ThemeContext';
import { ListCardSkeleton } from '../../common/DashboardSkeleton';
import { SkeletonBone } from '../../common/SkeletonBone';

type Props = {
  /** Single-focus deliveries Home still shows the today strip in this tab. */
  includeToday?: boolean;
};

/** First-load placeholder that matches the deliveries tab's list layout. */
export function AgentDeliveriesTabSkeleton({ includeToday = false }: Props) {
  const { t } = useTranslation();
  const { colors, spacing, borderRadius, swiftRadius } = useTheme();
  return (
    <View testID="home-deliveries-loading">
      {includeToday ? (
        <View
          style={[
            styles.strip,
            {
              backgroundColor: colors.surface,
              borderColor: colors.divider,
              ...swiftRadius.card,
              marginHorizontal: spacing.md,
              marginBottom: spacing.sm,
              padding: spacing.md,
            },
          ]}
        >
          <SkeletonBone height={18} width="30%" />
          <SkeletonBone height={22} width="42%" style={{ marginTop: 8 }} />
        </View>
      ) : null}
      <View style={{ paddingHorizontal: spacing.md, marginBottom: spacing.sm }}>
        <Text
          variant="titleMedium"
          style={{ color: colors.text.primary, fontWeight: '700' }}
        >
          {t('agent.earnHome.home.available', 'Available deliveries')}
        </Text>
      </View>
      <View style={{ marginHorizontal: spacing.md }}>
        <ListCardSkeleton count={2} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  strip: { borderWidth: StyleSheet.hairlineWidth },
});
