import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import {
  Portal,
  Dialog,
  Button,
  Text,
  ActivityIndicator,
} from 'react-native-paper';
import type { CountryCode } from 'libphonenumber-js';
import type { Order } from '../../../types/agent';
import type { MobilePaymentPhone } from '../../../types/mobilePaymentPhone';
import type { MobileMoneyAwaitingPaymentParams } from '../../../navigation/types';
import { agentApi } from '../../../services/agentApi';
import { mobilePaymentPhonesApi } from '../../../services/mobilePaymentPhonesApi';
import { useTheme } from '../../../contexts/ThemeContext';
import { OrderPhaseBanner } from '../../../components/orders/OrderPhaseBanner';
import { AddPaymentPhoneDialog } from '../../../components/dialogs/AddPaymentPhoneDialog';
import { maskPhoneE164 } from '../../../utils/maskPhoneE164';
import { randomUUID } from '../../../utils/uuid';
import {
  formatPayByTime,
  payAfterPayByDeadline,
} from '../../../utils/payAfterConfirm';
import {
  deferredPaymentDeadline,
  deferredPaymentPhone,
  deferredRetryError,
} from '../../../utils/deferredPayment';
import { canClientPayDoorstep } from '../../../utils/doorstepPayment';

interface Props {
  order: Order;
  onRefetch: () => void | Promise<void>;
  onNotify: (message: string) => void;
  onAwaitingPayment: (params: MobileMoneyAwaitingPaymentParams) => void;
}

