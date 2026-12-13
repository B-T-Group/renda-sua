import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { Button, Divider, Text } from 'react-native-paper';
import { useTheme } from '../../contexts/ThemeContext';
import type { BusinessOrder } from '../../types/business/orders';
import { formatCurrency } from '../../utils/formatters';
import { formatTaxRate, itemTaxLines } from '../../utils/orderTaxLines';
import { openOrderStatement } from '../../services/orderDocumentsApi';

type Props = {
  order: BusinessOrder;
  locale: string;
  cardStyle?: object;
  onNotify?: (message: string) => void;
};

function Row({ label, value, indent, muted }: { label: string; value: string; indent?: boolean; muted?: boolean }) {
  const { colors, spacing } = useTheme();
  return (
    <View
      style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12, marginBottom: 6, paddingLeft: indent ? spacing.md : 0 }}
    >
      <Text variant={indent ? 'bodySmall' : 'bodyMedium'} style={{ color: colors.text.secondary, flex: 1 }}>
        {label}
      </Text>
      <Text variant={indent ? 'bodySmall' : 'bodyMedium'} style={{ color: muted ? colors.text.secondary : colors.text.primary }}>
        {value}
      </Text>
    </View>
  );
}

/**
 * What the business earns on a net-pricing order: its price, the item tax it collects,
 * and the amount credited. Hidden for older orders.
 */
export function BusinessEarningsCard({ order, locale, cardStyle, onNotify }: Props) {
  const { t } = useTranslation();
  const { colors, spacing, borderRadius } = useTheme();
  const [opening, setOpening] = useState(false);
  const cur = order.currency || 'XAF';
  const itemCost = Number(order.merchant_items_subtotal ?? 0);
  const itemTax = Number(order.item_tax_amount ?? 0);
  const net = Number(order.business_net_total ?? itemCost + itemTax);
  const lines = itemTaxLines(order);
  const lang = locale.toLowerCase().startsWith('fr') ? 'fr' : 'en';

  const openStatement = useCallback(async () => {
    setOpening(true);
    try {
      const ok = await openOrderStatement(order.id, lang);
      if (!ok) onNotify?.(t('orders.statement.error', 'Could not open the statement. Please try again.'));
    } catch {
      onNotify?.(t('orders.statement.error', 'Could not open the statement. Please try again.'));
    } finally {
      setOpening(false);
    }
  }, [lang, onNotify, order.id, t]);

  if (Number(order.pricing_version) < 2 || !(itemCost > 0)) return null;

  return (
    <View style={cardStyle}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginBottom: spacing.sm }}>
        <View
          style={{
            width: 40,
            height: 40,
            borderRadius: borderRadius.sm,
            backgroundColor: colors.primaryTint,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <MaterialCommunityIcons name="receipt-text-outline" size={22} color={colors.primary.main} />
        </View>
        <Text variant="titleMedium" style={{ color: colors.text.primary, fontWeight: '700' }}>
          {t('business.orderEarnings.title', 'Your earnings')}
        </Text>
      </View>
      <Divider style={{ marginBottom: spacing.sm }} />
      <Row label={t('business.orderEarnings.itemCost', 'Item cost (your price)')} value={formatCurrency(itemCost, cur, locale)} />
      {order.items_tax_exempt ? (
        <Row label={t('business.orderEarnings.exempt', 'Item tax — your business is tax exempt')} value={formatCurrency(0, cur, locale)} />
      ) : itemTax > 0.005 ? (
        <>
          <Row label={t('business.orderEarnings.itemTax', 'Item tax')} value={formatCurrency(itemTax, cur, locale)} />
          {lines.length > 1
            ? lines.map((line) => (
                <Row
                  key={line.key}
                  indent
                  muted
                  label={t('business.orderEarnings.taxOn', '{{tax}} ({{rate}}) on {{base}}', {
                    tax: t(`orders.clientManage.taxLine.${line.key}`, line.key.toUpperCase()),
                    rate: formatTaxRate(line.rate, locale),
                    base: formatCurrency(itemCost, cur, locale),
                  })}
                  value={formatCurrency(line.amount, cur, locale)}
                />
              ))
            : null}
        </>
      ) : null}
      <View
        style={{
          marginTop: spacing.xs,
          padding: spacing.md,
          borderRadius: borderRadius.md,
          backgroundColor: colors.primaryTint,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
        }}
      >
        <View style={{ flex: 1 }}>
          <Text variant="titleSmall" style={{ color: colors.primary.main, fontWeight: '700' }}>
            {t('business.orderEarnings.youEarn', 'You earn')}
          </Text>
          <Text variant="bodySmall" style={{ color: colors.primary.main }}>
            {t('business.orderEarnings.youEarnSub', 'Item cost + item tax')}
          </Text>
        </View>
        <Text variant="headlineSmall" style={{ color: colors.primary.main, fontWeight: '800' }}>
          {formatCurrency(net, cur, locale)}
        </Text>
      </View>
      <Button
        mode="outlined"
        icon="file-download-outline"
        textColor={colors.primary.main}
        style={{ borderColor: colors.primary.main, marginTop: spacing.sm }}
        onPress={() => void openStatement()}
        loading={opening}
        disabled={opening}
        testID="order-download-statement"
      >
        {t('orders.statement.download', 'Download statement')}
      </Button>
    </View>
  );
}
