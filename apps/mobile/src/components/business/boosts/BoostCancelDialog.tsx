import React from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import { Button, Text } from 'react-native-paper';
import { useTheme } from '../../../contexts/ThemeContext';
import { fontFamily } from '../../../theme/fonts';

/**
 * Cancel boost confirmation (draft / awaiting payment). An in-app dialog rather than
 * Alert.alert, which is a no-op on react-native-web and looks different per platform.
 */
export function BoostCancelDialog({
  visible,
  title,
  message,
  keepLabel,
  confirmLabel,
  busy,
  onKeep,
  onConfirm,
}: {
  visible: boolean;
  title: string;
  message: string;
  keepLabel: string;
  confirmLabel: string;
  busy?: boolean;
  onKeep: () => void;
  onConfirm: () => void;
}) {
  const { colors, borderRadius } = useTheme();
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onKeep}>
      <Pressable style={styles.backdrop} onPress={onKeep} accessibilityRole="button" accessibilityLabel={keepLabel}>
        <Pressable
          testID="boost-cancel-dialog"
          onPress={() => undefined}
          style={[styles.card, { backgroundColor: colors.surface, borderRadius: borderRadius.lg }]}
        >
          <Text style={[styles.title, { color: colors.text.primary }]}>{title}</Text>
          <Text testID="boost-cancel-message" style={{ color: colors.text.secondary, lineHeight: 21 }}>
            {message}
          </Text>
          <View style={styles.actions}>
            <Button testID="boost-cancel-keep" mode="text" disabled={busy} onPress={onKeep}>
              {keepLabel}
            </Button>
            <Button
              testID="boost-cancel-confirm"
              mode="contained"
              buttonColor={colors.error.main}
              textColor="#FFFFFF"
              loading={busy}
              disabled={busy}
              onPress={onConfirm}
            >
              {confirmLabel}
            </Button>
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(15, 23, 42, 0.45)', alignItems: 'center', justifyContent: 'center', padding: 24 },
  card: { width: '100%', maxWidth: 400, padding: 20, gap: 10 },
  title: { fontFamily: fontFamily.display, fontSize: 18 },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', alignItems: 'center', gap: 8, marginTop: 8, flexWrap: 'wrap' },
});
