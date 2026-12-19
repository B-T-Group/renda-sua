import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import type { CountryCode } from 'libphonenumber-js';
import { getCountryCallingCode } from 'libphonenumber-js';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../../contexts/ThemeContext';
import type { BusinessVerificationStatus } from '../../../services/businessVerificationApi';
import { mobilePaymentPhonesApi } from '../../../services/mobilePaymentPhonesApi';
import { isFirstPaidOrderMomoPromptVisible } from '../../../utils/businessDashboardSetup';
import {
  nationalDigitsToE164,
  seedPhoneInputFromE164,
} from '../../../utils/phoneLoginUsername';
import { AppModal } from '../../common/AppModal';
import PhoneNumberInput from '../../PhoneNumberInput';

export interface FirstPaidOrderMomoCardProps {
  status: BusinessVerificationStatus | null | undefined;
  onConfirmed?: () => void | Promise<void>;
  initialModalStep?: 'closed' | 'celebration' | 'confirm';
}

const SEEN_KEY_PREFIX = 'rendasua_first_paid_order_celebrated_';

function formatAmount(amount: number, currency: string): string {
  const rounded = currency === 'XAF' || currency === 'XOF' ? Math.round(amount) : amount;
  const formatted = new Intl.NumberFormat('fr-FR', {
    maximumFractionDigits: currency === 'XAF' || currency === 'XOF' ? 0 : 2,
  }).format(rounded);
  const label = currency === 'XAF' || currency === 'XOF' ? 'FCFA' : currency;
  return `${formatted} ${label}`;
}

