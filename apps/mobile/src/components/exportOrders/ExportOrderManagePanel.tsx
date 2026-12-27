import React, { useState } from 'react';
import { Linking, View } from 'react-native';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { Button, Text, TextInput } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../contexts/ThemeContext';
import {
  exportOrderManageErrorKey,
  exportOrderManageStep,
  exportOrderManagerMustAct,
  type ExportOrderManageStep,
} from '../../utils/exportOrders/exportOrderManageStep';
import type { BusinessExportAction, ExportOrderDetail } from '../../services/exportOrdersApi';
import { useKeyboardFieldNavigation } from '../../hooks/useKeyboardFieldNavigation';

const STEP_ICON: Record<ExportOrderManageStep, string> = {
  review: 'clipboard-check-outline',
  price: 'cash-edit',
  reprice: 'file-document-edit-outline',
  waitChanges: 'account-clock-outline',
  waitDeposit: 'bank-transfer-in',
  waitStart: 'factory',
  ready: 'package-variant-closed-check',
  waitBalance: 'cash-clock',
  ship: 'truck-delivery-outline',
  waitDelivery: 'airplane',
  done: 'check-circle-outline',
  stopped: 'close-circle-outline',
};

interface Props {
  order: ExportOrderDetail;
  act: (action: BusinessExportAction, body?: Record<string, unknown>) => Promise<unknown>;
  onChanged: () => Promise<unknown> | void;
}

const num = (v: string) => (v.trim() === '' ? undefined : Number(v.replace(',', '.')));

/** Seller next-step card on its own export order: one clear action per status. */
export function ExportOrderManagePanel({ order, act, onChanged }: Props) {
  const keyboard = useKeyboardFieldNavigation([
    { name: 'carrier' },
    { name: 'tracking' },
  ]);

  const { t } = useTranslation();
  const { colors, spacing, borderRadius } = useTheme();
  const step = exportOrderManageStep(order.status);
  const mustAct = exportOrderManagerMustAct(order.status);
  const tone = mustAct ? colors.warning : step === 'stopped' ? colors.error : colors.primary;
  const lines = order.lines ?? [];
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notes, setNotes] = useState('');
  const [leadTime, setLeadTime] = useState('');
  const [prices, setPrices] = useState<Record<string, string>>(() =>
    Object.fromEntries(lines.map((l) => [l.id, l.unit_price != null ? String(l.unit_price) : '']))
  );
  const [carrier, setCarrier] = useState('');
  const [tracking, setTracking] = useState('');

  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
      await onChanged();
    } catch (err) {
      const key = exportOrderManageErrorKey((err as Error)?.message);
      setError(t(`exportOrders.manage.${key}`));
    } finally {
      setBusy(false);
    }
  };

  const pricesValid = lines.length > 0 && lines.every((l) => (num(prices[l.id] ?? '') ?? 0) > 0);
  const sendProforma = () =>
    run(async () => {
      const lead = num(leadTime);
      if (step === 'price' && lead) await act('manufacturer-quote', { leadTimeDays: lead });
      await act('proforma', {
        lines: lines.map((l) => ({ lineId: l.id, unitPrice: num(prices[l.id] ?? '') })),
        depositRate: 0.4,
        validityDays: 7,
      });
    });

  return (
    <View
      testID="export-manage-panel"
      style={{
        padding: spacing.md,
        borderRadius: borderRadius.card,
        backgroundColor: `${tone.main}12`,
        borderWidth: 1,
        borderColor: `${tone.main}40`,
        gap: spacing.sm,
      }}
    >
      <View style={{ flexDirection: 'row', gap: spacing.sm, alignItems: 'flex-start' }}>
        <MaterialCommunityIcons name={STEP_ICON[step] as never} size={26} color={tone.main} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="labelSmall" style={{ color: tone.main, fontWeight: '700' }}>
            {t('exportOrders.manage.title')}
          </Text>
          <Text variant="titleSmall">{t(`exportOrders.manage.steps.${step}.title`)}</Text>
          <Text variant="bodyMedium" style={{ color: colors.text.secondary }}>
            {t(`exportOrders.manage.steps.${step}.body`)}
          </Text>
        </View>
      </View>
      {error ? <Text style={{ color: colors.error.main }}>{error}</Text> : null}

      {step === 'review' ? (
        <View style={{ gap: spacing.sm }}>
          <TextInput
            testID="export-manage-note"
            mode="outlined"
            multiline
            label={t('exportOrders.manage.note')}
            value={notes}
            onChangeText={setNotes}
          />
          <Text variant="bodySmall" style={{ color: colors.text.secondary }}>
            {t('exportOrders.manage.noteHelp')}
          </Text>
          <Button
            testID="export-manage-accept"
            mode="contained"
            disabled={busy}
            onPress={() => run(() => act('review', { decision: 'APPROVE', notes: notes.trim() || undefined }))}
          >
            {t('exportOrders.manage.accept')}
          </Button>
          <Button
            mode="outlined"
            disabled={busy || !notes.trim()}
            onPress={() => run(() => act('review', { decision: 'CHANGES_REQUESTED', notes: notes.trim() }))}
          >
            {t('exportOrders.manage.askChanges')}
          </Button>
          <Button
            mode="text"
            textColor={colors.error.main}
            disabled={busy || !notes.trim()}
            onPress={() => run(() => act('review', { decision: 'REJECT', notes: notes.trim() }))}
          >
            {t('exportOrders.manage.decline')}
          </Button>
        </View>
      ) : null}

      {step === 'price' || step === 'reprice' ? (
        <View style={{ gap: spacing.sm }}>
          {step === 'price' ? (
            <TextInput
              mode="outlined"
              keyboardType="number-pad"
              label={t('exportOrders.manage.leadTime')}
              value={leadTime}
              onChangeText={setLeadTime}
            />
          ) : null}
          {lines.map((line) => (
            <View key={line.id} style={{ gap: spacing.xs }}>
              <Text variant="bodyMedium" style={{ fontWeight: '600' }}>
                {line.quantity} × {line.product_name}
              </Text>
              <TextInput
                mode="outlined"
                keyboardType="decimal-pad"
                label={t('exportOrders.manage.unitPrice')}
                value={prices[line.id] ?? ''}
                onChangeText={(v) => setPrices({ ...prices, [line.id]: v })}
              />
            </View>
          ))}
          <Button mode="contained" disabled={busy || !pricesValid} onPress={sendProforma}>
            {step === 'price' ? t('exportOrders.manage.sendProforma') : t('exportOrders.manage.resendProforma')}
          </Button>
        </View>
      ) : null}

      {step === 'ready' ? (
        <Button mode="contained" disabled={busy} onPress={() => run(() => act('mark-ready'))}>
          {t('exportOrders.manage.markReady')}
        </Button>
      ) : null}

      {step === 'ship' ? (
        <View style={{ gap: spacing.sm }}>
          <TextInput {...keyboard('carrier')} mode="outlined" label={t('exportOrders.manage.carrier')} value={carrier} onChangeText={setCarrier} />
          <TextInput {...keyboard('tracking')} mode="outlined" label={t('exportOrders.manage.tracking')} value={tracking} onChangeText={setTracking} />
          <Button
            mode="contained"
            disabled={busy || !carrier.trim() || !tracking.trim()}
            onPress={() => run(() => act('ship', { carrier: carrier.trim(), trackingNumber: tracking.trim() }))}
          >
            {t('exportOrders.manage.recordShipment')}
          </Button>
        </View>
      ) : null}
    </View>
  );
}

