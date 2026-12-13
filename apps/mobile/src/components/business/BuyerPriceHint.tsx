import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Text } from 'react-native-paper';
import { useTheme } from '../../contexts/ThemeContext';
import { parsePriceInput, useSellerCommissionRate } from '../../hooks/business/useSellerCommissionRate';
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
  const amount = parsePriceInput(price);
  const buyer = amount != null && amount > 0 ? buyerPriceFromMerchant(amount, rate, currency) : null;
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
          style={[
            styles.box,
            { backgroundColor: colors.primarySubtle, borderRadius: borderRadius.md, padding: spacing.md, marginTop: spacing.sm },
          ]}
          testID={testID + '-buyers-will-see'}
          accessible
          accessibilityLabel={t('business.itemEdit.price.buyersWillSee', 'Buyers will see') + ': ' + earnMoney(buyer, currency, i18n.language)}
        >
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
  const amount = parsePriceInput(price);
  const buyer = amount != null && amount > 0 ? buyerPriceFromMerchant(amount, rate, currency) : null;
  if (buyer == null) return null;
  return (
    <Text variant="bodySmall" style={{ color: colors.primary.main, marginTop: 2 }} testID={testID}>
      {t('business.itemEdit.price.buyersWillSee', 'Buyers will see') + ' ' + earnMoney(buyer, currency, i18n.language)}
    </Text>
  );
}

const styles = StyleSheet.create({
  box: { flexDirection: 'row', alignItems: 'center' },
  flex: { flex: 1 },
  bold: { fontWeight: '700' },
});
