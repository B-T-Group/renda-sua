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
import { buyerPriceFromMerchant } from '../../utils/buyerPrice';

/**
 * Under every price a business types: says the price is what the business receives before
 * Rendasua's commission, and shows live what buyers will see (same formula as client_price).
 * Same copy and look as the Price & options editor (approved mockup 01).
 */
export function BuyerPriceHint({
  price,
  currency,
  style,
  testID = 'buyer-price-hint',
}: {
  price: string | number | null | undefined;
  currency: string | null | undefined;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}) {
  const { t, i18n } = useTranslation();
  const { colors, spacing, borderRadius } = useTheme();
  const rate = useSellerCommissionRate();
  const pickupRate = useSellerPickupCommissionRate();
  const amount = parsePriceInput(price);
  const buyer = amount != null && amount > 0 ? buyerPriceFromMerchant(amount, rate, currency) : null;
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
          style={{ backgroundColor: colors.primarySubtle, borderRadius: borderRadius.md, padding: spacing.md, marginTop: spacing.sm }}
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
              : t('business.itemEdit.price.buyersWillSee', 'Buyers will see') + ': ' + earnMoney(buyer, currency, i18n.language)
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

/** One-line "Buyers will see X" under a secondary price field (option or location price). */
export function BuyerPriceLine({
  price,
  currency,
  testID = 'buyer-price-line',
}: {
  price: string | number | null | undefined;
  currency: string | null | undefined;
  testID?: string;
}) {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const rate = useSellerCommissionRate();
  const pickupRate = useSellerPickupCommissionRate();
  const amount = parsePriceInput(price);
  const buyer = amount != null && amount > 0 ? buyerPriceFromMerchant(amount, rate, currency) : null;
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
        : t('business.itemEdit.price.buyersWillSee', 'Buyers will see') + ' ' + earnMoney(buyer, currency, i18n.language)}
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
  pickupLine: { textAlign: 'right' },
  flex: { flex: 1 },
  bold: { fontWeight: '700' },
});
