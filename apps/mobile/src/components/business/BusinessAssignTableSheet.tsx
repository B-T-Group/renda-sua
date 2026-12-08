import { useEffect, useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  View,
} from 'react-native';
import { useTranslation } from 'react-i18next';
import { Button, HelperText, Text, TextInput } from 'react-native-paper';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../../contexts/ThemeContext';
import { ORDER_TABLE_MAX_LENGTH, normalizeTableInput } from '../../utils/orderTable';

interface Props {
  visible: boolean;
  initialTable?: string | null;
  busy?: boolean;
  error?: string | null;
  onDismiss: () => void;
  /** null clears the table. */
  onSubmit: (table: string | null) => Promise<void>;
}

/** Small sheet to assign, change or remove the table on an eat-in order. */
export function BusinessAssignTableSheet({
  visible,
  initialTable,
  busy = false,
  error,
  onDismiss,
  onSubmit,
}: Props) {
  const { t } = useTranslation();
  const { colors, spacing, borderRadius, shadows } = useTheme();
  const insets = useSafeAreaInsets();
  const [value, setValue] = useState(initialTable ?? '');

  useEffect(() => {
    if (visible) setValue(initialTable ?? '');
  }, [visible, initialTable]);

  const next = normalizeTableInput(value);
  const unchanged = next === (normalizeTableInput(initialTable) ?? null);

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onDismiss}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <Pressable style={styles.scrim} onPress={onDismiss}>
          <Pressable
            style={[
              styles.sheet,
              shadows.md,
              {
                backgroundColor: colors.surface,
                borderRadius: borderRadius.xl,
                paddingBottom: Math.max(insets.bottom, spacing.md),
              },
            ]}
            onPress={(e) => e.stopPropagation()}
          >
            <Text variant="titleLarge" style={{ padding: spacing.md, fontWeight: '700' }}>
              {t('orders.eatInTable.sheetTitle', 'Which table?')}
            </Text>
            <View style={{ paddingHorizontal: spacing.md }}>
              <TextInput
                testID="assign-table-input"
                mode="outlined"
                autoFocus
                label={t('orders.eatInTable.inputLabel', 'Table')}
                placeholder={t('orders.eatInTable.placeholder', 'e.g. 4 or Terrace')}
                value={value}
                onChangeText={setValue}
                maxLength={ORDER_TABLE_MAX_LENGTH}
                returnKeyType="done"
                onSubmitEditing={() => {
                  if (next && !unchanged && !busy) void onSubmit(next);
                }}
                disabled={busy}
              />
              <HelperText type={error ? 'error' : 'info'} visible>
                {error ??
                  t(
                    'orders.eatInTable.notifyHint',
                    'The customer gets a notification with the table.'
                  )}
              </HelperText>
            </View>
            <View style={[styles.actions, { paddingHorizontal: spacing.md, gap: spacing.sm }]}>
              {initialTable ? (
                <Button
                  mode="text"
                  textColor={colors.error.main}
                  onPress={() => void onSubmit(null)}
                  disabled={busy}
                  style={{ marginRight: 'auto' }}
                >
                  {t('orders.eatInTable.remove', 'Remove')}
                </Button>
              ) : null}
              <Button mode="text" onPress={onDismiss} disabled={busy}>
                {t('common.cancel', 'Cancel')}
              </Button>
              <Button
                testID="assign-table-save"
                mode="contained"
                onPress={() => next && void onSubmit(next)}
                loading={busy}
                disabled={busy || !next || unchanged}
              >
                {t('orders.eatInTable.save', 'Save')}
              </Button>
            </View>
          </Pressable>
        </Pressable>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  scrim: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'flex-end',
  },
  sheet: { marginHorizontal: 12, marginBottom: 12 },
  actions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    alignItems: 'center',
  },
});
