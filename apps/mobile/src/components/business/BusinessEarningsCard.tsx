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

export interface IncludedOrderEarningsBreakdown {
  listedSubtotal: number;
  commissionAmount: number;
  commissionRatePercent: number | null;
  itemTax: number;
  netPayout: number;
}

/**
 * Pure helper for included_in_price order earnings breakdown (uses order snapshot only,
 * never the location's current mode, and never exposes the client's service fee).
 */
export function computeIncludedOrderEarnings(order: BusinessOrder): IncludedOrderEarningsBreakdown {
  const merchantSubtotal = Number(order.merchant_items_subtotal ?? 0);
  const storedSubtotal = Number(order.subtotal ?? 0);
  const storedCommission = order.commission_amount != null ? Number(order.commission_amount) : null;
  const listedSubtotal =
    storedSubtotal > 0
      ? storedSubtotal
      : merchantSubtotal + (storedCommission != null && Number.isFinite(storedCommission) ? storedCommission : 0);
  const commissionAmount =
    storedCommission != null && Number.isFinite(storedCommission)
      ? Math.max(0, storedCommission)
      : Math.max(0, Math.round((listedSubtotal - merchantSubtotal) * 100) / 100);
  const commissionRatePercent =
    listedSubtotal > 0 && commissionAmount > 0
      ? Math.round((commissionAmount / listedSubtotal) * 1000) / 10
      : null;
  const itemTax = order.items_tax_exempt ? 0 : Number(order.item_tax_amount ?? 0);
  const netPayout = Number(order.business_net_total ?? merchantSubtotal + itemTax);
  return {
    listedSubtotal,
    commissionAmount,
    commissionRatePercent,
    itemTax,
    netPayout,
  };
}

/**
 * What the business earns on a net-pricing order (pricing_version >= 2).
 * Honors the order's commission_pricing_mode snapshot:
 * - 'included_in_price': Listed subtotal, Rendasua commission (-X), item tax, and Your payout.
 * - 'added_to_price' (default): Item cost (your price), item tax, and You earn.
 * Never shows the client's service fee. Hidden for older orders.
 */
export function BusinessEarningsCard({ order, locale, cardStyle, onNotify }: Props) {
  const { t } = useTranslation();
  const { colors, spacing, borderRadius } = useTheme();
  const [opening, setOpening] = useState(false);
  const cur = order.currency || 'XAF';
  const isIncludedMode = order.commission_pricing_mode === 'included_in_price';
  const itemCost = Number(order.merchant_items_subtotal ?? 0);
  const itemTax = Number(order.item_tax_amount ?? 0);
  const net = Number(order.business_net_total ?? itemCost + itemTax);
  const included = isIncludedMode ? computeIncludedOrderEarnings(order) : null;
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

  const hasAmount = isIncludedMode ? (included?.listedSubtotal ?? 0) > 0 : itemCost > 0;
  if (Number(order.pricing_version) < 2 || !hasAmount) return null;

  return (
    <View style={cardStyle} testID="business-earnings-card">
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
      {isIncludedMode && included ? (
        <>
          <Row
            label={t('business.orderEarnings.listedSubtotal', 'Listed subtotal')}
            value={formatCurrency(included.listedSubtotal, cur, locale)}
          />
          <Row
            label={
              included.commissionRatePercent != null
                ? t('business.orderEarnings.rendasuaCommissionWithRate', 'Rendasua commission ({{rate}}%)', {
                    rate: included.commissionRatePercent,
                  })
                : t('business.orderEarnings.rendasuaCommission', 'Rendasua commission')
            }
            value={
              included.commissionAmount > 0
                ? '−' + formatCurrency(included.commissionAmount, cur, locale)
                : formatCurrency(0, cur, locale)
            }
          />
        </>
      ) : (
        <Row
          label={t('business.orderEarnings.itemCost', 'Item cost (your price)')}
          value={formatCurrency(itemCost, cur, locale)}
        />
      )}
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
                    tax: t('orders.clientManage.taxLine.' + line.key, line.key.toUpperCase()),
                    rate: formatTaxRate(line.rate, locale),
                    base: formatCurrency(isIncludedMode && included ? included.listedSubtotal : itemCost, cur, locale),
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
        testID="business-earnings-payout"
      >
        <View style={{ flex: 1 }}>
          <Text variant="titleSmall" style={{ color: colors.primary.main, fontWeight: '700' }}>
            {isIncludedMode
              ? t('business.orderEarnings.yourPayout', 'Your payout')
              : t('business.orderEarnings.youEarn', 'You earn')}
          </Text>
          <Text variant="bodySmall" style={{ color: colors.primary.main }}>
            {isIncludedMode
              ? itemTax > 0.005
                ? t('business.orderEarnings.includedPayoutSubWithTax', 'Listed price − commission + item tax')
                : t('business.orderEarnings.includedPayoutSub', 'Listed price − commission')
              : t('business.orderEarnings.youEarnSub', 'Item cost + item tax')}
          </Text>
        </View>
        <Text variant="headlineSmall" style={{ color: colors.primary.main, fontWeight: '800' }}>
          {formatCurrency(isIncludedMode && included ? included.netPayout : net, cur, locale)}
        </Text>
      </View>
      {isIncludedMode ? (
        <Text
          variant="bodySmall"
          style={{ color: colors.text.secondary, marginTop: spacing.xs }}
          testID="business-earnings-included-note"
        >
          {t('business.orderEarnings.includedFootnote', 'Commission included in the listed price.')}
        </Text>
      ) : null}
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
