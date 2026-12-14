import { useTranslation } from 'react-i18next';
import { Text } from 'react-native-paper';
import { useTheme } from '../../contexts/ThemeContext';
import { formatCatalogMoney } from '../../utils/catalogInventoryDisplay';
import type { AfterTaxParts } from '../../utils/checkoutTaxPreview';

/**
 * One checkout item's price after tax (Canada): "$24.30 after tax" with the per-unit price
 * when the quantity is more than one. Shown under the item line; nothing renders without parts.
 */
export function ItemAfterTaxNote({
  parts,
  currency,
}: {
  parts: AfterTaxParts | null;
  currency: string;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  if (!parts) return null;
  const total = formatCatalogMoney(parts.total, currency);
  const label =
    parts.each != null
      ? t('checkout.itemAfterTaxEach', '{{total}} after tax ({{each}} each)', {
          total,
          each: formatCatalogMoney(parts.each, currency),
        })
      : t('checkout.itemAfterTax', '{{total}} after tax', { total });
  return (
    <Text
      variant="bodySmall"
      accessibilityLabel={label}
      style={{ color: colors.primary.main, fontWeight: '600' }}
    >
      {label}
    </Text>
  );
}