export function ClientPayNowCard({
  order,
  onRefetch,
  onNotify,
  onAwaitingPayment,
}: Props) {
  const { t, i18n } = useTranslation();
  const { colors, spacing } = useTheme();
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const uncertainAttempt = useRef<{ key: string; phone?: string } | null>(null);
  const [chosenPhone, setChosenPhone] = useState<string | null>(null);
  const [chooserOpen, setChooserOpen] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [savedPhones, setSavedPhones] = useState<MobilePaymentPhone[]>([]);
  const [loadingPhones, setLoadingPhones] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());

  const doorstep = order.payment_method === 'cash_at_delivery';
  const bannerDeadline = doorstep ? null : payAfterPayByDeadline(order);
  const deadline = doorstep
    ? null
    : deferredPaymentDeadline(order, bannerDeadline);
  const deadlineMs = deadline?.getTime();
  const expired = deadlineMs != null && now >= deadlineMs;

  useEffect(() => {
    if (deadlineMs == null) return;
    const left = deadlineMs - Date.now();
    if (left <= 0) return;
    const id = setTimeout(
      () => setNow(Date.now()),
      Math.min(left + 50, 2_147_000_000)
    );
    return () => clearTimeout(id);
  }, [deadlineMs]);

  const initialPhone = deferredPaymentPhone(order);
  const phone = chosenPhone || initialPhone;

  const openChooser = async () => {
    setChooserOpen(true);
    setLoadingPhones(true);
    try {
      const res = await mobilePaymentPhonesApi.list();
      setSavedPhones(res.data?.phones ?? []);
    } catch {
      setSavedPhones([]);
    } finally {
      setLoadingPhones(false);
    }
  };

  const pay = async () => {
    if (lock.current) return;
    if (deadlineMs != null && Date.now() >= deadlineMs) {
      setNow(Date.now());
      return;
    }
    if (doorstep && !canClientPayDoorstep(order)) return;
    if (!phone) {
      void openChooser();
      return;
    }
    lock.current = true;
    setBusy(true);
    setError(null);
    // Without an explicit change the backend uses the number saved on this order.
    const explicitPhone =
      chosenPhone && chosenPhone !== initialPhone ? chosenPhone : undefined;
    const previous = uncertainAttempt.current;
    const key =
      previous && previous.phone === explicitPhone
        ? previous.key
        : randomUUID();
    try {
      const body = {
        idempotency_key: key,
        ...(explicitPhone ? { phone_number: explicitPhone } : {}),
      };
      const res = doorstep
        ? await agentApi.orders.clientCashDeliveryPayment(order.id, body)
        : await agentApi.orders.retryPayment(order.id, body);
      uncertainAttempt.current = null;
      if (!res.success) {
        throw new Error(
          res.message ||
            t(
              'orders.payNowDeferred.error',
              'Could not send the payment request. Please try again.'
            )
        );
      }
      if (res.result === 'paid' || res.result === 'wallet') {
        onNotify(
          res.result === 'wallet'
            ? t(
                'orders.payNowDeferred.wallet',
                'Paid from your Rendasua wallet.'
              )
            : t('orders.payNowDeferred.paid', 'Payment received.')
        );
        await onRefetch();
        return;
      }
      onAwaitingPayment({
        orderIds: [order.id],
        phoneE164: phone,
        phoneMasked: res.phone_masked ?? undefined,
        source: 'retry',
        orderNumbers: order.order_number ? [order.order_number] : undefined,
        isDepositOrder: false,
        deferredPayment: true,
        ...(doorstep ? { doorstepPayment: true } : {}),
        ...(doorstep && explicitPhone ? { doorstepCustomPhone: true } : {}),
      });
    } catch (e: unknown) {
      const status = (e as { status?: number } | null)?.status;
      if (status == null || status >= 500) {
        // The request may have reached the server. Reuse the key on the next tap.
        uncertainAttempt.current = { key, phone: explicitPhone };
      } else {
        uncertainAttempt.current = null;
      }
      const mapped = deferredRetryError(e);
      setError(
        mapped.key
          ? t('orders.payNowDeferred.' + mapped.key)
          : e instanceof Error && e.message
          ? e.message
          : t(
              'orders.payNowDeferred.error',
              'Could not send the payment request. Please try again.'
            )
      );
      if (mapped.refresh) void onRefetch();
    } finally {
      lock.current = false;
      setBusy(false);
    }
  };

  const choices = Array.from(
    new Set(
      [initialPhone, phone, ...savedPhones.map((p) => p.phone_e164)].filter(
        (p): p is string => !!p
      )
    )
  );
  const country = order.business_location?.address?.country?.toUpperCase();

  const renderContainer = (action: ReactNode) =>
    doorstep ? (
      <View
        style={{
          backgroundColor: colors.surface,
          borderWidth: 1,
          borderColor: colors.divider,
          borderRadius: 12,
          padding: spacing.md,
          marginBottom: spacing.sm,
          gap: spacing.sm,
        }}
      >
        {order.cash_delivery_pending_mobile_payment ? (
          <Text variant="bodyMedium" style={{ color: colors.text.primary }}>
            {t(
              'orders.doorstepPayment.pending',
              'A Mobile Money payment request is waiting for your approval on your phone.'
            )}
          </Text>
        ) : null}
        {action}
      </View>
    ) : (
      <OrderPhaseBanner
        order={order}
        role="client"
        omitNextStep
        action={action}
      />
    );

  return (
    <View testID="client-pay-now-card">
      {renderContainer(
        <View style={{ gap: spacing.sm }}>
          {expired ? (
            !bannerDeadline ? (
              <Text style={{ color: colors.error.main }}>
                {t('orders.payNowDeferred.expired')}
              </Text>
            ) : null
          ) : (
            <>
              {!bannerDeadline && deadline ? (
                <Text
                  variant="bodyMedium"
                  style={{ color: colors.text.primary }}
                >
                  {t('orders.payNowDeferred.payBy', 'Pay by {{time}}.', {
                    time: formatPayByTime(
                      deadline,
                      i18n.language,
                      new Date(now),
                      t('orders.payAfterConfirm.tomorrow', 'tomorrow')
                    ),
                    interpolation: { escapeValue: false },
                  })}
                </Text>
              ) : null}
              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: spacing.sm,
                }}
              >
                <Text
                  variant="bodyMedium"
                  style={{ color: colors.text.primary, flex: 1 }}
                >
                  {phone
                    ? t(
                        'orders.payNowDeferred.sendTo',
                        'Mobile Money request to {{phone}}',
                        {
                          phone: maskPhoneE164(phone),
                          interpolation: { escapeValue: false },
                        }
                      )
                    : t(
                        'orders.payNowDeferred.phoneRequired',
                        'Add a Mobile Money number to receive the payment request.'
                      )}
                </Text>
                <Button
                  mode="text"
                  compact
                  disabled={busy}
                  onPress={() => void openChooser()}
                  testID="client-pay-now-change-phone"
                >
                  {phone
                    ? t('orders.payNowDeferred.change', 'Change')
                    : t('orders.payNowDeferred.add', 'Add')}
                </Button>
              </View>
              {error ? (
                <Text
                  accessibilityRole="alert"
                  style={{ color: colors.error.main }}
                >
                  {error}
                </Text>
              ) : null}
              <Button
                mode="contained"
                buttonColor={colors.cta.main}
                textColor={colors.cta.contrast}
                contentStyle={{ minHeight: 48 }}
                loading={busy}
                disabled={busy}
                onPress={() => void pay()}
                testID="client-pay-now"
              >
                {t('orders.payNowDeferred.cta', 'Pay now')}
              </Button>
            </>
          )}
        </View>
      )}

      <Portal>
        <Dialog
          visible={chooserOpen && !expired}
          onDismiss={() => setChooserOpen(false)}
        >
          <Dialog.Title>
            {t('orders.payNowDeferred.chooseTitle', 'Mobile Money number')}
          </Dialog.Title>
          <Dialog.Content>
            <Text variant="bodyMedium" style={{ marginBottom: spacing.sm }}>
              {t(
                'orders.payNowDeferred.chooseBodySimple',
                'Choose the number that will receive the payment request.'
              )}
            </Text>
            {loadingPhones ? (
              <ActivityIndicator style={{ marginVertical: spacing.sm }} />
            ) : null}
            <ScrollView style={{ maxHeight: 280 }}>
              {choices.map((choice) => (
                <Pressable
                  key={choice}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: choice === phone }}
                  onPress={() => {
                    setChosenPhone(choice);
                    setChooserOpen(false);
                    setError(null);
                  }}
                  style={{
                    padding: spacing.md,
                    marginBottom: spacing.sm,
                    borderWidth: 1,
                    borderColor:
                      choice === phone ? colors.primary.main : colors.divider,
                    borderRadius: 12,
                  }}
                >
                  <Text>{choice}</Text>
                </Pressable>
              ))}
            </ScrollView>
            <Button
              mode="outlined"
              onPress={() => {
                setChooserOpen(false);
                setAddOpen(true);
              }}
            >
              {t('mobilePaymentPhone.addNewCta', 'Add a new number')}
            </Button>
          </Dialog.Content>
          <Dialog.Actions>
            <Button onPress={() => setChooserOpen(false)}>
              {t('common.cancel', 'Cancel')}
            </Button>
          </Dialog.Actions>
        </Dialog>
      </Portal>

      {addOpen ? (
        <AddPaymentPhoneDialog
          visible={addOpen}
          saving={false}
          defaultCountryIso={country as CountryCode | undefined}
          onDismiss={() => setAddOpen(false)}
          onSave={async (value) => {
            setChosenPhone(value);
            setAddOpen(false);
            setError(null);
          }}
        />
      ) : null}
    </View>
  );
}
