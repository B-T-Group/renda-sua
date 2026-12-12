import { Modal, Pressable, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Text } from 'react-native-paper';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../../contexts/ThemeContext';
import { fontFamily } from '../../theme/fonts';

export interface CompleteOrderConfirmSheetProps {
  visible: boolean;
  onDismiss: () => void;
  onConfirm: () => void;
}

/**
 * Confirm step for the plain "Complete order" button that screen-reader users get
 * instead of the slide. Completing is final, so it asks once.
 */
export function CompleteOrderConfirmSheet({
  visible,
  onDismiss,
  onConfirm,
}: CompleteOrderConfirmSheetProps) {
  const { t } = useTranslation();
  const { colors, spacing } = useTheme();
  const insets = useSafeAreaInsets();

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onDismiss}
      statusBarTranslucent
    >
      <Pressable
        style={styles.scrim}
        onPress={onDismiss}
        accessibilityRole="button"
        accessibilityLabel={t('common.close', 'Close')}
      >
        <Pressable
          style={[
            styles.sheet,
            {
              backgroundColor: colors.surface,
              paddingHorizontal: spacing.md,
              paddingBottom: Math.max(insets.bottom, spacing.md),
            },
          ]}
          onPress={(e) => e.stopPropagation()}
          accessibilityViewIsModal
        >
          <View style={[styles.grabber, { backgroundColor: colors.divider }]} />
          <Text
            accessibilityRole="header"
            style={[styles.title, { color: colors.text.primary, fontFamily: fontFamily.displayBold }]}
          >
            {t('orders.completeOrder.confirmTitle', 'Complete this order?')}
          </Text>
          <Text style={[styles.body, { color: colors.text.secondary }]}>
            {t(
              'orders.completeOrder.confirmBody',
              'Only complete it once you have your order in hand.'
            )}
          </Text>
          <Pressable
            onPress={onConfirm}
            accessibilityRole="button"
            style={[styles.primary, { backgroundColor: colors.accent.main }]}
          >
            <Text style={[styles.primaryLabel, { color: colors.accent.ink, fontFamily: fontFamily.displayBold }]}>
              {t('orders.completeOrder.confirmYes', 'Yes, complete order')}
            </Text>
          </Pressable>
          <Pressable
            onPress={onDismiss}
            accessibilityRole="button"
            style={[styles.secondary, { borderColor: colors.primary.main }]}
          >
            <Text style={[styles.secondaryLabel, { color: colors.primary.main, fontFamily: fontFamily.displayBold }]}>
              {t('orders.completeOrder.confirmNo', 'Not yet')}
            </Text>
          </Pressable>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  scrim: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'flex-end' },
  sheet: { borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingTop: 10 },
  grabber: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, marginBottom: 16 },
  title: { fontSize: 20, lineHeight: 26 },
  body: { fontSize: 15, lineHeight: 22, marginTop: 6, marginBottom: 20 },
  primary: { minHeight: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center' },
  primaryLabel: { fontSize: 16 },
  secondary: {
    minHeight: 52,
    borderRadius: 26,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 10,
  },
  secondaryLabel: { fontSize: 15 },
});
