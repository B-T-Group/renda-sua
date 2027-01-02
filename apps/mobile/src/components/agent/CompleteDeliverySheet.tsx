import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { CountryCode } from 'libphonenumber-js';
import { AppModal } from '../common/AppModal';
import PhoneNumberInput from '../PhoneNumberInput';
import { getDeviceDefaultCountryCode } from '../../utils/deviceDefaultCountry';
import { nationalDigitsToE164 } from '../../utils/phoneLoginUsername';
import {
  type CompleteDeliveryOrderLike,
  type CompleteDeliveryStep,
  completeDeliveryAmount,
  completeDeliveryClientName,
  completeDeliveryCopy,
  completeDeliveryPaidBy,
  maskDoorstepPhone,
} from '../../utils/completeDelivery';

const GREEN = '#0B7A3B';
const NAVY = '#0B2E6F';

export interface CompleteDeliverySheetProps {
  visible: boolean;
  order: CompleteDeliveryOrderLike | null;
  language?: string | null;
  step: CompleteDeliveryStep;
  /** Doorstep Mobile Money request can be sent for this order (existing rule). */
  mobileMoneyAvailable: boolean;
  /** Masked number the pending request was sent to, when known. */
  requestPhoneMasked?: string | null;
  busy?: boolean;
  error?: string | null;
  notice?: string | null;
  cashConfirmedHere?: boolean;
  onStepChange: (step: CompleteDeliveryStep) => void;
  onDismiss: () => void;
  onConfirmCash: () => void | Promise<void>;
  /** Sends (or resends) the request; resolves true on success. */
  onSendRequest: (phoneOverride?: string) => Promise<boolean>;
  onBackToOrders: () => void;
  /** iOS: fired once the native modal is gone. */
  onClosed?: () => void;
}

export function CompleteDeliverySheet(props: CompleteDeliverySheetProps) {
  const { visible, order, onDismiss, busy } = props;
  return (
    <AppModal visible={visible && !!order} transparent animationType="slide" onRequestClose={busy ? undefined : onDismiss} onDismiss={props.onClosed}>
      {visible && order ? <SheetBody {...props} order={order} /> : null}
    </AppModal>
  );
}