export function FirstPaidOrderMomoCard({
  status,
  onConfirmed,
  initialModalStep,
}: FirstPaidOrderMomoCardProps) {
  const { t } = useTranslation();
  const { colors, borderRadius, spacing } = useTheme();
  const visible = isFirstPaidOrderMomoPromptVisible(status);
  const order = status?.firstPaidOrder ?? null;

  const seeded = useMemo(
    () => seedPhoneInputFromE164(order?.locationPhone ?? '', 'CM'),
    [order?.locationPhone]
  );

  const [step, setStep] = useState<'closed' | 'celebration' | 'confirm'>(
    initialModalStep ?? 'closed'
  );
  const [countryIso, setCountryIso] = useState<CountryCode>(seeded.countryIso);
  const [nationalDigits, setNationalDigits] = useState<string>(seeded.nationalDigits);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setCountryIso(seeded.countryIso);
    setNationalDigits(seeded.nationalDigits);
  }, [seeded.countryIso, seeded.nationalDigits]);

  useEffect(() => {
    if (!visible || !order || initialModalStep !== undefined) return;
    let cancelled = false;
    const key = `${SEEN_KEY_PREFIX}${order.id}`;
    AsyncStorage.getItem(key)
      .then((seen) => {
        if (cancelled || seen) return;
        void AsyncStorage.setItem(key, '1');
        setStep('celebration');
      })
      .catch(() => {
        if (!cancelled) setStep('celebration');
      });
    return () => {
      cancelled = true;
    };
  }, [visible, order, initialModalStep]);

  const formattedEarnings = useMemo(() => {
    if (!order) return '';
    return formatAmount(order.amount, order.currency);
  }, [order]);

  if (!visible || !order) return null;

  const handleConfirm = async () => {
    setError(null);
    const e164 = nationalDigitsToE164(countryIso, nationalDigits);
    if (!e164) {
      setError(
        t(
          'business.firstOrderMomo.invalidPhone',
          'Enter a valid Mobile Money phone number.'
        )
      );
      return;
    }
    setSubmitting(true);
    try {
      const sameAsLocation =
        Boolean(order.mobilePaymentPhoneId) &&
        Boolean(order.locationPhone) &&
        e164.replace(/\s+/g, '') === order.locationPhone!.replace(/\s+/g, '');

      let phoneId = sameAsLocation ? order.mobilePaymentPhoneId! : '';
      if (!phoneId) {
        const callingCode = String(getCountryCallingCode(countryIso));
        const createdRes = await mobilePaymentPhonesApi.create(
          callingCode,
          nationalDigits.replace(/\D/g, ''),
          { setAsDefault: true }
        );
        phoneId = createdRes.data.phone.id;
      }
      await mobilePaymentPhonesApi.confirm(phoneId, order.businessLocationId);
      setStep('closed');
      await onConfirmed?.();
    } catch (err: any) {
      setError(
        err?.message ||
          t(
            'business.firstOrderMomo.confirmFailed',
            'Could not confirm your Mobile Money number. Please try again.'
          )
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <View
        testID="first-paid-order-momo-card"
        style={[
          styles.bannerCard,
          {
            borderRadius: borderRadius.lg,
            padding: spacing.md,
            marginBottom: spacing.md,
            borderColor: colors.success.main,
          },
        ]}
      >
        <View style={styles.bannerTop}>
          <View
            style={[
              styles.bannerIconWrap,
              { backgroundColor: colors.success.main },
            ]}
          >
            <MaterialCommunityIcons
              name="party-popper"
              size={20}
              color={colors.primary.contrast}
            />
          </View>
          <View style={styles.bannerTextCol}>
            <Text style={[styles.bannerTitle, { color: colors.success.main }]}>
              {t('business.firstOrderMomo.title', 'Your first order is paid!')}
            </Text>
            <Text style={[styles.bannerBody, { color: colors.text.secondary }]}>
              {t(
                'business.firstOrderMomo.bannerBody',
                'You earned {{amount}} on Order #{{orderNumber}}. Confirm your Mobile Money number so we can send this payment and your future payouts.',
                { amount: formattedEarnings, orderNumber: order.orderNumber }
              )}
            </Text>
          </View>
        </View>
        <TouchableOpacity
          testID="first-paid-order-momo-cta"
          accessibilityRole="button"
          onPress={() => {
            setError(null);
            setStep('confirm');
          }}
          style={[
            styles.primaryGreenBtn,
            { backgroundColor: colors.success.main },
          ]}
        >
          <Text style={[styles.primaryGreenBtnText, { color: colors.primary.contrast }]}>
            {t('business.firstOrderMomo.cta', 'Confirm Mobile Money number')}
          </Text>
        </TouchableOpacity>
      </View>

      {/* Celebration Modal */}
      <AppModal
        visible={step === 'celebration'}
        transparent
        animationType="fade"
        onRequestClose={() => setStep('closed')}
      >
        <View style={styles.modalBackdrop}>
        <View testID="first-paid-order-celebration-modal" style={[styles.modalBox, { backgroundColor: colors.background.paper }]}>
          <View style={styles.celebrationIconCircle}>
            <MaterialCommunityIcons name="party-popper" size={28} color="#D97706" />
          </View>
          <Text style={[styles.modalTitle, { color: colors.text.primary }]}>
            {t('business.firstOrderMomo.title', 'Your first order is paid!')}
          </Text>
          <View style={styles.earningsBox}>
            <Text style={styles.earningsLabel}>
              {t('business.firstOrderMomo.youEarned', 'You earned')}
            </Text>
            <Text style={styles.earningsValue}>{formattedEarnings}</Text>
          </View>
          <Text style={[styles.orderMeta, { color: colors.text.secondary }]}>
            {t(
              'business.firstOrderMomo.orderMeta',
              'Order #{{orderNumber}} · paid with Mobile Money',
              { orderNumber: order.orderNumber }
            )}
          </Text>
          <Text style={[styles.modalSubtitle, { color: colors.text.secondary }]}>
            {t(
              'business.firstOrderMomo.subtitle',
              'Tell us where to send this payment and your future payouts.'
            )}
          </Text>
          <TouchableOpacity
            testID="celebration-confirm-momo-btn"
            accessibilityRole="button"
            onPress={() => {
              setError(null);
              setStep('confirm');
            }}
            style={[
              styles.primaryGreenBtn,
              styles.fullWidthBtn,
              { backgroundColor: colors.success.main },
            ]}
          >
            <Text style={[styles.primaryGreenBtnText, { color: colors.primary.contrast }]}>
              {t('business.firstOrderMomo.cta', 'Confirm Mobile Money number')}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            testID="celebration-later-btn"
            accessibilityRole="button"
            onPress={() => setStep('closed')}
            style={styles.secondaryBtn}
          >
            <Text style={[styles.secondaryBtnText, { color: colors.primary.main }]}>
              {t('business.firstOrderMomo.later', 'Later')}
            </Text>
          </TouchableOpacity>
        </View>
        </View>
      </AppModal>

      {/* Confirm Mobile Money Number Sheet */}
      <AppModal
        visible={step === 'confirm'}
        transparent
        animationType="slide"
        onRequestClose={() => {
          if (!submitting) setStep('closed');
        }}
      >
        <View style={styles.modalBackdrop}>
        <View testID="first-paid-order-confirm-modal" style={[styles.confirmBox, { backgroundColor: colors.background.paper }]}>
          <Text style={[styles.confirmTitle, { color: colors.text.primary }]}>
            {t(
              'business.firstOrderMomo.confirmTitle',
              'Confirm your Mobile Money number'
            )}
          </Text>
          <Text style={[styles.confirmSub, { color: colors.text.secondary }]}>
            {t(
              'business.firstOrderMomo.confirmSubtitle',
              'This is where this payment and all future payouts will be sent.'
            )}
          </Text>

          <Text style={[styles.fieldLabel, { color: colors.text.primary }]}>
            {t('business.firstOrderMomo.phoneLabel', 'Mobile Money phone number')}
          </Text>
          <PhoneNumberInput
            countryIso={countryIso}
            nationalDigits={nationalDigits}
            onCountryIsoChange={setCountryIso}
            onNationalDigitsChange={(val) => {
              setNationalDigits(val);
              setError(null);
            }}
            hasError={Boolean(error)}
            disabled={submitting}
          />

          <Text style={[styles.questionText, { color: colors.text.primary }]}>
            {t(
              'business.firstOrderMomo.question',
              'Can this number receive Mobile Money payments?'
            )}
          </Text>

          {error ? (
            <Text style={[styles.errorText, { color: colors.error.main }]}>
              {error}
            </Text>
          ) : null}

          <TouchableOpacity
            testID="confirm-momo-yes-btn"
            accessibilityRole="button"
            disabled={submitting}
            onPress={() => void handleConfirm()}
            style={[
              styles.primaryGreenBtn,
              styles.fullWidthBtn,
              { backgroundColor: colors.success.main, opacity: submitting ? 0.65 : 1 },
            ]}
          >
            {submitting ? (
              <ActivityIndicator color={colors.primary.contrast} size="small" />
            ) : (
              <Text style={[styles.primaryGreenBtnText, { color: colors.primary.contrast }]}>
                {t(
                  'business.firstOrderMomo.yesReceives',
                  'Yes, it receives Mobile Money'
                )}
              </Text>
            )}
          </TouchableOpacity>

          <TouchableOpacity
            testID="confirm-momo-another-btn"
            accessibilityRole="button"
            disabled={submitting}
            onPress={() => {
              setNationalDigits('');
              setError(null);
            }}
            style={styles.secondaryBtn}
          >
            <Text style={[styles.secondaryBtnText, { color: colors.primary.main }]}>
              {t('business.firstOrderMomo.useAnother', 'No, use another number')}
            </Text>
          </TouchableOpacity>
        </View>
        </View>
      </AppModal>
    </>
  );
}

const styles = StyleSheet.create({
  bannerCard: {
    borderWidth: 1.5,
    backgroundColor: '#F2FBF5',
    gap: 12,
  },
  bannerTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
  },
  bannerIconWrap: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bannerTextCol: {
    flex: 1,
    gap: 3,
  },
  bannerTitle: {
    fontSize: 15,
    fontWeight: '700',
  },
  bannerBody: {
    fontSize: 13,
    lineHeight: 18,
  },
  primaryGreenBtn: {
    paddingHorizontal: 16,
    paddingVertical: 11,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fullWidthBtn: {
    width: '100%',
  },
  primaryGreenBtnText: {
    fontSize: 14,
    fontWeight: '700',
  },
  secondaryBtn: {
    paddingVertical: 10,
    alignItems: 'center',
  },
  secondaryBtnText: {
    fontSize: 14,
    fontWeight: '600',
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.5)',
    justifyContent: 'center',
    padding: 20,
  },
  modalBox: {
    borderRadius: 16,
    padding: 20,
    alignItems: 'center',
  },
  celebrationIconCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: '#FFF4E0',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  modalTitle: {
    fontSize: 19,
    fontWeight: '800',
    textAlign: 'center',
    marginBottom: 12,
  },
  earningsBox: {
    width: '100%',
    backgroundColor: '#E7F6EC',
    borderRadius: 12,
    paddingVertical: 12,
    paddingHorizontal: 16,
    alignItems: 'center',
    marginBottom: 10,
  },
  earningsLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: '#15803D',
  },
  earningsValue: {
    fontSize: 24,
    fontWeight: '800',
    color: '#15803D',
    marginTop: 2,
  },
  orderMeta: {
    fontSize: 12,
    marginBottom: 10,
    textAlign: 'center',
  },
  modalSubtitle: {
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: 18,
  },
  confirmBox: {
    borderRadius: 16,
    padding: 20,
    gap: 10,
  },
  confirmTitle: {
    fontSize: 18,
    fontWeight: '800',
  },
  confirmSub: {
    fontSize: 13,
    lineHeight: 18,
    marginBottom: 4,
  },
  fieldLabel: {
    fontSize: 12,
    fontWeight: '700',
  },
  questionText: {
    fontSize: 14,
    fontWeight: '700',
    marginTop: 6,
  },
  errorText: {
    fontSize: 12,
    fontWeight: '600',
  },
});
