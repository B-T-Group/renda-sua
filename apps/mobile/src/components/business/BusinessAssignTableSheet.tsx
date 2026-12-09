import { useEffect, useState } from 'react';
import { ScrollView } from 'react-native';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  View,
} from 'react-native';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Button, HelperText, Text, TextInput } from 'react-native-paper';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../../contexts/ThemeContext';
import { ORDER_TABLE_MAX_LENGTH, normalizeTableInput } from '../../utils/orderTable';
import { locationTablesCache, useLocationTables } from '../../hooks/business/useLocationTables';
import { locationTablesService } from '../../services/locationTablesService';
import { locationTableErrorCopy, resolveTablePick } from '../../utils/locationTables';
import { LocationTablePicker, type TablePick } from './tables/LocationTablePicker';

interface Props {
  visible: boolean;
  initialTable?: string | null;
  initialTableId?: string | null;
  /** The order's location: its tables load when the sheet opens. */
  locationId?: string | null;
  /** Busy marks ignore this order. */
  orderId?: string | null;
  busy?: boolean;
  error?: string | null;
  onDismiss: () => void;
  /** null clears the table. tableId is set when a location table is picked. */
  onSubmit: (table: string | null, tableId?: string | null) => Promise<void>;
}

/** Small sheet to assign, change or remove the table on an eat-in order. */
export function BusinessAssignTableSheet({
  visible,
  initialTable,
  initialTableId = null,
  locationId,
  orderId,
  busy = false,
  error,
  onDismiss,
  onSubmit,
}: Props) {
  const { t } = useTranslation();
  const { colors, spacing, borderRadius, shadows } = useTheme();
  const insets = useSafeAreaInsets();
  const [value, setValue] = useState(initialTable ?? '');
  const [pick, setPick] = useState<TablePick>(null);
  const [adding, setAdding] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);
  const { tables, loading } = useLocationTables(locationId, visible);
  const hasTables = (tables?.length ?? 0) > 0;

  useEffect(() => {
    if (!visible) return;
    setValue(initialTable ?? '');
    setAddError(null);
    const current = (tables ?? []).find((tb) => tb.id === initialTableId);
    setPick(
      current
        ? { kind: 'table', table: current }
        : initialTable
          ? { kind: 'other', text: initialTable }
          : null
    );
    // Only when the sheet opens or the order's table changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, initialTable, initialTableId, hasTables]);

  const resolved = hasTables
    ? resolveTablePick(pick, '', tables ?? [])
    : resolveTablePick(null, value, []);
  const next = resolved?.label ?? null;
  const nextId = resolved?.tableId ?? null;
  const unchanged =
    next === (normalizeTableInput(initialTable) ?? null) &&
    (!hasTables || nextId === (initialTableId ?? null));
  const submitNext = () => {
    if (next && !unchanged && !busy) void onSubmit(next, nextId);
  };

  const addToTables = async (name: string) => {
    if (!locationId) return;
    setAdding(true);
    setAddError(null);
    try {
      const created = await locationTablesService.create(locationId, { name: name.trim() });
      locationTablesCache.update(locationId, (list) => [...list, { ...created, active_orders: [] }]);
      setPick({ kind: 'table', table: created });
    } catch (e: unknown) {
      const copy = locationTableErrorCopy((e as { code?: string } | null)?.code);
      setAddError(copy ? t(copy.key, copy.fallback) : t('business.tables.saveFailed', 'Could not save. Try again.'));
    } finally {
      setAdding(false);
    }
  };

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
            <ScrollView
              style={{ maxHeight: 460 }}
              contentContainerStyle={{ paddingHorizontal: spacing.md }}
              keyboardShouldPersistTaps="handled"
            >
              {loading && tables == null ? (
                <ActivityIndicator style={{ paddingVertical: spacing.md }} />
              ) : hasTables ? (
                <LocationTablePicker
                  tables={tables ?? []}
                  value={pick}
                  onChange={setPick}
                  disabled={busy}
                  currentOrderId={orderId}
                  onAddToTables={addToTables}
                  addingToTables={adding}
                />
              ) : (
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
                onSubmitEditing={submitNext}
                disabled={busy}
              />
              )}
              <HelperText type={error || addError ? 'error' : 'info'} visible>
                {error ??
                  addError ??
                  t(
                    'orders.eatInTable.notifyHint',
                    'The customer gets a notification with the table.'
                  )}
              </HelperText>
            </ScrollView>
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
                onPress={submitNext}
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
