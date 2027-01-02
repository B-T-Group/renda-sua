import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { Button, IconButton, Menu, Text, TextInput } from 'react-native-paper';
import { ConfirmActionDialog } from '@/components/dialogs/ConfirmActionDialog';
import { VariantWizard } from '@/components/business/variants/VariantWizard';
import { useTheme } from '@/contexts/ThemeContext';
import { useAppealWithdrawConfirm } from '@/hooks/useAppealWithdrawConfirm';
import { useSellerCommissionRate, useSellerPickupCommissionRate } from '@/hooks/business/useSellerCommissionRate';
import { BuyerPriceLine, pickupBuyerPrice } from '@/components/business/BuyerPriceHint';
import { businessApi } from '@/services/businessApi';
import { updateBusinessItemWithAppealConfirm } from '@/services/businessItemFormService';
import type { BusinessCatalogItem } from '@/types/business/items';
import type { ItemVariant } from '@/types/business/itemVariant';
import { earnMoney } from '@/utils/agentHomeMode';
import { buyerPriceFromMerchant, computePriceEntryBreakdown, type CommissionPricingMode } from '@/utils/buyerPrice';
import { resolveItemLocationPricingMode } from '@/hooks/business/useLocationCommissionPricingMode';
import { priceCurrencyLabel } from '@/utils/aiProposalPrice';
import {
  effectivePrice,
  locationHasOwnPrices,
  parseAmount,
  planPriceSave,
  planVariants,
  priceDraftFrom,
  priceIssueFor,
  priceIssues,
  setBasePrice,
  setLocationBase,
  setLocationOverride,
  setOptionPrice,
  type LocationPriceDraft,
  type PriceDraft,
  type PriceIssue,
  type PriceOp,
} from '@/utils/items/priceStockPlan';
import { ItemEditorFrame } from './ItemEditorFrame';
import { sectionTitle } from './itemEditCopy';

type Props = {
  item: BusinessCatalogItem;
  businessId: string;
  presentation?: 'screen' | 'pane';
  note?: string | null;
  onClose: () => void;
  onReload: () => void;
  onSaved: (message: string) => void;
  onMessage: (message: string) => void;
};

async function runPriceOp(op: Exclude<PriceOp, { kind: 'item' }>): Promise<void> {
  if (op.kind === 'option') await businessApi.variants.update(op.variantId, { price: op.price });
  else if (op.kind === 'location') await businessApi.catalog.updateInventory(op.inventoryId, { selling_price: op.sellingPrice });
  else await businessApi.catalog.updateVariantPriceOverrides(op.inventoryId, op.overrides);
}