type SummaryRow = { label: string; value: string; href?: string };

/** Item, quantity, buyer market and how to reach the buyer. */
export function ExportOrderManageSummary({ order }: { order: ExportOrderDetail }) {
  const { t } = useTranslation();
  const { colors, spacing, borderRadius } = useTheme();
  const buyer = [order.client_user?.first_name, order.client_user?.last_name].filter(Boolean).join(' ');
  const email = order.client_user?.email?.trim();
  const phone = order.client_user?.phone_number?.trim();
  const rows: SummaryRow[] = [
    ...(order.lines ?? []).map((l) => ({
      label: t('exportOrders.manage.item'),
      value: `${l.quantity} × ${l.product_name}`,
    })),
    { label: t('exportOrders.manage.buyerMarket'), value: order.country_code || '—' },
    ...(buyer ? [{ label: t('exportOrders.manage.buyer'), value: buyer }] : []),
    ...(email
      ? [{ label: t('exportOrders.manage.buyerEmail'), value: email, href: `mailto:${email}` }]
      : []),
    ...(phone
      ? [{ label: t('exportOrders.manage.buyerPhone'), value: phone, href: `tel:${phone.replace(/\s+/g, '')}` }]
      : []),
  ];
  return (
    <View
      style={{
        padding: spacing.md,
        borderRadius: borderRadius.card,
        backgroundColor: colors.surface,
        borderWidth: 1,
        borderColor: colors.divider,
        gap: spacing.sm,
      }}
    >
      {rows.map((row, i) => (
        <View key={i} style={{ flexDirection: 'row', justifyContent: 'space-between', gap: spacing.md }}>
          <Text style={{ color: colors.text.secondary }}>{row.label}</Text>
          <Text
            accessibilityRole={row.href ? 'link' : undefined}
            onPress={row.href ? () => void Linking.openURL(row.href as string) : undefined}
            style={{
              fontWeight: '600',
              flexShrink: 1,
              textAlign: 'right',
              color: row.href ? colors.primary.main : undefined,
            }}
          >
            {row.value}
          </Text>
        </View>
      ))}
    </View>
  );
}
