import { useMemo, useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { Chip, Switch, Text, TextInput } from 'react-native-paper';
import { ProductTaxCategoryField } from '@/components/business/ProductTaxCategoryField';
import { useTheme } from '@/contexts/ThemeContext';
import { STRIPE_TAX_CODE_GENERAL_TANGIBLE } from '@/hooks/business/useStripeTaxCodes';
import { useAppealWithdrawConfirm } from '@/hooks/useAppealWithdrawConfirm';
import { useIsStripeRail } from '@/hooks/useIsStripeRail';
import { updateBusinessItemWithAppealConfirm } from '@/services/businessItemFormService';
import type { BusinessCatalogItem } from '@/types/business/items';
import { priceCurrencyLabel } from '@/utils/aiProposalPrice';
import {
  buildDeliveryPayload,
  deliveryContext,
  deliveryErrors,
  deliveryValuesFromItem,
  type DeliveryError,
  type DeliveryValues,
} from '@/utils/items/itemDeliveryForm';
import { ItemEditorFrame } from './ItemEditorFrame';
import { useKeyboardFieldNavigation } from '../../../hooks/useKeyboardFieldNavigation';

type Props = {
  item: BusinessCatalogItem;
  note?: string | null;
  presentation?: 'screen' | 'pane';
  onClose: () => void;
  onSaved: (message: string) => void;
};

function Group({ title, children }: { title: string; children: ReactNode }) {
  const { colors, spacing } = useTheme();
  return (
    <View style={{ marginBottom: spacing.lg }}>
      <Text variant="labelLarge" style={{ color: colors.text.secondary, fontWeight: '700', marginBottom: spacing.xs }}>
        {title}
      </Text>
      {children}
    </View>
  );
}

function SwitchRow({
  icon,
  label,
  hint,
  value,
  onChange,
  testID,
  children,
}: {
  icon: string;
  label: string;
  hint: string;
  value: boolean;
  onChange: (next: boolean) => void;
  testID: string;
  children?: ReactNode;
}) {
  const { colors, spacing, borderRadius } = useTheme();
  return (
    <View
      style={[
        styles.card,
        { borderColor: colors.divider, borderRadius: borderRadius.md, backgroundColor: colors.surface, padding: spacing.sm, marginBottom: spacing.xs },
      ]}
    >
      <View style={styles.row}>
        <MaterialCommunityIcons name={icon as never} size={22} color={value ? colors.primary.main : colors.text.secondary} />
        <View style={styles.flex}>
          <Text variant="titleSmall" style={{ fontWeight: '700', color: colors.text.primary }}>
            {label}
          </Text>
          <Text variant="bodySmall" style={{ color: colors.text.secondary }}>
            {hint}
          </Text>
        </View>
        <Switch value={value} onValueChange={onChange} accessibilityLabel={label} testID={testID} />
      </View>
      {value && children ? <View style={{ marginTop: spacing.sm }}>{children}</View> : null}
    </View>
  );
}

function FieldError({ text }: { text: string | null }) {
  const { colors } = useTheme();
  return text ? (
    <Text variant="bodySmall" style={{ color: colors.error.main, marginTop: 2 }}>
      {text}
    </Text>
  ) : null;
}

/** Delivery & payment: how customers get the item, how they pay, order limits, handling. One Save. */
export function ItemDeliveryEditor({ item, note, presentation, onClose, onSaved }: Props) {
  const { t } = useTranslation();
  const { colors, spacing, borderRadius } = useTheme();
  const { isStripeRail } = useIsStripeRail();
  const ctx = useMemo(() => deliveryContext(item, isStripeRail), [item, isStripeRail]);
  const [values, setValues] = useState<DeliveryValues>(() => deliveryValuesFromItem(item));
  const [showErrors, setShowErrors] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const keyboard = useKeyboardFieldNavigation([
    { name: 'shippingPrice', available: values.shipping },
    { name: 'deposit', available: !ctx.isFood && values.deposit },
    { name: 'minQty', available: !ctx.isFood },
    { name: 'maxQty' },
  ]);
  const { confirmWithdraw, dialog: withdrawDialog } = useAppealWithdrawConfirm();
  const patch = <K extends keyof DeliveryValues>(key: K, value: DeliveryValues[K]) => {
    setError(null);
    setValues((prev) => ({ ...prev, [key]: value }));
  };
  const digits = (v: string) => v.replace(/[^0-9]/g, '');

  const problems = deliveryErrors(values, ctx);
  const has = (key: DeliveryError) => showErrors && problems.includes(key);
  const message = (key: DeliveryError): string => {
    switch (key) {
      case 'shippingPrice':
        return t('business.itemEdit.delivery.errors.shippingPrice', 'Enter a shipping price. Use 0 for free shipping.');
      case 'depositPercent':
        return t('business.itemEdit.delivery.errors.depositPercent', 'Enter a whole number from 1 to 25.');
      case 'minQty':
        return t('business.itemEdit.delivery.errors.minQty', 'Enter 1 or more.');
      default:
        return t('business.itemEdit.delivery.errors.maxQty', 'Enter a number at least as big as the minimum, or leave it empty.');
    }
  };

  const save = async () => {
    if (problems.length) {
      setShowErrors(true);
      setError(t('business.itemEdit.delivery.errors.fix', 'Check the highlighted field.'));
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const saved = await updateBusinessItemWithAppealConfirm(item.id, buildDeliveryPayload(values, ctx), confirmWithdraw);
      if (saved.ok) onSaved(t('business.itemEdit.delivery.saved', 'Delivery & payment saved'));
    } catch (caught: unknown) {
      setError(caught instanceof Error ? caught.message : t('business.itemEdit.delivery.saveFailed', 'Couldn’t save. Try again.'));
    } finally {
      setSaving(false);
    }
  };

  const currency = priceCurrencyLabel(ctx.currency);
  const handling: Array<{ key: 'fragile' | 'perishable' | 'specialHandling'; label: string }> = [
    { key: 'fragile', label: t('business.itemEdit.delivery.fragile', 'Fragile') },
    { key: 'perishable', label: t('business.itemEdit.delivery.perishable', 'Perishable') },
    { key: 'specialHandling', label: t('business.itemEdit.delivery.specialHandling', 'Handle with care') },
  ];

  return (
    <ItemEditorFrame
      title={t('business.itemEdit.sections.delivery', 'Delivery & payment')}
      onClose={onClose}
      onSave={() => void save()}
      saving={saving}
      note={note}
      error={error}
      presentation={presentation}
      testID="item-delivery-editor"
    >
      <Group title={t('business.itemEdit.delivery.howTitle', 'How customers get it')}>
        <View
          style={[
            styles.card,
            styles.row,
            { borderColor: colors.divider, borderRadius: borderRadius.md, padding: spacing.sm, marginBottom: spacing.xs, backgroundColor: colors.surfaceInput },
          ]}
          testID="item-delivery-rendasua"
        >
          <MaterialCommunityIcons name="truck-delivery-outline" size={22} color={colors.primary.main} />
          <View style={styles.flex}>
            <Text variant="titleSmall" style={{ fontWeight: '700', color: colors.text.primary }}>
              {t('business.itemEdit.delivery.rendasua', 'Delivery by Rendasua')}
            </Text>
            <Text variant="bodySmall" style={{ color: colors.text.secondary }}>
              {t('business.itemEdit.delivery.rendasuaHint', 'Always on where we deliver. Nothing to set up.')}
            </Text>
          </View>
          <MaterialCommunityIcons name="check-circle" size={20} color={colors.success.main} />
        </View>
        <SwitchRow
          icon="storefront-outline"
          label={t('business.itemEdit.delivery.pickup', 'Store pickup')}
          hint={t('business.itemEdit.delivery.pickupHint', 'Customers collect it at your store and pay there.')}
          value={values.pickup}
          onChange={(v) => patch('pickup', v)}
          testID="item-delivery-pickup"
        />
        <SwitchRow
          icon="package-variant-closed"
          label={t('business.itemEdit.delivery.shipping', 'Shipping')}
          hint={t('business.itemEdit.delivery.shippingHint', 'Send it by courier for a fixed price.')}
          value={values.shipping}
          onChange={(v) => patch('shipping', v)}
          testID="item-delivery-shipping"
        >
          <TextInput
            {...keyboard('shippingPrice')}
            mode="outlined"
            dense
            label={t('business.itemEdit.delivery.shippingPrice', 'Shipping price')}
            value={values.shippingPrice}
            onChangeText={(v) => patch('shippingPrice', v.replace(/[^0-9.]/g, ''))}
            keyboardType="decimal-pad"
            error={has('shippingPrice')}
            right={<TextInput.Affix text={currency} />}
            testID="item-delivery-shipping-price"
          />
          {has('shippingPrice') ? (
            <FieldError text={message('shippingPrice')} />
          ) : (
            <Text variant="bodySmall" style={{ color: colors.text.secondary, marginTop: 2 }}>
              {t('business.itemEdit.delivery.shippingFree', 'Use 0 for free shipping.')}
            </Text>
          )}
        </SwitchRow>
      </Group>

      <Group title={t('business.itemEdit.delivery.payTitle', 'Payment')}>
        {!ctx.isStripeRail ? (
          <SwitchRow
            icon="cash"
            label={t('business.itemEdit.delivery.payAtDelivery', 'Pay at delivery')}
            hint={t('business.itemEdit.delivery.payAtDeliveryHint', 'Customers can pay when the item reaches them.')}
            value={values.payAtDelivery}
            onChange={(v) => patch('payAtDelivery', v)}
            testID="item-delivery-pay-at-delivery"
          />
        ) : null}
        {!ctx.isFood ? (
          <SwitchRow
            icon="percent-outline"
            label={t('business.itemEdit.delivery.deposit', 'Ask for a deposit')}
            hint={t('business.itemEdit.delivery.depositHint', 'Customers who pay at delivery or pickup pay part of the price first.')}
            value={values.deposit}
            onChange={(v) => patch('deposit', v)}
            testID="item-delivery-deposit"
          >
            <TextInput
              {...keyboard('deposit')}
              mode="outlined"
              dense
              label={t('business.itemEdit.delivery.depositPercent', 'Deposit')}
              value={values.depositPercent}
              onChangeText={(v) => patch('depositPercent', digits(v))}
              keyboardType="number-pad"
              error={has('depositPercent')}
              right={<TextInput.Affix text="%" />}
              style={styles.short}
              testID="item-delivery-deposit-percent"
            />
            {has('depositPercent') ? (
              <FieldError text={message('depositPercent')} />
            ) : (
              <Text variant="bodySmall" style={{ color: colors.text.secondary, marginTop: 2 }}>
                {t('business.itemEdit.delivery.depositRange', 'From 1 to 25 %.')}
              </Text>
            )}
          </SwitchRow>
        ) : null}
        {ctx.isStripeRail ? (
          <ProductTaxCategoryField
            value={values.taxCodeId ?? STRIPE_TAX_CODE_GENERAL_TANGIBLE}
            selectedLabel={values.taxCodeId === item.stripe_tax_code_id ? item.stripe_tax_code?.name : null}
            onChange={(id) => patch('taxCodeId', id)}
          />
        ) : null}
      </Group>

      <Group title={t('business.itemEdit.delivery.limitsTitle', 'Quantity per order')}>
        <View style={[styles.row, { alignItems: 'flex-start' }]}>
          {!ctx.isFood ? (
            <View style={styles.flex}>
              <TextInput
                {...keyboard('minQty')}
                mode="outlined"
                dense
                label={t('business.itemEdit.delivery.minQty', 'Minimum')}
                value={values.minQty}
                onChangeText={(v) => patch('minQty', digits(v))}
                keyboardType="number-pad"
                error={has('minQty')}
                testID="item-delivery-min"
              />
              <FieldError text={has('minQty') ? message('minQty') : null} />
            </View>
          ) : null}
          <View style={styles.flex}>
            <TextInput
              {...keyboard('maxQty')}
              mode="outlined"
              dense
              label={t('business.itemEdit.delivery.maxQty', 'Maximum')}
              placeholder={t('business.itemEdit.delivery.noLimit', 'No limit')}
              value={values.maxQty}
              onChangeText={(v) => patch('maxQty', digits(v))}
              keyboardType="number-pad"
              error={has('maxQty')}
              testID="item-delivery-max"
            />
            {has('maxQty') ? (
              <FieldError text={message('maxQty')} />
            ) : (
              <Text variant="bodySmall" style={{ color: colors.text.secondary, marginTop: 2 }}>
                {t('business.itemEdit.delivery.maxHint', 'Leave empty for no limit.')}
              </Text>
            )}
          </View>
        </View>
      </Group>

      <Group title={t('business.itemEdit.delivery.handlingTitle', 'Tell the driver')}>
        <View style={styles.chips}>
          {handling.map(({ key, label }) => (
            <Chip
              key={key}
              selected={values[key]}
              showSelectedCheck
              mode={values[key] ? 'flat' : 'outlined'}
              onPress={() => patch(key, !values[key])}
              accessibilityState={{ selected: values[key] }}
              testID={`item-delivery-${key}`}
            >
              {label}
            </Chip>
          ))}
        </View>
      </Group>
      {withdrawDialog}
    </ItemEditorFrame>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: StyleSheet.hairlineWidth },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  flex: { flex: 1 },
  short: { maxWidth: 160 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
});
