import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Text, TextInput } from 'react-native-paper';
import { useTheme } from '../../../contexts/ThemeContext';
import type { LocationTable } from '../../../types/locationTables';
import {
  findTableByName,
  groupTablesByZone,
  showZoneFilter,
  tableZones,
} from '../../../utils/locationTables';
import { ORDER_TABLE_MAX_LENGTH } from '../../../utils/orderTable';

export type { TablePick } from '../../../utils/locationTables';
import type { TablePick } from '../../../utils/locationTables';

interface Props {
  tables: LocationTable[];
  value: TablePick;
  onChange: (next: TablePick) => void;
  disabled?: boolean;
  /** Busy marks ignore this order (it may already sit at its table). */
  currentOrderId?: string | null;
  /** Shown under "Other…" when the typed name is not in the list. */
  onAddToTables?: (name: string) => Promise<void>;
  addingToTables?: boolean;
}

/**
 * The location's tables as big chips grouped by zone. Busy tables are marked
 * but stay pickable (parties share tables). "Other…" opens free text.
 */
export function LocationTablePicker({
  tables,
  value,
  onChange,
  disabled = false,
  currentOrderId,
  onAddToTables,
  addingToTables = false,
}: Props) {
  const { t } = useTranslation();
  const { colors, spacing } = useTheme();
  const [zone, setZone] = useState<string | null>(null);
  const filter = showZoneFilter(tables);
  const zones = useMemo(() => tableZones(tables), [tables]);
  const groups = useMemo(() => {
    const all = groupTablesByZone(tables);
    if (!filter || !zone) return all;
    return all.filter((g) => g.zone?.toLowerCase() === zone.toLowerCase());
  }, [tables, filter, zone]);
  const otherText = value?.kind === 'other' ? value.text : '';
  const typedMatch = value?.kind === 'other' ? findTableByName(tables, value.text) : null;
  const canAdd =
    !!onAddToTables && value?.kind === 'other' && !!value.text.trim() && !typedMatch;

  return (
    <View style={{ gap: spacing.sm }} testID="table-picker">
      {filter ? (
        <View style={styles.row}>
          <FilterChip
            label={t('business.tables.allZones', 'All')}
            selected={!zone}
            onPress={() => setZone(null)}
          />
          {zones.map((z) => (
            <FilterChip key={z} label={z} selected={zone === z} onPress={() => setZone(z)} />
          ))}
        </View>
      ) : null}
      {groups.map((group, gi) => (
        <View key={group.zone ?? `none-${gi}`} style={{ gap: 6 }}>
          {group.zone && (zones.length > 1 || !filter) ? (
            <Text variant="labelMedium" style={{ color: colors.text.secondary, fontWeight: '700' }}>
              {group.zone}
            </Text>
          ) : null}
          <View style={styles.grid}>
            {group.tables.map((table) => (
              <TableChip
                key={table.id}
                table={table}
                selected={value?.kind === 'table' && value.table.id === table.id}
                disabled={disabled}
                currentOrderId={currentOrderId}
                onPress={() => onChange({ kind: 'table', table })}
              />
            ))}
          </View>
        </View>
      ))}
      <View style={styles.grid}>
        <Pressable
          testID="table-chip-other"
          accessibilityRole="button"
          accessibilityState={{ selected: value?.kind === 'other' }}
          disabled={disabled}
          onPress={() => onChange({ kind: 'other', text: otherText })}
          style={[
            styles.chip,
            {
              borderColor: value?.kind === 'other' ? colors.primary.main : colors.divider,
              backgroundColor: value?.kind === 'other' ? colors.primary.main : colors.surface,
            },
          ]}
        >
          <Text
            variant="titleSmall"
            style={{
              fontWeight: '700',
              color: value?.kind === 'other' ? colors.primary.contrast : colors.primary.main,
            }}
          >
            {t('business.tables.other', 'Other…')}
          </Text>
        </Pressable>
      </View>
      {value?.kind === 'other' ? (
        <View style={{ gap: 4 }}>
          <TextInput
            testID="table-other-input"
            mode="outlined"
            autoFocus
            label={t('orders.eatInTable.inputLabel', 'Table')}
            placeholder={t('orders.eatInTable.placeholder', 'e.g. 4 or Terrace')}
            value={otherText}
            onChangeText={(text) => onChange({ kind: 'other', text })}
            maxLength={ORDER_TABLE_MAX_LENGTH}
            disabled={disabled}
            returnKeyType="done"
            right={<TextInput.Affix text={`${otherText.length}/${ORDER_TABLE_MAX_LENGTH}`} />}
          />
          {typedMatch ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => onChange({ kind: 'table', table: typedMatch })}
            >
              <Text variant="bodySmall" style={{ color: colors.primary.main, fontWeight: '600' }}>
                {t('business.tables.useExisting', 'You already have {{name}}. Use it', {
                  name: typedMatch.name,
                })}
              </Text>
            </Pressable>
          ) : canAdd ? (
            <View style={[styles.row, { alignItems: 'center' }]}>
              <Text variant="bodySmall" style={{ color: colors.text.secondary }}>
                {t('business.tables.notSaved', 'Not saved to your table list.')}
              </Text>
              <Pressable
                testID="table-add-to-list"
                accessibilityRole="button"
                disabled={disabled || addingToTables}
                onPress={() => void onAddToTables?.(value.text)}
                hitSlop={8}
              >
                <Text variant="bodySmall" style={{ color: colors.primary.main, fontWeight: '700' }}>
                  {addingToTables
                    ? t('business.tables.adding', 'Adding…')
                    : t('business.tables.addToTables', 'Add to tables')}
                </Text>
              </Pressable>
            </View>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

function TableChip({
  table,
  selected,
  disabled,
  currentOrderId,
  onPress,
}: {
  table: LocationTable;
  selected: boolean;
  disabled: boolean;
  currentOrderId?: string | null;
  onPress: () => void;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const others = (table.active_orders ?? []).filter((o) => o.id !== currentOrderId);
  const busy = others[0]?.order_number ?? null;
  const sub = busy
    ? t('business.tables.busyShort', '#{{number}} · busy', { number: busy })
    : table.seats
      ? t('business.tables.seats', '{{count}} seats', { count: table.seats })
      : null;
  return (
    <Pressable
      testID={`table-chip-${table.name}`}
      accessibilityRole="button"
      accessibilityState={{ selected, disabled }}
      accessibilityLabel={
        busy
          ? t('business.tables.busyA11y', '{{name}}, in use by order {{number}}', {
              name: table.name,
              number: busy,
            })
          : table.name
      }
      disabled={disabled}
      onPress={onPress}
      style={[
        styles.chip,
        {
          borderStyle: busy && !selected ? 'dashed' : 'solid',
          borderColor: selected ? colors.primary.main : busy ? colors.borderStrong : colors.divider,
          backgroundColor: selected
            ? colors.primary.main
            : busy
              ? colors.pageBackground
              : colors.surface,
        },
      ]}
    >
      <Text
        variant="titleMedium"
        numberOfLines={1}
        style={{
          fontWeight: '700',
          color: selected ? colors.primary.contrast : busy ? colors.text.secondary : colors.text.primary,
        }}
      >
        {table.name}
      </Text>
      {sub ? (
        <Text
          variant="labelSmall"
          numberOfLines={1}
          style={{ color: selected ? colors.primary.contrast : colors.text.secondary }}
        >
          {sub}
        </Text>
      ) : null}
    </Pressable>
  );
}

function FilterChip({
  label,
  selected,
  onPress,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
}) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={{
        paddingHorizontal: 12,
        paddingVertical: 6,
        borderRadius: 999,
        borderWidth: 1,
        borderColor: selected ? colors.primary.main : colors.divider,
        backgroundColor: selected ? colors.primarySubtle : colors.surface,
      }}
    >
      <Text
        variant="labelLarge"
        style={{ color: selected ? colors.primary.main : colors.text.primary, fontWeight: '600' }}
      >
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    flexBasis: '22%',
    flexGrow: 0,
    minWidth: 72,
    minHeight: 56,
    paddingHorizontal: 8,
    paddingVertical: 8,
    borderRadius: 12,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
