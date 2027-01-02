import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { Text } from 'react-native-paper';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../contexts/ThemeContext';
import {
  buildQuickOfferSuggestions,
  formatNegotiationPrice,
  MAX_NEGOTIATION_COUNTERS,
  parseAndValidateOfferAmount,
} from '../../utils/priceNegotiation';

export interface PriceOfferSheetProps {
  visible: boolean;
  mode: 'propose' | 'counter';
  viewerRole: 'client' | 'merchant';
  itemName: string;
  itemImageUrl: string | null;
  /** Listed price in the viewer's own basis (buyer price for client; selling price before commission for merchant). */
  listedPrice: number;
  /** Incoming offer amount in the viewer's own basis (shown when mode === 'counter'). */
  incomingOfferAmount?: number | null;
  incomingActorLabel?: string | null;
  currency: string;
  /** Current counter count (0..2 when mode === 'counter'). */
  counterCount?: number;
  submitting?: boolean;
  errorMessage?: string | null;
  onClose: () => void;
  onSubmit: (amount: number, note: string) => void | Promise<void>;
}

export function PriceOfferSheet({
  visible,
  mode,
  viewerRole,
  itemName,
  itemImageUrl,
  listedPrice,
  incomingOfferAmount,
  incomingActorLabel,
  currency,
  counterCount = 0,
  submitting = false,
  errorMessage,
  onClose,
  onSubmit,
}: PriceOfferSheetProps) {
  const { t, i18n } = useTranslation();
  const { colors, borderRadius } = useTheme();
  const [amountInput, setAmountInput] = useState('');
  const [note, setNote] = useState('');

  const suggestions = useMemo(
    () =>
      buildQuickOfferSuggestions(
        listedPrice,
        currency,
        mode === 'counter' ? [10, 15, 20] : [10, 20, 25]
      ),
    [listedPrice, currency, mode]
  );

  useEffect(() => {
    if (visible) {
      setAmountInput('');
      setNote('');
    }
  }, [visible]);

  const validation = useMemo(
    () => parseAndValidateOfferAmount(amountInput, listedPrice, currency),
    [amountInput, listedPrice, currency]
  );

  const listedFormatted = useMemo(
    () => formatNegotiationPrice(listedPrice, currency, i18n.language),
    [listedPrice, currency, i18n.language]
  );

  const incomingFormatted = useMemo(
    () =>
      incomingOfferAmount && incomingOfferAmount > 0
        ? formatNegotiationPrice(incomingOfferAmount, currency, i18n.language)
        : null,
    [incomingOfferAmount, currency, i18n.language]
  );

  const nextCounterNumber = Math.min(counterCount + 1, MAX_NEGOTIATION_COUNTERS);
  const canSubmit = validation.valid && !submitting;

  const title =
    mode === 'counter'
      ? t('priceNegotiation.sheet.counterTitle', 'Send a counter-offer')
      : t('priceNegotiation.sheet.proposeTitle', 'Make an offer');

  const submitLabel =
    mode === 'counter'
      ? t('priceNegotiation.sheet.sendCounter', 'Send counter-offer')
      : t('priceNegotiation.sheet.sendOffer', 'Send offer');

  const handleSubmit = () => {
    if (!validation.valid || submitting) return;
    void onSubmit(validation.amount, note.trim());
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={submitting ? undefined : onClose}
    >
      <KeyboardAvoidingView
        style={styles.backdrop}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <Pressable style={styles.scrim} onPress={submitting ? undefined : onClose} />
        <View
          style={[
            styles.sheet,
            {
              backgroundColor: colors.surface,
              borderTopLeftRadius: borderRadius.xl,
              borderTopRightRadius: borderRadius.xl,
            },
          ]}
        >
          <View style={styles.header}>
            <Text style={[styles.title, { color: colors.text.primary }]}>{title}</Text>
            <Pressable
              onPress={submitting ? undefined : onClose}
              hitSlop={10}
              accessibilityRole="button"
              accessibilityLabel={t('common.close', 'Close')}
            >
              <MaterialCommunityIcons name="close" size={22} color={colors.text.primary.secondary} />
            </Pressable>
          </View>

          <ScrollView
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.body}
          >
            {mode === 'counter' && incomingFormatted ? (
              <View style={[styles.compareRow, { backgroundColor: colors.pageBackground }]}>
                <View style={styles.compareCol}>
                  <Text style={[styles.compareLabel, { color: colors.text.primary.secondary }]}>
                    {incomingActorLabel
                      ? t('priceNegotiation.sheet.theirOfferNamed', "{{name}}’s offer", {
                          name: incomingActorLabel,
                        })
                      : t('priceNegotiation.sheet.currentOffer', 'Current offer')}
                  </Text>
                  <Text style={[styles.compareValue, { color: colors.text.primary }]}>
                    {incomingFormatted}
                  </Text>
                </View>
                <View style={[styles.compareCol, { alignItems: 'flex-end' }]}>
                  <Text style={[styles.compareLabel, { color: colors.text.primary.secondary }]}>
                    {viewerRole === 'merchant'
                      ? t('priceNegotiation.sheet.yourPriceBeforeCommission', 'Your price, before commission')
                      : t('priceNegotiation.sheet.listedPrice', 'Listed price')}
                  </Text>
                  <Text style={[styles.compareValue, { color: colors.primary.main }]}>
                    {listedFormatted}
                  </Text>
                </View>
              </View>
            ) : (
              <View style={[styles.itemCard, { backgroundColor: colors.pageBackground }]}>
                {itemImageUrl ? (
                  <Image source={{ uri: itemImageUrl }} style={styles.thumb} />
                ) : (
                  <View style={[styles.thumb, { backgroundColor: colors.divider, alignItems: 'center', justifyContent: 'center' }]}>
                    <MaterialCommunityIcons name="shopping-outline" size={20} color={colors.text.primary.secondary} />
                  </View>
                )}
                <View style={{ flex: 1 }}>
                  <Text numberOfLines={1} style={[styles.itemName, { color: colors.text.primary }]}>
                    {itemName}
                  </Text>
                  <Text style={[styles.itemSub, { color: colors.text.primary.secondary }]}>
                    {viewerRole === 'merchant'
                      ? t('priceNegotiation.sheet.yourPriceBeforeCommission', 'Your price, before commission')
                      : t('priceNegotiation.sheet.listedPrice', 'Listed price')}
                  </Text>
                </View>
                <Text style={[styles.listedPrice, { color: colors.primary.main }]}>
                  {listedFormatted}
                </Text>
              </View>
            )}

            <View style={styles.fieldGroup}>
              <Text style={[styles.fieldLabel, { color: colors.text.primary }]}>
                {mode === 'counter'
                  ? t('priceNegotiation.sheet.yourCounterLabel', 'Your counter-offer')
                  : t('priceNegotiation.sheet.yourOfferLabel', 'Your offer')}
              </Text>
              <View
                style={[
                  styles.amountBox,
                  {
                    borderColor:
                      !validation.valid && validation.reason === 'exceeds_listed'
                        ? '#DC2626'
                        : colors.primary.main,
                    backgroundColor: colors.pageBackground,
                  },
                ]}
              >
                <TextInput
                  value={amountInput}
                  onChangeText={setAmountInput}
                  placeholder="0"
                  placeholderTextColor={colors.text.primary.secondary}
                  keyboardType="decimal-pad"
                  style={[styles.amountInput, { color: colors.text.primary }]}
                  editable={!submitting}
                  accessibilityLabel={
                    mode === 'counter'
                      ? t('priceNegotiation.sheet.yourCounterLabel', 'Your counter-offer')
                      : t('priceNegotiation.sheet.yourOfferLabel', 'Your offer')
                  }
                />
                <Text style={[styles.currencyTag, { color: colors.text.primary.secondary }]}>
                  {currency}
                </Text>
              </View>

              {!validation.valid && validation.reason === 'exceeds_listed' ? (
                <Text style={[styles.errorText, { color: '#DC2626' }]}>
                  {t(
                    'priceNegotiation.sheet.exceedsListedError',
                    'Your offer can’t be higher than {{price}}. Enter an amount up to the listed price.',
                    { price: listedFormatted }
                  )}
                </Text>
              ) : (
                <Text style={[styles.helperText, { color: colors.text.primary.secondary }]}>
                  {t(
                    'priceNegotiation.sheet.upToListedHint',
                    'Up to {{price}}. Enter any amount or choose a suggestion.',
                    { price: listedFormatted }
                  )}
                </Text>
              )}
            </View>

            {suggestions.length > 0 ? (
              <View style={styles.fieldGroup}>
                <Text style={[styles.fieldLabel, { color: colors.text.primary.secondary }]}>
                  {t('priceNegotiation.sheet.quickSuggestions', 'Quick suggestions')}
                </Text>
                <View style={styles.chipsRow}>
                  {suggestions.map((chip) => {
                    const selected = validation.valid && validation.amount === chip.amount;
                    return (
                      <Pressable
                        key={chip.percentOff}
                        onPress={() => setAmountInput(String(chip.amount))}
                        disabled={submitting}
                        style={[
                          styles.chip,
                          {
                            backgroundColor: selected ? colors.primary.main : colors.pageBackground,
                            borderColor: selected ? colors.primary.main : colors.divider,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.chipPct,
                            { color: selected ? '#FFFFFF' : colors.primary.main },
                          ]}
                        >
                          {chip.label}
                        </Text>
                        <Text
                          style={[
                            styles.chipAmt,
                            { color: selected ? '#E2E8F0' : colors.text.primary.secondary },
                          ]}
                        >
                          {formatNegotiationPrice(chip.amount, currency, i18n.language)}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            ) : null}

            <View style={styles.fieldGroup}>
              <Text style={[styles.fieldLabel, { color: colors.text.primary }]}>
                {t('priceNegotiation.sheet.noteOptional', 'Note (optional)')}
              </Text>
              <TextInput
                value={note}
                onChangeText={setNote}
                placeholder={t(
                  'priceNegotiation.sheet.notePlaceholder',
                  'Write an optional note…'
                )}
                placeholderTextColor={colors.text.primary.secondary}
                multiline
                maxLength={500}
                editable={!submitting}
                style={[
                  styles.noteInput,
                  {
                    color: colors.text.primary,
                    borderColor: colors.divider,
                    backgroundColor: colors.pageBackground,
                  },
                ]}
              />
            </View>

            <View style={[styles.infoBanner, { backgroundColor: colors.pageBackground }]}>
              <MaterialCommunityIcons
                name="information-outline"
                size={16}
                color={colors.primary.main}
                style={{ marginTop: 1 }}
              />
              <Text style={[styles.infoText, { color: colors.text.primary.secondary }]}>
                {mode === 'counter'
                  ? t(
                      'priceNegotiation.sheet.counterInfo',
                      'Counter-offer {{current}} of {{max}}. If accepted, this price is reserved for 24 h.',
                      { current: nextCounterNumber, max: MAX_NEGOTIATION_COUNTERS }
                    )
                  : t(
                      'priceNegotiation.sheet.proposeInfo',
                      'One open offer per item. If accepted, this price is reserved for you for 24 h.'
                    )}
              </Text>
            </View>

            {errorMessage ? (
              <Text style={[styles.errorText, { color: '#DC2626' }]}>{errorMessage}</Text>
            ) : null}

            <Pressable
              onPress={handleSubmit}
              disabled={!canSubmit}
              style={[
                styles.submitBtn,
                {
                  backgroundColor: canSubmit ? colors.primary.main : colors.divider,
                },
              ]}
              accessibilityRole="button"
              accessibilityLabel={submitLabel}
            >
              {submitting ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <>
                  <MaterialCommunityIcons name="send" size={18} color="#FFFFFF" />
                  <Text style={styles.submitText}>{submitLabel}</Text>
                </>
              )}
            </Pressable>
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  scrim: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(15, 23, 42, 0.45)',
  },
  sheet: {
    maxHeight: '88%',
    paddingHorizontal: 18,
    paddingTop: 16,
    paddingBottom: Platform.OS === 'ios' ? 30 : 18,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  title: {
    fontSize: 18,
    fontWeight: '700',
  },
  body: {
    gap: 14,
    paddingBottom: 6,
  },
  itemCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 10,
    borderRadius: 12,
  },
  thumb: {
    width: 40,
    height: 40,
    borderRadius: 8,
  },
  itemName: {
    fontSize: 14,
    fontWeight: '600',
  },
  itemSub: {
    fontSize: 12,
    marginTop: 1,
  },
  listedPrice: {
    fontSize: 14,
    fontWeight: '700',
  },
  compareRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    padding: 12,
    borderRadius: 12,
    gap: 12,
  },
  compareCol: {
    flex: 1,
  },
  compareLabel: {
    fontSize: 12,
  },
  compareValue: {
    fontSize: 15,
    fontWeight: '700',
    marginTop: 2,
  },
  fieldGroup: {
    gap: 6,
  },
  fieldLabel: {
    fontSize: 13,
    fontWeight: '600',
  },
  amountBox: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1.5,
    borderRadius: 12,
    paddingHorizontal: 14,
    height: 52,
  },
  amountInput: {
    flex: 1,
    fontSize: 22,
    fontWeight: '700',
    paddingVertical: 0,
  },
  currencyTag: {
    fontSize: 14,
    fontWeight: '600',
    marginLeft: 8,
  },
  helperText: {
    fontSize: 12,
  },
  errorText: {
    fontSize: 12,
    fontWeight: '500',
  },
  chipsRow: {
    flexDirection: 'row',
    gap: 8,
  },
  chip: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 10,
    paddingVertical: 8,
    paddingHorizontal: 6,
    alignItems: 'center',
  },
  chipPct: {
    fontSize: 13,
    fontWeight: '700',
  },
  chipAmt: {
    fontSize: 11,
    marginTop: 2,
  },
  noteInput: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    minHeight: 68,
    textAlignVertical: 'top',
    fontSize: 14,
  },
  infoBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    padding: 10,
    borderRadius: 10,
  },
  infoText: {
    flex: 1,
    fontSize: 12,
    lineHeight: 17,
  },
  submitBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    height: 48,
    borderRadius: 12,
    marginTop: 4,
  },
  submitText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
});