function AmountField({
  label,
  value,
  currency,
  problem,
  emptyHint,
  buyerLine,
  buyerCurrency,
  pricingMode,
  onChange,
  testID,
}: {
  label: string;
  value: string;
  /** Shown under an empty optional field: what customers pay instead. */
  emptyHint?: string;
  /** Price whose buyer price is shown under the field (option and location prices). */
  buyerLine?: string | number | null;
  /** ISO currency of the item (rounding and formatting of the buyer line). */
  buyerCurrency?: string | null;
  pricingMode?: CommissionPricingMode | null;
  currency: string;
  problem: PriceIssue['problem'] | null;
  onChange: (value: string) => void;
  testID?: string;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  return (
    <View style={styles.field}>
      <TextInput
        mode="outlined"
        label={label}
        value={value}
        onChangeText={onChange}
        keyboardType="decimal-pad"
        error={problem != null}
        right={<TextInput.Affix text={currency} />}
        testID={testID}
      />
      {problem ? (
        <Text variant="bodySmall" style={{ color: colors.error.main, marginTop: 2 }}>
          {problem === 'required'
            ? t('business.itemEdit.price.required', 'Enter a price')
            : t('business.itemEdit.price.invalid', 'Enter an amount above 0')}
        </Text>
      ) : emptyHint && value.trim() === '' ? (
        <Text variant="bodySmall" style={{ color: colors.text.secondary, marginTop: 2 }}>
          {emptyHint}
        </Text>
      ) : null}
      {buyerLine !== undefined && !problem ? (
        <BuyerPriceLine price={buyerLine} currency={buyerCurrency} pricingMode={pricingMode} />
      ) : null}
    </View>
  );
}

/** Default price, option prices and per-location prices. One Save; only changes are sent. */
export function ItemPriceEditor({ item, businessId, presentation, note, onClose, onReload, onSaved, onMessage }: Props) {
  const { t, i18n } = useTranslation();
  const { colors, spacing, borderRadius } = useTheme();
  const currency = priceCurrencyLabel(item.currency);
  const money = (n: number | null) => (n == null || Number.isNaN(n) ? '—' : earnMoney(n, item.currency, i18n.language));
  const variants = useMemo(() => planVariants(item) as ItemVariant[], [item]);
  const commissionPercent = useSellerCommissionRate();
  const pickupCommissionPercent = useSellerPickupCommissionRate();
  const [draft, setDraft] = useState<PriceDraft>(() => priceDraftFrom(item));
  const dirtyRef = useRef(false);
  const [open, setOpen] = useState<Set<string>>(
    () => new Set(draft.locations.filter((l) => locationHasOwnPrices(draft, l)).map((l) => l.locationId))
  );
  const [showErrors, setShowErrors] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const [wizard, setWizard] = useState<{ variant: ItemVariant | null } | null>(null);
  const [deleting, setDeleting] = useState<ItemVariant | null>(null);
  const [negotiationChoice, setNegotiationChoice] = useState<'default' | 'allow' | 'disallow'>(
    item.negotiation_enabled === true ? 'allow' : item.negotiation_enabled === false ? 'disallow' : 'default'
  );
  const [minOfferInput, setMinOfferInput] = useState<string>(
    item.min_negotiable_price != null ? String(item.min_negotiable_price) : ''
  );
  const [negChoiceDirty, setNegChoiceDirty] = useState(false);
  const [negMinDirty, setNegMinDirty] = useState(false);
  const negDirty = negChoiceDirty || negMinDirty;
  const clearNegDirty = () => {
    setNegChoiceDirty(false);
    setNegMinDirty(false);
  };
  const { confirmWithdraw, dialog: withdrawDialog } = useAppealWithdrawConfirm();

  // Options added or removed in the wizard reload the item; keep what was typed.
  useEffect(() => {
    const fresh = priceDraftFrom(item);
    if (!dirtyRef.current) {
      setDraft(fresh);
      return;
    }
    setDraft((old) => ({
      base: old.base,
      options: Object.fromEntries(Object.entries(fresh.options).map(([id, v]) => [id, old.options[id] ?? v])),
      locations: fresh.locations.map((loc) => {
        const prev = old.locations.find((l) => l.locationId === loc.locationId);
        return prev
          ? { ...loc, base: prev.base, overrides: Object.fromEntries(Object.entries(loc.overrides).map(([id, v]) => [id, prev.overrides[id] ?? v])) }
          : loc;
      }),
    }));
  }, [item]);

  const edit = (next: PriceDraft) => {
    dirtyRef.current = true;
    setDraft(next);
  };

  const issues = priceIssues(draft);
  const visibleIssues = showErrors ? issues : issues.filter((i) => i.problem === 'invalid');
  const ops = planPriceSave(item, draft);
  const hasOptions = variants.length > 0;
  const basePricingMode = resolveItemLocationPricingMode(item.business_inventories);
  const baseBreakdown = computePriceEntryBreakdown(
    parseAmount(draft.base),
    commissionPercent,
    item.currency,
    basePricingMode
  );
  const buyerPrice =
    basePricingMode === 'included_in_price'
      ? baseBreakdown?.buyerPrice ?? null
      : buyerPriceFromMerchant(parseAmount(draft.base), commissionPercent, item.currency);
  const pickupPrice = pickupBuyerPrice(
    parseAmount(draft.base),
    pickupCommissionPercent,
    buyerPrice,
    item.currency
  );
  const defaultLabel = t('business.itemEdit.price.defaultOption', 'Default');

  const save = async () => {
    if (issues.length) {
      setShowErrors(true);
      setError(null);
      return;
    }
    setSaving(true);
    setError(null);
    try {
      // The item price goes first: on a rejected item with a pending appeal the seller
      // confirms withdrawing it, and cancelling saves nothing.
      const itemOp = ops.find((op) => op.kind === 'item');
      const parsedMin = minOfferInput.trim() ? Number(minOfferInput.replace(/[\s,]/g, '')) : null;
      if (negMinDirty && parsedMin != null && (!Number.isFinite(parsedMin) || parsedMin <= 0)) {
        setError(t('priceNegotiation.itemSettings.invalidMinPrice', 'Minimum price must be a positive number.'));
        return;
      }
      const negPayload = negDirty && !item.is_cooked_food
        ? {
            ...(negChoiceDirty
              ? { negotiation_enabled: negotiationChoice === 'allow' ? true : negotiationChoice === 'disallow' ? false : null }
              : {}),
            ...(negMinDirty ? { min_negotiable_price: parsedMin } : {}),
          }
        : {};
      if (itemOp || (negDirty && !item.is_cooked_food)) {
        const saved = await updateBusinessItemWithAppealConfirm(
          item.id,
          { ...(itemOp ? { price: itemOp.price } : {}), ...negPayload },
          confirmWithdraw
        );
        if (!saved.ok) return;
        clearNegDirty();
      }
      for (const op of ops) if (op.kind !== 'item') await runPriceOp(op);
      dirtyRef.current = false;
      onSaved(t('business.itemEdit.price.saved', 'Prices saved'));
    } catch {
      setError(t('business.itemEdit.price.saveFailed', 'Couldn’t save every price. Check them and try again.'));
      onReload();
    } finally {
      setSaving(false);
    }
  };

  const removeOption = async () => {
    if (!deleting) return;
    try {
      await businessApi.variants.delete(deleting.id);
      onMessage(t('business.itemEdit.price.optionDeleted', 'Option deleted'));
      onReload();
    } catch (caught: unknown) {
      onMessage(caught instanceof Error ? caught.message : t('common.error', 'Something went wrong'));
    } finally {
      setDeleting(null);
    }
  };

  const showFirst = async (variant: ItemVariant) => {
    setMenuFor(null);
    try {
      await businessApi.variants.setDefault(variant.id);
      onReload();
    } catch (caught: unknown) {
      onMessage(caught instanceof Error ? caught.message : t('common.error', 'Something went wrong'));
    }
  };

  const toggle = (id: string) =>
    setOpen((cur) => {
      const next = new Set(cur);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const card = { backgroundColor: colors.surface, borderColor: colors.divider, borderRadius: borderRadius.lg, padding: spacing.md, marginBottom: spacing.md };

  const locationRow = (loc: LocationPriceDraft) => {
    const own = locationHasOwnPrices(draft, loc);
    const locPricingMode = resolveItemLocationPricingMode(item.business_inventories, loc.locationId);
    const expanded = open.has(loc.locationId);
    return (
      <View key={loc.locationId} style={[styles.locRow, { borderTopColor: colors.divider }]}>
        <Pressable
          onPress={() => toggle(loc.locationId)}
          accessibilityRole="button"
          accessibilityState={{ expanded }}
          style={styles.locHead}
          testID={`price-location-${loc.locationId}`}
        >
          <MaterialCommunityIcons name="map-marker-outline" size={18} color={colors.text.secondary} />
          <View style={styles.flex}>
            <Text variant="bodyLarge" style={{ color: colors.text.primary }} numberOfLines={1}>
              {loc.locationName}
            </Text>
            <Text variant="bodySmall" style={{ color: own ? colors.primary.main : colors.text.secondary }}>
              {own
                ? t('business.itemEdit.price.ownPrices', 'Own prices here')
                : t('business.itemEdit.price.usualPrices', 'Usual prices')}
              {' · '}
              {money(effectivePrice(draft, loc, null))}
            </Text>
          </View>
          <MaterialCommunityIcons name={expanded ? 'chevron-up' : 'chevron-down'} size={22} color={colors.text.secondary} />
        </Pressable>
        {expanded ? (
          <View style={{ paddingTop: spacing.sm }}>
            <AmountField
              label={hasOptions ? defaultLabel : t('business.itemEdit.price.priceHere', 'Price here')}
              value={loc.base}
              currency={currency}
              problem={priceIssueFor(visibleIssues, { kind: 'location', locationId: loc.locationId })}
              onChange={(v) => edit(setLocationBase(draft, loc.locationId, v))}
              testID={`price-location-base-${loc.locationId}`}
              buyerLine={loc.base}
              buyerCurrency={item.currency}
              pricingMode={locPricingMode}
            />
            {variants.map((v) => {
              const inherited = inheritedPrice(draft, loc, v.id);
              return (
                <AmountField
                  key={v.id}
                  label={v.name}
                  value={loc.overrides[v.id] ?? ''}
                  emptyHint={t('business.itemEdit.price.usualPrice', { price: money(inherited), defaultValue: 'Usual price · {{price}}' })}
                  currency={currency}
                  problem={priceIssueFor(visibleIssues, { kind: 'override', locationId: loc.locationId, variantId: v.id })}
                  onChange={(value) => edit(setLocationOverride(draft, loc.locationId, v.id, value))}
                  buyerLine={loc.overrides[v.id] ?? ''}
                  buyerCurrency={item.currency}
                />
              );
            })}
            {own ? (
              <Button
                mode="text"
                compact
                style={styles.start}
                onPress={() => {
                  let next = setLocationBase(draft, loc.locationId, draft.base);
                  for (const v of variants) next = setLocationOverride(next, loc.locationId, v.id, '');
                  edit(next);
                }}
              >
                {t('business.itemEdit.price.useUsual', 'Use the usual prices here')}
              </Button>
            ) : null}
          </View>
        ) : null}
      </View>
    );
  };

  return (
    <ItemEditorFrame
      title={sectionTitle(t, 'price')}
      onClose={onClose}
      onSave={() => void save()}
      saving={saving}
      saveDisabled={ops.length === 0 && !negDirty && issues.length === 0}
      note={note}
      error={error}
      presentation={presentation}
      testID="item-price-editor"
    >
      <View style={[styles.card, card]}>
        <AmountField
          label={hasOptions ? t('business.itemEdit.price.defaultPrice', 'Default price') : t('business.itemEdit.price.price', 'Price')}
          value={draft.base}
          currency={currency}
          problem={priceIssueFor(visibleIssues, { kind: 'base' })}
          onChange={(v) => edit(setBasePrice(draft, v))}
          testID="price-base"
        />
        <Text variant="bodySmall" style={{ color: colors.text.secondary }}>
          {basePricingMode === 'included_in_price'
            ? commissionPercent != null
              ? t('business.itemEdit.price.includedPriceHintWithRate', 'Enter the price buyers will see (includes Rendasua’s {{rate}}% commission).', { rate: commissionPercent })
              : t('business.itemEdit.price.includedPriceHint', 'Enter the price buyers will see (includes Rendasua’s commission).')
            : t('business.itemEdit.price.priceHint', "Enter your price, without Rendasua's commission. We add our commission at checkout.")}
          {hasOptions
            ? ' ' + t('business.itemEdit.price.defaultHint', 'For the Default option, and for options without their own price. Changing it updates every location.')
            : ''}
        </Text>
        {basePricingMode === 'included_in_price' && baseBreakdown != null && commissionPercent != null ? (
          <View
            style={[styles.buyerBoxOuter, { backgroundColor: colors.primarySubtle, borderRadius: borderRadius.md, padding: spacing.md, gap: 6 }]}
            testID="price-included-breakdown"
          >
            <View style={styles.buyerBox}>
              <Text variant="bodySmall" style={[styles.flex, { color: colors.text.secondary }]}>
                {t('business.itemEdit.price.buyerSeesLabel', 'Price shown to buyers')}
              </Text>
              <Text variant="bodySmall" style={[styles.buyerTitle, { color: colors.text.primary }]}>
                {money(baseBreakdown.buyerPrice)}
              </Text>
            </View>
            <View style={styles.buyerBox}>
              <Text variant="bodySmall" style={[styles.flex, { color: colors.text.secondary }]}>
                {t('business.itemEdit.price.rendasuaCommissionLabel', 'Rendasua commission ({{rate}}%)', { rate: commissionPercent })}
              </Text>
              <Text variant="bodySmall" style={[styles.buyerTitle, { color: colors.text.primary }]}>
                {'−' + money(baseBreakdown.commissionAmount)}
              </Text>
            </View>
            <View style={[styles.buyerBox, { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.divider, paddingTop: 6 }]}>
              <Text variant="titleSmall" style={[styles.flex, styles.buyerTitle, { color: colors.primary.main }]}>
                {t('business.itemEdit.price.youReceive', 'You receive')}
              </Text>
              <Text variant="titleMedium" style={[styles.buyerAmount, { color: colors.primary.main }]}>
                {money(baseBreakdown.merchantNet)}
              </Text>
            </View>
          </View>
        ) : buyerPrice != null ? (
          <View
            style={[styles.buyerBoxOuter, { backgroundColor: colors.primarySubtle, borderRadius: borderRadius.md, padding: spacing.md }]}
            testID="price-buyers-will-see"
            accessible
            accessibilityLabel={
              pickupPrice != null
                ? t(
                    'business.itemEdit.price.buyersWillSeeBoth',
                    'Buyers will see {{delivery}} for delivery, {{pickup}} for pickup or eat-in',
                    { delivery: money(buyerPrice), pickup: money(pickupPrice) }
                  )
                : `${t('business.itemEdit.price.buyersWillSee', 'Buyers will see')}: ${money(buyerPrice)}`
            }
          >
            <View style={styles.buyerBox}>
            <View style={styles.flex}>
              <Text variant="titleSmall" style={[styles.buyerTitle, { color: colors.primary.main }]}>
                {t('business.itemEdit.price.buyersWillSee', 'Buyers will see')}
              </Text>
              <Text variant="bodySmall" style={{ color: colors.primary.main }}>
                {t('business.itemEdit.price.buyersWillSeeSub', 'Your price + Rendasua commission')}
              </Text>
            </View>
              <Text variant="titleMedium" style={[styles.buyerAmount, { color: colors.primary.main }]}>
                {money(buyerPrice)}
              </Text>
            </View>
            {pickupPrice != null ? (
              <Text
                variant="bodySmall"
                style={{ color: colors.primary.main, textAlign: 'right', marginTop: 4 }}
                testID="price-buyers-will-see-pickup"
              >
                {t('business.itemEdit.price.pickupLine', '{{price}} for pickup or eat-in', {
                  price: money(pickupPrice),
                })}
              </Text>
            ) : null}
          </View>
        ) : null}
      </View>

      <View style={[styles.card, card]}>
        <Text variant="titleMedium" style={[styles.heading, { color: colors.text.primary }]}>
          {t('business.itemEdit.price.optionsTitle', 'Options')}
        </Text>
        <Text variant="bodySmall" style={{ color: colors.text.secondary, marginBottom: spacing.sm }}>
          {hasOptions
            ? t('business.itemEdit.price.optionsHint', 'Sizes, colours or packs. Leave a price empty to use the Default price.')
            : t('business.itemEdit.price.optionsEmpty', 'Sell it in sizes, colours or packs? Add an option. Each has its own price and stock.')}
        </Text>
        {hasOptions ? (
          <View style={[styles.optionRow, { borderBottomColor: colors.divider }]}>
            <Text variant="bodyLarge" style={[styles.flex, { color: colors.text.primary }]}>
              {defaultLabel}
            </Text>
            <Text variant="bodyLarge" style={{ color: colors.text.secondary }}>
              {money(parseAmount(draft.base))}
            </Text>
          </View>
        ) : null}
        {variants.map((v) => (
          <View key={v.id} style={[styles.optionRow, { borderBottomColor: colors.divider }]}>
            <View style={styles.flex}>
              <View style={styles.optionName}>
                <Text variant="bodyLarge" style={{ color: colors.text.primary, flexShrink: 1 }} numberOfLines={1}>
                  {v.name}
                </Text>
                {v.is_default ? (
                  <Text variant="labelSmall" style={{ color: colors.primary.main }}>
                    {t('business.itemEdit.price.shownFirst', 'Shown first')}
                  </Text>
                ) : null}
              </View>
              <AmountField
                label={t('business.itemEdit.price.optionPrice', 'Price')}
                value={draft.options[v.id] ?? ''}
                emptyHint={t('business.itemEdit.price.sameAsDefault', { price: money(parseAmount(draft.base)), defaultValue: 'Same as Default · {{price}}' })}
                currency={currency}
                problem={priceIssueFor(visibleIssues, { kind: 'option', variantId: v.id })}
                onChange={(value) => edit(setOptionPrice(draft, v.id, value))}
                testID={`price-option-${v.id}`}
                buyerLine={draft.options[v.id] ?? ''}
                buyerCurrency={item.currency}
              />
            </View>
            <Menu
              visible={menuFor === v.id}
              onDismiss={() => setMenuFor(null)}
              anchor={
                <IconButton
                  icon="dots-vertical"
                  onPress={() => setMenuFor(v.id)}
                  testID={`price-option-menu-${v.id}`}
                  accessibilityLabel={t('business.itemEdit.price.optionActions', 'Option actions')}
                />
              }
            >
              <Menu.Item
                leadingIcon="pencil-outline"
                title={t('business.itemEdit.price.editOption', 'Edit name and photos')}
                onPress={() => {
                  setMenuFor(null);
                  setWizard({ variant: v });
                }}
              />
              {!v.is_default ? (
                <Menu.Item leadingIcon="arrow-up" title={t('business.itemEdit.price.showFirst', 'Show first to customers')} onPress={() => void showFirst(v)} />
              ) : null}
              <Menu.Item
                leadingIcon="delete-outline"
                title={t('business.itemEdit.price.deleteOption', 'Delete option')}
                onPress={() => {
                  setMenuFor(null);
                  setDeleting(v);
                }}
              />
            </Menu>
          </View>
        ))}
        <Button mode="outlined" icon="plus" style={{ marginTop: spacing.sm }} onPress={() => setWizard({ variant: null })} testID="price-add-option">
          {t('business.itemEdit.price.addOption', 'Add an option')}
        </Button>
      </View>

      {draft.locations.length > 0 ? (
        <View style={[styles.card, card]}>
          <Text variant="titleMedium" style={[styles.heading, { color: colors.text.primary }]}>
            {t('business.itemEdit.price.byLocationTitle', 'Price by location')}
          </Text>
          <Text variant="bodySmall" style={{ color: colors.text.secondary, marginBottom: spacing.xs }}>
            {t('business.itemEdit.price.byLocationHint', 'Charge a different price at one location. Open it to change it.')}
          </Text>
          {draft.locations.map(locationRow)}
        </View>
      ) : (
        <Text variant="bodySmall" style={{ color: colors.text.secondary }}>
          {t('business.itemEdit.price.noLocations', 'Add the item to a location in Stock by location to sell it.')}
        </Text>
      )}

      <VariantWizard
        visible={wizard != null}
        item={item}
        businessId={businessId}
        variant={wizard?.variant ?? null}
        onDismiss={() => setWizard(null)}
        onSaved={onReload}
        onMessage={onMessage}
      />
      <ConfirmActionDialog
        visible={deleting != null}
        title={t('business.itemEdit.price.deleteOptionTitle', 'Delete this option?')}
        message={t('business.itemEdit.price.deleteOptionBody', {
          name: deleting?.name ?? '',
          defaultValue: '{{name}}, its photos and its stock will be removed.',
        })}
        cancelLabel={t('common.cancel', 'Cancel')}
        confirmLabel={t('common.delete', 'Delete')}
        destructive
        onDismiss={() => setDeleting(null)}
        onConfirm={() => void removeOption()}
      />
      {withdrawDialog}
    
      <View style={[styles.card, card]} testID="item-offer-settings-card">
        <Text variant="titleMedium" style={[styles.heading, { color: colors.text.primary }]}>
          {t('priceNegotiation.itemSettings.title', 'Receive offers on this item')}
        </Text>
        {item.is_cooked_food ? (
          <Text variant="bodySmall" style={{ color: colors.text.secondary }}>
            {t('priceNegotiation.locationSettings.restaurantExcluded', 'Restaurant items never accept offers.')}
          </Text>
        ) : (
          <View style={{ gap: 8 }}>
            {(
              [
                {
                  key: 'default',
                  title: t('priceNegotiation.itemSettings.useLocationDefault', 'Use location default'),
                  sub: t('priceNegotiation.itemSettings.useLocationDefaultSub', 'Follows the location’s offer setting.'),
                },
                {
                  key: 'allow',
                  title: t('priceNegotiation.itemSettings.allow', 'Allow offers on this item'),
                  sub: t('priceNegotiation.itemSettings.allowSub', 'Works even if the location default is off.'),
                },
                {
                  key: 'disallow',
                  title: t('priceNegotiation.itemSettings.disallow', 'Don’t allow offers on this item'),
                  sub: t('priceNegotiation.itemSettings.disallowSub', 'Buyers can only order at your listed price.'),
                },
              ] as const
            ).map((opt) => {
              const selected = negotiationChoice === opt.key;
              return (
                <Pressable
                  key={opt.key}
                  onPress={() => {
                    setNegotiationChoice(opt.key);
                    setNegChoiceDirty(true);
                  }}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 10,
                    padding: 12,
                    borderRadius: borderRadius.md,
                    borderWidth: 1.5,
                    borderColor: selected ? colors.primary.main : colors.divider,
                    backgroundColor: selected ? colors.primarySubtle : colors.surface,
                  }}
                >
                  <MaterialCommunityIcons
                    name={selected ? 'radiobox-marked' : 'radiobox-blank'}
                    size={20}
                    color={selected ? colors.primary.main : colors.text.secondary}
                  />
                  <View style={{ flex: 1 }}>
                    <Text variant="bodyMedium" style={{ color: colors.text.primary, fontWeight: '600' }}>
                      {opt.title}
                    </Text>
                    <Text variant="bodySmall" style={{ color: colors.text.secondary }}>
                      {opt.sub}
                    </Text>
                  </View>
                </Pressable>
              );
            })}

            {negotiationChoice !== 'disallow' ? (
              <View style={{ marginTop: 6, gap: 4 }}>
                <Text variant="labelLarge" style={{ color: colors.text.primary, fontWeight: '600' }}>
                  {t('priceNegotiation.itemSettings.minPriceLabel', 'Minimum price (optional)')}
                </Text>
                <TextInput
                  mode="outlined"
                  value={minOfferInput}
                  onChangeText={(v) => {
                    setMinOfferInput(v);
                    setNegMinDirty(true);
                  }}
                  keyboardType="decimal-pad"
                  placeholder={t('priceNegotiation.itemSettings.minPricePlaceholder', 'Leave blank for no minimum')}
                  right={<TextInput.Affix text={currency} />}
                  testID="item-min-negotiable-price"
                />
                <Text variant="bodySmall" style={{ color: colors.text.secondary }}>
                  {t(
                    'priceNegotiation.itemSettings.minPriceHint',
                    'Only you can see this. Lower offers are declined politely. Leave blank for no minimum.'
                  )}
                </Text>
              </View>
            ) : null}
          </View>
        )}
      </View>
</ItemEditorFrame>
  );
}

function inheritedPrice(draft: PriceDraft, loc: LocationPriceDraft, variantId: string): number | null {
  return effectivePrice(draft, { ...loc, overrides: { ...loc.overrides, [variantId]: '' } }, variantId);
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  card: { borderWidth: StyleSheet.hairlineWidth },
  heading: { fontWeight: '700', marginBottom: 2 },
  field: { marginBottom: 8 },
  optionRow: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingVertical: 8, borderBottomWidth: StyleSheet.hairlineWidth },
  optionName: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 4 },
  locRow: { borderTopWidth: StyleSheet.hairlineWidth, paddingVertical: 10 },
  locHead: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44 },
  start: { alignSelf: 'flex-start' },
  buyerBoxOuter: { marginTop: 12 },
  buyerBox: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  buyerTitle: { fontWeight: '700' },
  buyerAmount: { fontWeight: '800' },
});
