import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { Button, IconButton, Switch, Text, TextInput } from 'react-native-paper';
import { AddInventoryLocationDialog } from '@/components/business/AddInventoryLocationDialog';
import { FoodAvailabilitySection } from '@/components/business/food/FoodAvailabilitySection';
import { ConfirmActionDialog } from '@/components/dialogs/ConfirmActionDialog';
import { useTheme } from '@/contexts/ThemeContext';
import { businessApi } from '@/services/businessApi';
import type { BusinessCatalogItem } from '@/types/business/items';
import { isCookedFoodItem } from '@/utils/businessFood';
import {
  lineIsLow,
  lineIsOut,
  locationStockTotals,
  planStockSave,
  setLineQuantity,
  setLocationActive,
  stepQuantity,
  stockDraftFrom,
  stockIssues,
  type LocationStockDraft,
  type StockLine,
} from '@/utils/items/priceStockPlan';
import { ItemEditorFrame } from './ItemEditorFrame';
import { sectionTitle } from './itemEditCopy';

type Props = {
  item: BusinessCatalogItem;
  presentation?: 'screen' | 'pane';
  onClose: () => void;
  onReload: () => void;
  onSaved: (message: string) => void;
  onMessage: (message: string) => void;
};

/** Stock per location: a Default line and one line per option, an on/off switch per location. */
export function ItemStockEditor({ item, presentation, onClose, onReload, onSaved, onMessage }: Props) {
  const { t } = useTranslation();
  const { colors, spacing, borderRadius } = useTheme();
  const [draft, setDraft] = useState<LocationStockDraft[]>(() => stockDraftFrom(item));
  const dirtyRef = useRef(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [removing, setRemoving] = useState<LocationStockDraft | null>(null);
  const [removeBusy, setRemoveBusy] = useState(false);
  const isFood = isCookedFoodItem(item);

  // A location added or removed reloads the item; keep the counts already typed.
  useEffect(() => {
    const fresh = stockDraftFrom(item);
    if (!dirtyRef.current) {
      setDraft(fresh);
      return;
    }
    setDraft((old) =>
      fresh.map((loc) => {
        const prev = old.find((l) => l.locationId === loc.locationId);
        if (!prev) return loc;
        return {
          ...loc,
          active: prev.active,
          lines: loc.lines.map((l) => prev.lines.find((p) => p.rowId && p.rowId === l.rowId) ?? l),
        };
      })
    );
  }, [item]);

  const edit = (next: LocationStockDraft[]) => {
    dirtyRef.current = true;
    setDraft(next);
  };

  const issues = stockIssues(draft);
  const ops = planStockSave(item, draft);
  const hasOptions = draft.some((loc) => loc.lines.length > 1);

  const save = async () => {
    if (issues.length) return;
    setSaving(true);
    setError(null);
    try {
      for (const op of ops) await businessApi.catalog.updateInventory(op.inventoryId, op.patch);
      dirtyRef.current = false;
      onSaved(t('business.itemEdit.stock.saved', 'Stock saved'));
    } catch {
      setError(t('business.itemEdit.stock.saveFailed', 'Couldn’t save every change. Check the counts and try again.'));
      onReload();
    } finally {
      setSaving(false);
    }
  };

  const removeLocation = async () => {
    if (!removing) return;
    setRemoveBusy(true);
    try {
      await businessApi.catalog.removeInventoryGroup(removing.rowIds);
      onMessage(t('business.itemEdit.stock.removed', { location: removing.locationName, defaultValue: 'Removed from {{location}}' }));
      onReload();
    } catch (caught: unknown) {
      onMessage(
        caught instanceof Error && caught.message
          ? caught.message
          : t('business.itemEdit.stock.removeFailed', 'Couldn’t remove it. To stop selling here, turn off “On sale here”.')
      );
      onReload();
    } finally {
      setRemoveBusy(false);
      setRemoving(null);
    }
  };

  const lineView = (loc: LocationStockDraft, l: StockLine, index: number) => {
    const name = l.variantId ? l.name : hasOptions ? t('business.itemEdit.price.defaultOption', 'Default') : null;
    const issue = l.rowId ? issues.find((i) => i.rowId === l.rowId)?.problem ?? null : null;
    const low = !issue && lineIsLow(l);
    const out = !issue && lineIsOut(l);
    return (
      <View
        key={l.rowId ?? `missing-${l.variantId}`}
        style={[styles.line, index > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.divider }]}
      >
        <View style={styles.lineTop}>
          <View style={styles.flex}>
            {name ? (
              <Text variant="bodyLarge" style={{ color: colors.text.primary }} numberOfLines={1}>
                {name}
              </Text>
            ) : (
              <Text variant="bodyLarge" style={{ color: colors.text.primary }}>
                {t('business.itemEdit.stock.inStock', 'In stock')}
              </Text>
            )}
            {l.rowId ? (
              <View style={styles.badges}>
                {low || out ? (
                  <Text
                    variant="labelSmall"
                    style={[
                      styles.badge,
                      {
                        color: out ? colors.error.main : colors.warning.dark,
                        backgroundColor: (out ? colors.error.main : colors.warning.main) + '1A',
                        borderRadius: borderRadius.sm,
                      },
                    ]}
                  >
                    {out ? t('business.itemEdit.stock.out', 'Sold out') : t('business.itemEdit.stock.low', 'Low')}
                  </Text>
                ) : null}
                {l.reserved > 0 ? (
                  <Text variant="bodySmall" style={{ color: colors.text.secondary }}>
                    {t('business.itemEdit.stock.reserved', { count: l.reserved, defaultValue: '{{count}} in open orders' })}
                  </Text>
                ) : null}
              </View>
            ) : (
              <Text variant="bodySmall" style={{ color: colors.text.secondary }}>
                {t('business.itemEdit.stock.notSetUp', 'Not set up here yet')}
              </Text>
            )}
          </View>
          {l.rowId ? (
            <View style={styles.stepper}>
              <IconButton
                icon="minus"
                mode="outlined"
                size={18}
                disabled={!loc.active}
                onPress={() => edit(setLineQuantity(draft, loc.locationId, l.rowId as string, stepQuantity(l.quantity, -1)))}
                accessibilityLabel={t('business.itemEdit.stock.removeOne', 'Remove one')}
              />
              <TextInput
                mode="outlined"
                dense
                value={l.quantity}
                onChangeText={(v) => edit(setLineQuantity(draft, loc.locationId, l.rowId as string, v))}
                keyboardType="number-pad"
                error={issue != null}
                disabled={!loc.active}
                style={styles.qty}
                contentStyle={styles.qtyText}
                accessibilityLabel={t('business.itemEdit.stock.countFor', { name: name ?? '', defaultValue: 'Stock for {{name}}' })}
                testID={`stock-qty-${l.rowId}`}
              />
              <IconButton
                icon="plus"
                mode="outlined"
                size={18}
                disabled={!loc.active}
                onPress={() => edit(setLineQuantity(draft, loc.locationId, l.rowId as string, stepQuantity(l.quantity, 1)))}
                accessibilityLabel={t('business.itemEdit.stock.addOne', 'Add one')}
              />
            </View>
          ) : null}
        </View>
        {issue ? (
          <Text variant="bodySmall" style={{ color: colors.error.main }}>
            {issue === 'invalid'
              ? t('business.itemEdit.stock.invalid', 'Enter a whole number')
              : t('business.itemEdit.stock.belowReserved', {
                  count: l.reserved,
                  defaultValue: 'Can’t be less than the {{count}} in open orders',
                })}
          </Text>
        ) : null}
      </View>
    );
  };

  return (
    <ItemEditorFrame
      title={sectionTitle(t, 'stock')}
      onClose={onClose}
      onSave={() => void save()}
      saving={saving}
      saveDisabled={ops.length === 0 || issues.length > 0}
      error={error}
      presentation={presentation}
      testID="item-stock-editor"
    >
      <Text variant="bodySmall" style={{ color: colors.text.secondary, marginBottom: spacing.md }}>
        {t('business.itemEdit.stock.hint', 'Count everything you have, including items set aside for open orders.')}
      </Text>
      {draft.length === 0 ? (
        <Text variant="bodyMedium" style={{ color: colors.text.secondary, marginBottom: spacing.md }}>
          {t('business.itemEdit.stock.noLocations', 'Not on sale at any location yet.')}
        </Text>
      ) : null}
      {draft.map((loc) => {
        const totals = locationStockTotals(loc);
        return (
          <View
            key={loc.locationId}
            style={[
              styles.card,
              {
                backgroundColor: colors.surface,
                borderColor: colors.divider,
                borderRadius: borderRadius.lg,
                padding: spacing.md,
                marginBottom: spacing.md,
              },
            ]}
            testID={`stock-location-${loc.locationId}`}
          >
            <View style={styles.head}>
              <MaterialCommunityIcons name="map-marker-outline" size={20} color={colors.text.secondary} />
              <View style={styles.flex}>
                <Text variant="titleMedium" style={{ color: colors.text.primary, fontWeight: '700' }} numberOfLines={1}>
                  {loc.locationName}
                </Text>
                <Text variant="bodySmall" style={{ color: colors.text.secondary }}>
                  {loc.active
                    ? t('business.itemEdit.stock.available', { count: totals.available, defaultValue: '{{count}} available' })
                    : t('business.itemEdit.stock.offHint', 'Customers can’t order it here.')}
                </Text>
              </View>
            </View>
            <View style={[styles.switchRow, { borderColor: colors.divider }]}>
              <Text variant="bodyMedium" style={[styles.flex, { color: colors.text.primary }]}>
                {t('business.itemEdit.stock.onSale', 'On sale here')}
              </Text>
              <Switch
                value={loc.active}
                onValueChange={(v) => edit(setLocationActive(draft, loc.locationId, v))}
                color={colors.primary.main}
                accessibilityLabel={`${t('business.itemEdit.stock.onSale', 'On sale here')} · ${loc.locationName}`}
                testID={`stock-active-${loc.locationId}`}
              />
            </View>
            {loc.lines.map((l, i) => lineView(loc, l, i))}
            {(isFood ||
              item.business_inventories?.some(
                (row) =>
                  row.business_location?.id === loc.locationId &&
                  row.business_location?.is_restaurant === true
              )) &&
            loc.parentId ? (
              <View style={{ marginTop: spacing.sm }}>
                <FoodAvailabilitySection key={`${item.id}-${loc.locationId}`} itemId={item.id} businessLocationId={loc.locationId} />
              </View>
            ) : null}
            <Button
              mode="text"
              compact
              icon="map-marker-off-outline"
              textColor={colors.error.main}
              style={styles.start}
              onPress={() => setRemoving(loc)}
              testID={`stock-remove-${loc.locationId}`}
            >
              {t('business.itemEdit.stock.removeLocation', 'Remove from this location')}
            </Button>
          </View>
        );
      })}
      <Button mode="outlined" icon="map-marker-plus-outline" onPress={() => setAddOpen(true)} testID="stock-add-location">
        {t('business.itemEdit.stock.addLocation', 'Add a location')}
      </Button>
      <AddInventoryLocationDialog
        visible={addOpen}
        item={item}
        onDismiss={() => setAddOpen(false)}
        onCreated={() => {
          onMessage(t('business.items.addToLocationSuccess', 'Stock added at location'));
          onReload();
        }}
      />
      <ConfirmActionDialog
        visible={removing != null}
        title={t('business.itemEdit.stock.removeTitle', { location: removing?.locationName ?? '', defaultValue: 'Remove from {{location}}?' })}
        message={t('business.itemEdit.stock.removeBody', 'Its stock here is removed. To only pause sales, turn off “On sale here”.')}
        cancelLabel={t('common.cancel', 'Cancel')}
        confirmLabel={t('business.itemEdit.stock.removeConfirm', 'Remove')}
        destructive
        loading={removeBusy}
        onDismiss={() => {
          if (!removeBusy) setRemoving(null);
        }}
        onConfirm={() => void removeLocation()}
      />
    </ItemEditorFrame>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  card: { borderWidth: StyleSheet.hairlineWidth },
  head: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 48,
    marginTop: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  line: { paddingVertical: 8 },
  lineTop: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  badges: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 2, flexWrap: 'wrap' },
  badge: { paddingHorizontal: 6, paddingVertical: 1, overflow: 'hidden' },
  stepper: { flexDirection: 'row', alignItems: 'center' },
  qty: { width: 64, height: 40 },
  qtyText: { textAlign: 'center' },
  start: { alignSelf: 'flex-start', marginTop: 4 },
});