function SheetBody({
  order,
  language,
  step,
  mobileMoneyAvailable,
  requestPhoneMasked,
  busy = false,
  error,
  notice,
  cashConfirmedHere = false,
  onStepChange,
  onDismiss,
  onConfirmCash,
  onSendRequest,
  onBackToOrders,
}: CompleteDeliverySheetProps & { order: CompleteDeliveryOrderLike }) {
  const copy = completeDeliveryCopy(language);
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const amount = completeDeliveryAmount(order, language);
  const clientName = completeDeliveryClientName(order);
  const clientPhoneMasked = maskDoorstepPhone(order.client?.user?.phone_number);
  const [countryIso, setCountryIso] = useState<CountryCode>(() => getDeviceDefaultCountryCode());
  const [nationalDigits, setNationalDigits] = useState('');
  const overrideE164 = nationalDigitsToE164(countryIso, nationalDigits);

  useEffect(() => {
    if (step !== 'otherPhone') {
      setNationalDigits('');
    }
  }, [step]);

  const pendingBy = order.cash_delivery_pending_mobile_payment?.initiated_by;
  const sentTo = requestPhoneMasked ?? clientPhoneMasked;
  const dismiss = () => {
    if (!busy) onDismiss();
  };

  const header = (title: string, showClose = true) => (
    <View style={styles.headerRow}>
      <Text accessibilityRole="header" style={styles.title}>
        {title}
      </Text>
      {showClose ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={copy.close}
          testID="complete-delivery-close"
          onPress={dismiss}
          hitSlop={10}
          style={styles.closeBtn}
        >
          <Ionicons name="close" size={20} color="#475569" />
        </Pressable>
      ) : null}
    </View>
  );

  const amountBox = (label: string) => (
    <View style={styles.amountBox}>
      <Text style={styles.amountLabel}>{label}</Text>
      <Text style={styles.amountValue} testID="complete-delivery-amount">
        {amount}
      </Text>
    </View>
  );

  const errorText = error ? (
    <Text accessibilityLiveRegion="polite" style={styles.error} testID="complete-delivery-error">
      {error}
    </Text>
  ) : null;

  let body: React.ReactNode;

  if (step === 'choose') {
    body = (
      <>
        {header(copy.title)}
        <Text style={styles.subtitle}>{copy.howPaying}</Text>
        {amountBox(copy.amountToCollect)}
        <Pressable
          accessibilityRole="button"
          testID="complete-delivery-cash-choice"
          onPress={() => onStepChange('confirmCash')}
          disabled={busy}
          style={[styles.choice, styles.choiceCash]}
        >
          <View style={styles.choiceRow}>
            <View style={[styles.choiceIcon, { backgroundColor: GREEN }]}>
              <MaterialCommunityIcons name="cash" size={20} color="#FFFFFF" />
            </View>
            <Text style={styles.choiceTitle}>{copy.cashTitle}</Text>
          </View>
          <Text style={styles.choiceHint}>{copy.cashHint}</Text>
        </Pressable>
        {mobileMoneyAvailable ? (
          <>
            <Pressable
              accessibilityRole="button"
              testID="complete-delivery-request-choice"
              onPress={() => void onSendRequest(undefined)}
              disabled={busy}
              style={[styles.choice, styles.choiceRequest]}
            >
              <View style={styles.choiceRow}>
                <View style={[styles.choiceIcon, { backgroundColor: '#1D4ED8' }]}>
                  {busy ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : (
                    <Ionicons name="phone-portrait-outline" size={18} color="#FFFFFF" />
                  )}
                </View>
                <Text style={styles.choiceTitle}>{copy.requestTitle}</Text>
              </View>
              <Text style={styles.choiceHint}>
                {clientPhoneMasked ? copy.requestTo(clientPhoneMasked) : copy.requestHint}
              </Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              testID="complete-delivery-other-phone"
              onPress={() => onStepChange('otherPhone')}
              disabled={busy}
              style={styles.linkBtn}
            >
              <Text style={styles.linkText}>{copy.otherPhone}</Text>
            </Pressable>
          </>
        ) : null}
        {errorText}
        <Pressable accessibilityRole="button" testID="complete-delivery-not-now" onPress={dismiss} style={styles.linkBtn}>
          <Text style={styles.mutedLink}>{copy.notNow}</Text>
        </Pressable>
      </>
    );
  } else if (step === 'confirmCash') {
    const cameFromWaiting = Boolean(order.cash_delivery_pending_mobile_payment);
    body = (
      <>
        {header(copy.confirmCashTitle(amount))}
        <View style={styles.centerIcon}>
          <MaterialCommunityIcons name="cash-check" size={34} color={GREEN} />
        </View>
        <Text style={styles.centerText}>{copy.confirmCashHint}</Text>
        {errorText}
        <View style={styles.actionsRow}>
          <Pressable
            accessibilityRole="button"
            testID="complete-delivery-cash-back"
            disabled={busy}
            onPress={() => onStepChange(cameFromWaiting ? 'waiting' : 'choose')}
            style={[styles.secondaryBtn, { flex: 1 }]}
          >
            <Text style={styles.secondaryText}>{copy.back}</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            testID="complete-delivery-cash-confirm"
            disabled={busy}
            onPress={() => void onConfirmCash()}
            style={[styles.primaryBtn, { flex: 1.4, opacity: busy ? 0.7 : 1 }]}
          >
            {busy ? <ActivityIndicator size="small" color="#FFFFFF" /> : <Text style={styles.primaryText}>{copy.confirm}</Text>}
          </Pressable>
        </View>
      </>
    );
  } else if (step === 'otherPhone') {
    const canSend = overrideE164 !== null && !busy;
    body = (
      <>
        {header(copy.otherPhoneTitle)}
        <Text style={styles.subtitle}>{copy.otherPhoneHint}</Text>
        {amountBox(copy.amountToCollect)}
        <PhoneNumberInput
          countryIso={countryIso}
          nationalDigits={nationalDigits}
          onCountryIsoChange={setCountryIso}
          onNationalDigitsChange={setNationalDigits}
          disabled={busy}
          autoFocus
          hasError={nationalDigits.length > 0 && overrideE164 === null}
        />
        {nationalDigits.length > 0 && overrideE164 === null ? (
          <Text style={styles.error}>{copy.phoneInvalid}</Text>
        ) : null}
        {errorText}
        <View style={[styles.actionsRow, { marginTop: 14 }]}>
          <Pressable
            accessibilityRole="button"
            testID="complete-delivery-phone-back"
            disabled={busy}
            onPress={() => onStepChange('choose')}
            style={[styles.secondaryBtn, { flex: 1 }]}
          >
            <Text style={styles.secondaryText}>{copy.back}</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            testID="complete-delivery-phone-send"
            disabled={!canSend}
            onPress={() => {
              if (overrideE164) void onSendRequest(overrideE164);
            }}
            style={[styles.primaryBtn, { flex: 1.4, opacity: canSend ? 1 : 0.5 }]}
          >
            {busy ? <ActivityIndicator size="small" color="#FFFFFF" /> : <Text style={styles.primaryText}>{copy.sendRequest}</Text>}
          </Pressable>
        </View>
      </>
    );
  } else if (step === 'waiting') {
    body = (
      <>
        {header(copy.waitingTitle)}
        <View style={[styles.centerIcon, styles.phoneCircle]}>
          <Ionicons name="phone-portrait-outline" size={30} color="#1D4ED8" />
        </View>
        <Text style={styles.centerTitle}>{copy.checkPhone}</Text>
        <Text style={styles.centerText}>
          {pendingBy !== 'client' && clientName ? copy.waitingForNamed(clientName) : copy.waitingFor}
        </Text>
        <View style={styles.detailBox}>
          <View style={styles.detailRow}>
            <Text style={styles.detailLabel}>{copy.amountToCollect}</Text>
            <Text style={styles.detailValue}>{amount}</Text>
          </View>
          {sentTo ? (
            <View style={styles.detailRow}>
              <Text style={styles.detailLabel}>{copy.requestSentTo}</Text>
              <Text style={styles.detailValue}>{sentTo}</Text>
            </View>
          ) : null}
        </View>
        <View style={styles.infoBox}>
          <Ionicons name="information-circle-outline" size={18} color="#1D4ED8" />
          <Text style={styles.infoText}>{copy.autoComplete}</Text>
        </View>
        {notice ? (
          <Text accessibilityLiveRegion="polite" style={styles.notice}>
            {notice}
          </Text>
        ) : null}
        {errorText}
        <View style={styles.actionsRow}>
          {mobileMoneyAvailable || pendingBy ? (
            <Pressable
              accessibilityRole="button"
              testID="complete-delivery-resend"
              disabled={busy}
              onPress={() => void onSendRequest(undefined)}
              style={[styles.secondaryBtn, { flex: 1 }]}
            >
              {busy ? (
                <ActivityIndicator size="small" color={NAVY} />
              ) : (
                <>
                  <Ionicons name="refresh" size={18} color={NAVY} />
                  <Text style={styles.secondaryText}>{copy.resend}</Text>
                </>
              )}
            </Pressable>
          ) : null}
          <Pressable
            accessibilityRole="button"
            testID="complete-delivery-switch-cash"
            disabled={busy}
            onPress={() => onStepChange('confirmCash')}
            style={[styles.secondaryBtn, styles.cashOutline, { flex: 1 }]}
          >
            <MaterialCommunityIcons name="cash" size={18} color={GREEN} />
            <Text style={[styles.secondaryText, { color: GREEN }]}>{copy.switchToCash}</Text>
          </Pressable>
        </View>
      </>
    );
  } else {
    const paidBy = completeDeliveryPaidBy(order, cashConfirmedHere);
    const at = order.actual_delivery_time || order.updated_at;
    const atLabel = at
      ? new Date(at).toLocaleTimeString(copy.fr ? 'fr-FR' : 'en-US', { hour: '2-digit', minute: '2-digit' })
      : null;
    body = (
      <>
        {header('', true)}
        <View style={[styles.centerIcon, styles.doneCircle]}>
          <Ionicons name="checkmark" size={36} color="#FFFFFF" />
        </View>
        <Text style={[styles.centerTitle, { fontSize: 22 }]} accessibilityLiveRegion="polite" testID="complete-delivery-done">
          {copy.completedTitle}
        </Text>
        <Text style={styles.centerText}>{paidBy === 'cash' ? copy.completedCash : copy.completedMobile}</Text>
        <View style={styles.detailBox}>
          <View style={styles.detailRow}>
            <Text style={styles.detailLabel}>{copy.amountReceived}</Text>
            <Text style={styles.detailValue}>{amount}</Text>
          </View>
          <View style={styles.detailRow}>
            <Text style={styles.detailLabel}>{copy.paymentMethod}</Text>
            <Text style={styles.detailValue}>{paidBy === 'cash' ? copy.cash : copy.mobileMoney}</Text>
          </View>
          {order.order_number ? (
            <View style={styles.detailRow}>
              <Text style={styles.detailLabel}>{copy.order}</Text>
              <Text style={styles.detailValue}>#{order.order_number}</Text>
            </View>
          ) : null}
          {atLabel ? (
            <View style={styles.detailRow}>
              <Text style={styles.detailLabel}>{copy.completedAt}</Text>
              <Text style={styles.detailValue}>{atLabel}</Text>
            </View>
          ) : null}
        </View>
        <Pressable
          accessibilityRole="button"
          testID="complete-delivery-back-to-orders"
          onPress={onBackToOrders}
          style={[styles.primaryBtn, { backgroundColor: '#0A4FB5', marginTop: 14 }]}
        >
          <Text style={styles.primaryText}>{copy.backToOrders}</Text>
        </Pressable>
        <Pressable accessibilityRole="button" testID="complete-delivery-view-order" onPress={onDismiss} style={styles.linkBtn}>
          <Text style={styles.linkText}>{copy.viewOrder}</Text>
        </Pressable>
      </>
    );
  }

  return (
    <KeyboardAvoidingView style={styles.scrim} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Pressable style={StyleSheet.absoluteFill} onPress={dismiss} accessibilityRole="button" accessibilityLabel={copy.close} />
      <View
        accessibilityViewIsModal
        testID={'complete-delivery-sheet-' + step}
        style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, 16), maxHeight: height * 0.9 }]}
      >
        <View style={styles.handle} />
        <ScrollView keyboardShouldPersistTaps="handled" bounces={false}>
          {body}
        </ScrollView>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  scrim: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: '#FFFFFF',
    paddingTop: 8,
    paddingHorizontal: 18,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
  },
  handle: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: '#D6D3CD', marginBottom: 8 },
  headerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 36 },
  title: { flex: 1, fontSize: 21, fontWeight: '700', color: '#0F172A' },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#F1F0EC',
    alignItems: 'center',
    justifyContent: 'center',
  },
  subtitle: { fontSize: 14, color: '#64748B', marginTop: 2, marginBottom: 12 },
  amountBox: {
    backgroundColor: '#FAF9F7',
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: 'center',
    marginBottom: 14,
  },
  amountLabel: { fontSize: 13, color: '#64748B', marginBottom: 2 },
  amountValue: { fontSize: 28, fontWeight: '800', color: NAVY },
  choice: { borderWidth: 1.5, borderRadius: 16, padding: 14, marginBottom: 12, gap: 6 },
  choiceCash: { borderColor: '#86C9A3', backgroundColor: '#F1FAF4' },
  choiceRequest: { borderColor: '#BFD0F5', backgroundColor: '#F3F6FD' },
  choiceRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  choiceIcon: { width: 34, height: 34, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  choiceTitle: { flex: 1, fontSize: 16, fontWeight: '700', color: '#0F172A' },
  choiceHint: { fontSize: 13, color: '#64748B', lineHeight: 18, marginLeft: 44 },
  linkBtn: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  linkText: { color: '#0A4FB5', fontWeight: '600', fontSize: 15 },
  mutedLink: { color: '#64748B', fontWeight: '600', fontSize: 15 },
  centerIcon: {
    alignSelf: 'center',
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: '#E6F4EC',
    alignItems: 'center',
    justifyContent: 'center',
    marginVertical: 10,
  },
  phoneCircle: { backgroundColor: '#E8EEFB' },
  doneCircle: { backgroundColor: GREEN },
  centerTitle: { fontSize: 18, fontWeight: '700', color: '#0F172A', textAlign: 'center', marginBottom: 4 },
  centerText: { fontSize: 14, color: '#64748B', textAlign: 'center', lineHeight: 20, marginBottom: 12 },
  detailBox: { backgroundColor: '#FAF9F7', borderRadius: 14, paddingHorizontal: 14, paddingVertical: 6, marginBottom: 12 },
  detailRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 8, gap: 12 },
  detailLabel: { fontSize: 14, color: '#64748B' },
  detailValue: { fontSize: 15, fontWeight: '700', color: NAVY, flexShrink: 1, textAlign: 'right' },
  infoBox: {
    flexDirection: 'row',
    gap: 8,
    alignItems: 'flex-start',
    backgroundColor: '#F3F6FD',
    borderRadius: 12,
    padding: 12,
    marginBottom: 12,
  },
  infoText: { flex: 1, fontSize: 13, color: '#1E3A8A', lineHeight: 18 },
  actionsRow: { flexDirection: 'row', gap: 10, marginTop: 4 },
  primaryBtn: {
    minHeight: 50,
    borderRadius: 12,
    backgroundColor: GREEN,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  primaryText: { color: '#FFFFFF', fontWeight: '700', fontSize: 16 },
  secondaryBtn: {
    minHeight: 50,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    flexDirection: 'row',
    gap: 6,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 10,
  },
  cashOutline: { borderColor: '#86C9A3' },
  secondaryText: { color: NAVY, fontWeight: '600', fontSize: 15, textAlign: 'center', flexShrink: 1 },
  error: { color: '#B91C1C', fontSize: 13, marginBottom: 8, textAlign: 'center' },
  notice: { color: GREEN, fontSize: 13, marginBottom: 8, textAlign: 'center', fontWeight: '600' },
});
