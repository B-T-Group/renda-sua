import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Button, IconButton, Snackbar, Text, TextInput } from 'react-native-paper';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { BusinessRootStackParamList } from '../../navigation/types';
import { useTheme } from '../../contexts/ThemeContext';
import { locationTablesCache, useLocationTables } from '../../hooks/business/useLocationTables';
import { locationTablesService } from '../../services/locationTablesService';
import type { LocationTable } from '../../types/locationTables';
import {
  busyOrderNumber,
  groupTablesByZone,
  locationTableErrorCopy,
  moveTable,
  parseWholeNumber,
  checkBulk,
  tableZones,
} from '../../utils/locationTables';
import { AddManyTablesSheet, type AddManyValues } from '../../components/business/tables/AddManyTablesSheet';
import { LocationEditorBack } from '../../components/business/locations/LocationEditorBack';
import { EditTableSheet, type EditTableValues } from '../../components/business/tables/EditTableSheet';

type Props = NativeStackScreenProps<BusinessRootStackParamList, 'BusinessLocationTables'>;

/** Location → Tables: the tables an eat-in order can be given. */
export default function BusinessLocationTablesScreen({ route, navigation }: Props) {
  const { locationId, locationName } = route.params;
  const { t } = useTranslation();
  const { colors, spacing } = useTheme();
  const insets = useSafeAreaInsets();
  const { tables, loading, error, refresh } = useLocationTables(locationId, true);
  const [refreshing, setRefreshing] = useState(false);
  const [sheet, setSheet] = useState<'many' | 'edit' | null>(null);
  const [editing, setEditing] = useState<LocationTable | null>(null);
  const [busy, setBusy] = useState(false);
  const [sheetError, setSheetError] = useState<string | null>(null);
  const [reorder, setReorder] = useState<string[] | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const list = useMemo(() => tables ?? [], [tables]);
  const zones = useMemo(() => tableZones(list), [list]);
  const ordered = useMemo(() => {
    if (!reorder) return list;
    const byId = new Map(list.map((tb) => [tb.id, tb]));
    return reorder
      .map((id, i) => {
        const tb = byId.get(id);
        return tb ? { ...tb, sort_order: i } : null;
      })
      .filter((tb): tb is LocationTable => !!tb);
  }, [list, reorder]);

  useEffect(() => {
    navigation.setOptions({
      title: locationName
        ? t('business.tables.titleAt', 'Tables · {{name}}', { name: locationName })
        : t('business.tables.title', 'Tables'),
      headerRight: () =>
        list.length > 1 ? (
          <Button
            testID="tables-reorder"
            compact
            mode="text"
            disabled={busy}
            onPress={() => (reorder ? void saveOrder() : setReorder(sortedIds(list)))}
          >
            {reorder ? t('business.tables.done', 'Done') : t('business.tables.reorder', 'Reorder')}
          </Button>
        ) : null,
    });
    // saveOrder reads the latest reorder state.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [navigation, locationName, list, reorder, busy, t]);

  const errorText = useCallback(
    (e: unknown) => {
      const copy = locationTableErrorCopy((e as { code?: string } | null)?.code);
      return copy ? t(copy.key, copy.fallback) : t('business.tables.saveFailed', 'Could not save. Try again.');
    },
    [t]
  );

  async function saveOrder() {
    if (!reorder) return;
    if (reorder.join() === sortedIds(list).join()) {
      setReorder(null);
      return;
    }
    setBusy(true);
    try {
      const next = await locationTablesService.reorder(locationId, reorder);
      locationTablesCache.set(locationId, next);
      setReorder(null);
      setToast(t('business.tables.orderSaved', 'Order saved.'));
    } catch (e) {
      setToast(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  const addMany = async (values: AddManyValues) => {
    setBusy(true);
    setSheetError(null);
    try {
      const res = await locationTablesService.bulkCreate(locationId, values);
      await locationTablesCache.load(locationId);
      setSheet(null);
      setToast(
        res.skipped.length
          ? t('business.tables.addedSkipped', 'Added {{count}}. Already had: {{names}}.', {
              count: res.tables.length,
              names: res.skipped.join(', '),
            })
          : t('business.tables.added', 'Added {{count}} tables.', { count: res.tables.length })
      );
    } catch (e) {
      setSheetError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  const saveOne = async (values: EditTableValues) => {
    setBusy(true);
    setSheetError(null);
    try {
      if (editing) {
        const updated = await locationTablesService.update(locationId, editing.id, values);
        locationTablesCache.update(locationId, (rows) =>
          rows.map((r) => (r.id === updated.id ? { ...r, ...updated, active_orders: r.active_orders } : r))
        );
      } else {
        const created = await locationTablesService.create(locationId, values);
        locationTablesCache.update(locationId, (rows) => [...rows, { ...created, active_orders: [] }]);
      }
      setSheet(null);
    } catch (e) {
      setSheetError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  const archive = async () => {
    if (!editing) return;
    setBusy(true);
    setSheetError(null);
    try {
      await locationTablesService.archive(locationId, editing.id);
      locationTablesCache.update(locationId, (rows) => rows.filter((r) => r.id !== editing.id));
      setSheet(null);
      setToast(t('business.tables.deleted', '{{name}} deleted.', { name: editing.name }));
    } catch (e) {
      setSheetError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  const openEdit = (table: LocationTable | null) => {
    setEditing(table);
    setSheetError(null);
    setSheet('edit');
  };
  const openMany = () => {
    setSheetError(null);
    setSheet('many');
  };

  const nextNumber = useMemo(() => {
    const nums = list.map((tb) => Number(/(\d+)\s*$/.exec(tb.name)?.[1] ?? NaN)).filter(Number.isFinite);
    return nums.length ? Math.max(...nums) + 1 : 1;
  }, [list]);

  const body =
    loading && tables == null ? (
      <View style={styles.center}>
        <ActivityIndicator />
      </View>
    ) : error && tables == null ? (
      <View style={[styles.center, { gap: spacing.sm, padding: spacing.lg }]}>
        <Text variant="bodyMedium" style={{ color: colors.text.secondary, textAlign: 'center' }}>
          {t('business.tables.loadFailed', 'Could not load your tables.')}
        </Text>
        <Button mode="outlined" onPress={() => void refresh()}>
          {t('common.retry', 'Retry')}
        </Button>
      </View>
    ) : list.length === 0 ? (
      <EmptyTables busy={busy} onBulk={addMany} onAddOne={() => openEdit(null)} />
    ) : (
      <ScrollView
        contentContainerStyle={{ padding: spacing.md, paddingBottom: 120 + insets.bottom, gap: spacing.md }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={async () => {
              setRefreshing(true);
              await refresh();
              setRefreshing(false);
            }}
          />
        }
      >
        <Text variant="bodyMedium" style={{ color: colors.text.secondary }}>
          {reorder
            ? t('business.tables.reorderHint', 'Use the arrows to move tables. Tap Done to save.')
            : t('business.tables.listHint', '{{count}} tables. They show up when you confirm an eat-in order.', {
                count: list.length,
              })}
        </Text>
        {groupTablesByZone(ordered).map((group, gi) => (
          <View key={group.zone ?? `none-${gi}`} style={{ gap: 4 }}>
            {group.zone ? (
              <Text variant="labelLarge" style={{ color: colors.text.secondary, fontWeight: '700' }}>
                {group.zone}
              </Text>
            ) : null}
            <View style={{ backgroundColor: colors.surface, borderRadius: 14, borderWidth: 1, borderColor: colors.divider }}>
              {group.tables.map((table, i) => (
                <TableRow
                  key={table.id}
                  table={table}
                  first={i === 0}
                  reordering={!!reorder}
                  onPress={() => openEdit(table)}
                  onMove={(delta) => setReorder(moveTable(ordered, table.id, delta))}
                />
              ))}
            </View>
          </View>
        ))}
      </ScrollView>
    );

  return (
    <View style={{ flex: 1, backgroundColor: colors.pageBackground }}>
      <LocationEditorBack onPress={() => navigation.goBack()} />
      {body}
      {list.length > 0 && !reorder ? (
        <View
          style={[
            styles.footer,
            { paddingBottom: Math.max(insets.bottom, spacing.md), backgroundColor: colors.surface, borderTopColor: colors.divider },
          ]}
        >
          <Button testID="tables-add-many" mode="outlined" style={{ flex: 1 }} contentStyle={{ minHeight: 48 }} onPress={openMany}>
            {t('business.tables.addMany', 'Add many')}
          </Button>
          <Button testID="tables-add-one" mode="contained" icon="plus" style={{ flex: 1 }} contentStyle={{ minHeight: 48 }} onPress={() => openEdit(null)}>
            {t('business.tables.addOne', 'Add table')}
          </Button>
        </View>
      ) : null}
      <AddManyTablesSheet
        visible={sheet === 'many'}
        zones={zones}
        defaultFrom={nextNumber}
        busy={busy}
        error={sheetError}
        onDismiss={() => setSheet(null)}
        onSubmit={(v) => void addMany(v)}
      />
      <EditTableSheet
        visible={sheet === 'edit'}
        table={editing}
        zones={zones}
        busy={busy}
        error={sheetError}
        onDismiss={() => setSheet(null)}
        onSave={(v) => void saveOne(v)}
        onArchive={() => void archive()}
      />
      <Snackbar visible={!!toast} onDismiss={() => setToast(null)} duration={3500}>
        {toast ?? ''}
      </Snackbar>
    </View>
  );
}

function sortedIds(tables: LocationTable[]): string[] {
  return [...tables]
    .sort((a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name))
    .map((tb) => tb.id);
}

function TableRow({
  table,
  first,
  reordering,
  onPress,
  onMove,
}: {
  table: LocationTable;
  first: boolean;
  reordering: boolean;
  onPress: () => void;
  onMove: (delta: -1 | 1) => void;
}) {
  const { t } = useTranslation();
  const { colors, spacing } = useTheme();
  const busy = busyOrderNumber(table);
  return (
    <Pressable
      testID={`table-row-${table.name}`}
      accessibilityRole="button"
      accessibilityLabel={t('business.tables.editA11y', 'Edit {{name}}', { name: table.name })}
      disabled={reordering}
      onPress={onPress}
      style={[
        styles.row,
        { paddingHorizontal: spacing.md, borderTopWidth: first ? 0 : StyleSheet.hairlineWidth, borderTopColor: colors.divider },
      ]}
    >
      <Text variant="titleMedium" style={{ fontWeight: '700', color: colors.text.primary, minWidth: 44 }} numberOfLines={1}>
        {table.name}
      </Text>
      <View style={{ flex: 1, flexDirection: 'row', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
        {busy ? (
          <View style={[styles.tag, { backgroundColor: colors.successTint }]}>
            <Text variant="labelSmall" style={{ color: colors.success.dark, fontWeight: '700' }}>
              {t('business.tables.inUse', 'In use · #{{number}}', { number: busy })}
            </Text>
          </View>
        ) : null}
        {table.seats ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
            <MaterialCommunityIcons name="account-multiple-outline" size={14} color={colors.text.secondary} />
            <Text variant="bodySmall" style={{ color: colors.text.secondary }}>
              {t('business.tables.seats', '{{count}} seats', { count: table.seats })}
            </Text>
          </View>
        ) : null}
      </View>
      {reordering ? (
        <View style={{ flexDirection: 'row' }}>
          <IconButton icon="arrow-up" size={20} onPress={() => onMove(-1)} accessibilityLabel={t('business.tables.moveUp', 'Move up')} />
          <IconButton icon="arrow-down" size={20} onPress={() => onMove(1)} accessibilityLabel={t('business.tables.moveDown', 'Move down')} />
        </View>
      ) : (
        <MaterialCommunityIcons name="pencil-outline" size={20} color={colors.text.secondary} />
      )}
    </Pressable>
  );
}

/** Empty: numbered bulk add first (most restaurants), then one table. */
function EmptyTables({
  busy,
  onBulk,
  onAddOne,
}: {
  busy: boolean;
  onBulk: (values: AddManyValues) => Promise<void>;
  onAddOne: () => void;
}) {
  const { t } = useTranslation();
  const { colors, spacing } = useTheme();
  const [from, setFrom] = useState('1');
  const [to, setTo] = useState('12');
  const check = checkBulk('', parseWholeNumber(from), parseWholeNumber(to));
  return (
    <ScrollView contentContainerStyle={{ padding: spacing.lg, gap: spacing.md }} keyboardShouldPersistTaps="handled">
      <View style={{ alignItems: 'center', gap: spacing.sm, paddingTop: spacing.lg }}>
        <View style={[styles.emptyIcon, { backgroundColor: colors.accent.tint }]}>
          <MaterialCommunityIcons name="table-furniture" size={36} color={colors.accent.text} />
        </View>
        <Text variant="titleLarge" style={{ fontWeight: '700', color: colors.text.primary }}>
          {t('business.tables.emptyTitle', 'Add your tables')}
        </Text>
        <Text variant="bodyMedium" style={{ color: colors.text.secondary, textAlign: 'center' }}>
          {t(
            'business.tables.emptyBody',
            'When an eat-in order comes in, you pick the table in one tap. The customer is told where to sit.'
          )}
        </Text>
      </View>
      <View style={[styles.emptyCard, { backgroundColor: colors.surface, borderColor: colors.divider }]}>
        <View style={{ flex: 1 }}>
          <Text variant="titleSmall" style={{ fontWeight: '700', color: colors.text.primary }}>
            {t('business.tables.numbered', 'Add numbered tables')}
          </Text>
          <Text variant="bodySmall" style={{ color: colors.text.secondary }}>
            {t('business.tables.numberedHint', 'e.g. tables 1 to 12')}
          </Text>
        </View>
        <TextInput testID="empty-from" mode="outlined" dense style={styles.num} keyboardType="number-pad" value={from} onChangeText={(v) => setFrom(v.replace(/\D/g, ''))} maxLength={4} />
        <Text style={{ color: colors.text.secondary }}>–</Text>
        <TextInput testID="empty-to" mode="outlined" dense style={styles.num} keyboardType="number-pad" value={to} onChangeText={(v) => setTo(v.replace(/\D/g, ''))} maxLength={4} />
      </View>
      <Button
        testID="tables-empty-bulk"
        mode="contained"
        loading={busy}
        disabled={busy || !check.ok}
        contentStyle={{ minHeight: 48 }}
        onPress={() =>
          check.ok &&
          void onBulk({ prefix: '', from: parseWholeNumber(from) as number, to: parseWholeNumber(to) as number, zone: null, seats: null })
        }
      >
        {check.ok
          ? t('business.tables.addCount', 'Add {{count}} tables', { count: check.count })
          : t('business.tables.addManyCta', 'Add tables')}
      </Button>
      <Button testID="tables-empty-one" mode="outlined" icon="plus" disabled={busy} contentStyle={{ minHeight: 48 }} onPress={onAddOne}>
        {t('business.tables.addOneLong', 'Add one table')}
      </Button>
      <Text variant="bodySmall" style={{ color: colors.text.secondary, textAlign: 'center' }}>
        {t('business.tables.optional', 'Tables are optional. Without them you can still type a table when you confirm.')}
      </Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56 },
  tag: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999 },
  footer: { position: 'absolute', left: 0, right: 0, bottom: 0, flexDirection: 'row', gap: 12, paddingHorizontal: 16, paddingTop: 12, borderTopWidth: StyleSheet.hairlineWidth },
  emptyIcon: { width: 72, height: 72, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  emptyCard: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 12, borderRadius: 14, borderWidth: 1 },
  num: { width: 64, textAlign: 'center' },
});
