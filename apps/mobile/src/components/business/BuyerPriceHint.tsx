import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Text } from 'react-native-paper';
import { useTheme } from '../../contexts/ThemeContext';
import {
  parsePriceInput,
  useSellerCommissionRate,
  useSellerPickupCommissionRate,
} from '../../hooks/business/useSellerCommissionRate';
import { earnMoney } from '../../utils/agentHomeMode';
import {
  buyerPriceFromMerchant,
  computePriceEntryBreakdown,
  normalizeCommissionPricingMode,
  type CommissionPricingMode,
} from '../../utils/buyerPrice';

/**
 * Under every price a business types:
 * - 'added_to_price' (default): says the price is what the business receives before
 *   Rendasua's commission, and shows live what buyers will see.
 * - 'included_in_price': says the price is what buyers will see (includes Rendasua's
 *   commission), and shows the live commission deduction and merchant payout.
 * Never shows the client's service fee.
 */
export function BuyerPriceHint({
  price,
  currency,
  pricingMode,
  style,
  testID = 'buyer-price-hint',
}: {
  price: string | number | null | undefined;
  currency: string | null | undefined;
  pricingMode?: CommissionPricingMode | null;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}) {
  const { t, i18n } = useTranslation();
  const { colors, spacing, borderRadius } = useTheme();
  const rate = useSellerCommissionRate();
  const pickupRate = useSellerPickupCommissionRate();
  const mode = normalizeCommissionPricingMode(pricingMode);
  const amount = parsePriceInput(price);

  if (mode === 'included_in_price') {
    const breakdown =
      amount != null && amount > 0
        ? computePriceEntryBreakdown(amount, rate, currency, 'included_in_price')
        : null;
    const fmt = (n: number) => earnMoney(n, currency, i18n.language);
    return (
      <View style={style} testID={testID}>
        <Text variant="bodySmall" style={{ color: colors.text.secondary }}>
          {rate != null
            ? t(
                'business.itemEdit.price.includedPriceHintWithRate',
                'Enter the price buyers will see (includes Rendasua’s {{rate}}% commission).',
                { rate }
              )
            : t(
                'business.itemEdit.price.includedPriceHint',
                'Enter the price buyers will see (includes Rendasua’s commission).'
              )}
        </Text>
        {breakdown != null && rate != null ? (
          <View
            style={{
              backgroundColor: colors.primarySubtle,
              borderRadius: borderRadius.md,
              padding: spacing.md,
              marginTop: spacing.sm,
              gap: 6,
            }}
            testID={testID + '-included-breakdown'}
            accessible
            accessibilityLabel={t(
              'business.itemEdit.price.includedBreakdownA11y',
              'Buyers see {{buyer}}, Rendasua commission {{commission}}, you receive {{net}}',
              {
                buyer: fmt(breakdown.buyerPrice),
                commission: fmt(breakdown.commissionAmount),
                net: fmt(breakdown.merchantNet),
              }
            )}
          >
            <View style={styles.breakdownRow}>
              <Text variant="bodySmall" style={{ color: colors.text.secondary }}>
                {t('business.itemEdit.price.buyerSeesLabel', 'Price shown to buyers')}
              </Text>
              <Text variant="bodySmall" style={[styles.bold, { color: colors.text.primary }]}>
                {fmt(breakdown.buyerPrice)}
              </Text>
            </View>
            <View style={styles.breakdownRow}>
              <Text variant="bodySmall" style={{ color: colors.text.secondary }}>
                {t(
                  'business.itemEdit.price.rendasuaCommissionLabel',
                  'Rendasua commission ({{rate}}%)',
                  { rate }
                )}
              </Text>
              <Text variant="bodySmall" style={[styles.bold, { color: colors.text.primary }]}>
                {'−' + fmt(breakdown.commissionAmount)}
              </Text>
            </View>
            <View
              style={[
                styles.breakdownRow,
                styles.breakdownTotal,
                { borderTopColor: colors.divider },
              ]}
            >
              <Text variant="titleSmall" style={[styles.bold, { color: colors.primary.main }]}>
                {t('business.itemEdit.price.youReceive', 'You receive')}
              </Text>
              <Text variant="titleMedium" style={[styles.bold, { color: colors.primary.main }]}>
                {fmt(breakdown.merchantNet)}
              </Text>
            </View>
          </View>
        ) : null}
      </View>
    );
  }

  const buyer =
    amount != null && amount > 0 ? buyerPriceFromMerchant(amount, rate, currency) : null;
  const pickup = pickupBuyerPrice(amount, pickupRate, buyer, currency);
  return (
    <View style={style} testID={testID}>
      <Text variant="bodySmall" style={{ color: colors.text.secondary }}>
        {t(
          'business.itemEdit.price.priceHint',
          "Enter your price, without Rendasua's commission. We add our commission at checkout."
        )}
      </Text>
      {buyer != null ? (
        <View
          style={{
            backgroundColor: colors.primarySubtle,
            borderRadius: borderRadius.md,
            padding: spacing.md,
            marginTop: spacing.sm,
          }}
          testID={testID + '-buyers-will-see'}
          accessible
          accessibilityLabel={
            pickup != null
              ? t(
                  'business.itemEdit.price.buyersWillSeeBoth',
                  'Buyers will see {{delivery}} for delivery, {{pickup}} for pickup or eat-in',
                  {
                    delivery: earnMoney(buyer, currency, i18n.language),
                    pickup: earnMoney(pickup, currency, i18n.language),
                  }
                )
              : t('business.itemEdit.price.buyersWillSee', 'Buyers will see') +
                ': ' +
                earnMoney(buyer, currency, i18n.language)
          }
        >
          <View style={styles.box}>
            <View style={styles.flex}>
              <Text variant="titleSmall" style={[styles.bold, { color: colors.primary.main }]}>
                {t('business.itemEdit.price.buyersWillSee', 'Buyers will see')}
              </Text>
              <Text variant="bodySmall" style={{ color: colors.primary.main }}>
                {t('business.itemEdit.price.buyersWillSeeSub', 'Your price + Rendasua commission')}
              </Text>
            </View>
            <Text variant="titleMedium" style={[styles.bold, { color: colors.primary.main }]}>
              {earnMoney(buyer, currency, i18n.language)}
            </Text>
          </View>
          {pickup != null ? (
            <Text
              variant="bodySmall"
              style={[styles.pickupLine, { color: colors.primary.main, marginTop: spacing.xs }]}
              testID={testID + '-pickup'}
            >
              {t('business.itemEdit.price.pickupLine', '{{price}} for pickup or eat-in', {
                price: earnMoney(pickup, currency, i18n.language),
              })}
            </Text>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

/** One-line preview under a secondary price field (option or location price). */
export function BuyerPriceLine({
  price,
  currency,
  pricingMode,
  testID = 'buyer-price-line',
}: {
  price: string | number | null | undefined;
  currency: string | null | undefined;
  pricingMode?: CommissionPricingMode | null;
  testID?: string;
}) {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const rate = useSellerCommissionRate();
  const pickupRate = useSellerPickupCommissionRate();
  const mode = normalizeCommissionPricingMode(pricingMode);
  const amount = parsePriceInput(price);

  if (mode === 'included_in_price') {
    const breakdown =
      amount != null && amount > 0
        ? computePriceEntryBreakdown(amount, rate, currency, 'included_in_price')
        : null;
    if (breakdown == null || rate == null) return null;
    return (
      <Text variant="bodySmall" style={{ color: colors.primary.main, marginTop: 2 }} testID={testID}>
        {t(
          'business.itemEdit.price.includedLine',
          'Buyers pay {{buyer}} · You receive {{net}} ({{rate}}% commission)',
          {
            buyer: earnMoney(breakdown.buyerPrice, currency, i18n.language),
            net: earnMoney(breakdown.merchantNet, currency, i18n.language),
            rate,
          }
        )}
      </Text>
    );
  }

  const buyer =
    amount != null && amount > 0 ? buyerPriceFromMerchant(amount, rate, currency) : null;
  if (buyer == null) return null;
  const pickup = pickupBuyerPrice(amount, pickupRate, buyer, currency);
  return (
    <Text variant="bodySmall" style={{ color: colors.primary.main, marginTop: 2 }} testID={testID}>
      {pickup != null
        ? t(
            'business.itemEdit.price.buyersWillSeeBoth',
            'Buyers will see {{delivery}} for delivery, {{pickup}} for pickup or eat-in',
            {
              delivery: earnMoney(buyer, currency, i18n.language),
              pickup: earnMoney(pickup, currency, i18n.language),
            }
          )
        : t('business.itemEdit.price.buyersWillSee', 'Buyers will see') +
          ' ' +
          earnMoney(buyer, currency, i18n.language)}
    </Text>
  );
}

/** Pickup / eat-in buyer price, only when it differs from the delivery one (not during the promo). */
export function pickupBuyerPrice(
  amount: number | null,
  pickupRate: number | null,
  deliveryBuyer: number | null,
  currency: string | null | undefined
): number | null {
  if (amount == null || amount <= 0 || deliveryBuyer == null) return null;
  const pickup = buyerPriceFromMerchant(amount, pickupRate, currency);
  return pickup != null && pickup < deliveryBuyer ? pickup : null;
}

const styles = StyleSheet.create({
  box: { flexDirection: 'row', alignItems: 'center' },
  breakdownRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  breakdownTotal: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 6, marginTop: 2 },
  pickupLine: { textAlign: 'right' },
  flex: { flex: 1 },
  bold: { fontWeight: '700' },
});
