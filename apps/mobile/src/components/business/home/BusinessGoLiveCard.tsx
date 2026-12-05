import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Button, Text } from 'react-native-paper';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../../contexts/ThemeContext';

type Props = {
  visible: boolean;
  mainInterest: 'sell_items' | 'rent_items' | 'both';
  onShare: () => void;
  onDismiss: () => void;
};

/** Small, dismissible Home notice once the store can accept orders. */
export function BusinessGoLiveCard({
  visible,
  mainInterest,
  onShare,
  onDismiss,
}: Props) {
  const { t } = useTranslation();
  const { colors, spacing, borderRadius } = useTheme();
  if (!visible) return null;
  const isRental = mainInterest === 'rent_items';

  return (
    <View
      testID="home-go-live-card"
      style={[
        styles.card,
        {
          backgroundColor: colors.surface,
          borderColor: colors.success.main,
          borderRadius: borderRadius.lg,
          padding: spacing.md,
          marginBottom: spacing.md,
          gap: spacing.sm,
        },
      ]}
    >
      <View style={styles.titleRow}>
        <Text
          variant="titleSmall"
          style={[styles.title, { color: colors.text.primary }]}
        >
          {t('business.goLive.title', 'Your store is live')}
        </Text>
        <Pressable
          testID="home-go-live-dismiss"
          onPress={onDismiss}
          accessibilityRole="button"
          accessibilityLabel={t('common.dismiss', 'Dismiss')}
          hitSlop={8}
          style={styles.dismiss}
        >
          <MaterialCommunityIcons name="close" size={20} color={colors.text.secondary} />
        </Pressable>
      </View>
      <Text variant="bodyMedium" style={{ color: colors.text.secondary }}>
        {isRental
          ? t(
              'business.goLive.bodyRental',
              'Customers can discover your rentals and request bookings.'
            )
          : t(
              'business.goLive.body',
              'Customers can discover your products and place orders.'
            )}
      </Text>
      <Button
        mode="contained"
        onPress={onShare}
        testID="home-go-live-share"
        icon="share-variant-outline"
        style={styles.share}
      >
        {t('business.goLive.ctaShare', 'Share my store')}
      </Button>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1 },
  titleRow: { flexDirection: 'row', alignItems: 'flex-start' },
  title: { flex: 1, fontWeight: '700', paddingRight: 8 },
  dismiss: { padding: 2 },
  share: { alignSelf: 'flex-start', marginTop: 4 },
});
