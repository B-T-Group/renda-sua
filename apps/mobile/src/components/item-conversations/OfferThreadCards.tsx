import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Pressable,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { Text } from 'react-native-paper';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../contexts/ThemeContext';
import type {
  ItemNegotiatedPrice,
  ItemPriceOffer,
} from '../../services/itemConversationsApi';
import {
  computeDiscountPercent,
  formatHoldCountdown,
  formatNegotiationPrice,
  MAX_NEGOTIATION_COUNTERS,
} from '../../utils/priceNegotiation';

const CTA_GREEN = '#0B7A3B';

export interface ActiveOfferActionCardProps {
  offer: ItemPriceOffer;
  viewerRole: 'client' | 'merchant';
  counterpartName: string;
  latestNote?: string | null;
  busy?: boolean;
  onAccept: (note: string) => void;
  onCounter: () => void;
  onDecline: (note: string) => void;
}

export function ActiveOfferActionCard({
  offer,
  viewerRole,
  counterpartName,
  latestNote,
  busy = false,
  onAccept,
  onCounter,
  onDecline,
}: ActiveOfferActionCardProps) {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const [note, setNote] = useState('');

  // Dual-basis: merchant sees merchantAmount/merchantListedUnitPrice; client sees buyer basis
  const displayAmount =
    viewerRole === 'merchant'
      ? (offer.merchantAmount ?? offer.currentAmount)
      : offer.currentAmount;
  const displayListed =
    viewerRole === 'merchant'
      ? (offer.merchantListedUnitPrice ?? offer.listedUnitPrice)
      : offer.listedUnitPrice;

  const formattedAmount = formatNegotiationPrice(displayAmount, offer.currency, i18n.language);
  const discountPct = computeDiscountPercent(displayAmount, displayListed);
  const canCounter = offer.counterCount < (offer.maxCounters || MAX_NEGOTIATION_COUNTERS);
  const remainingCounters = Math.max(
    0,
    (offer.maxCounters || MAX_NEGOTIATION_COUNTERS) - offer.counterCount
  );

  const isCounterOffer = offer.counterCount > 0;
  const headerLabel =
    offer.lastActorRole === viewerRole
      ? t('priceNegotiation.bubble.yourOffer', 'Your offer')
      : isCounterOffer
        ? viewerRole === 'client'
          ? t('priceNegotiation.bubble.shopCounterOffer', 'Shop’s counter-offer')
          : t('priceNegotiation.bubble.namedCounterOffer', '{{name}}’s counter-offer', {
              name: counterpartName,
            })
        : t('priceNegotiation.bubble.namedOffer', '{{name}}’s offer', {
            name: counterpartName,
          });

  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: colors.surface,
          borderColor: offer.canRespond ? colors.primary.main : colors.divider,
        },
      ]}
    >
      <View style={styles.topRow}>
        <View style={styles.titleRow}>
          <MaterialCommunityIcons name="tag-outline" size={16} color={colors.primary.main} />
          <Text style={[styles.headerText, { color: colors.text.primary }]}>{headerLabel}</Text>
        </View>
        {offer.canRespond ? (
          <View style={[styles.turnBadge, { backgroundColor: '#DBEAFE' }]}>
            <Text style={[styles.turnText, { color: colors.primary.main }]}>
              {t('priceNegotiation.bubble.yourTurn', 'Your turn')}
            </Text>
          </View>
        ) : (
          <View style={[styles.turnBadge, { backgroundColor: colors.pageBackground }]}>
            <Text style={[styles.turnText, { color: colors.text.primary.secondary }]}>
              {t('priceNegotiation.bubble.waiting', 'Waiting for reply')}
            </Text>
          </View>
        )}
      </View>

      <View style={styles.priceRow}>
        <Text style={[styles.amountText, { color: colors.text.primary }]}>{formattedAmount}</Text>
        {discountPct ? (
          <Text style={[styles.discountText, { color: colors.text.primary.secondary }]}>
            -{discountPct}%
          </Text>
        ) : null}
      </View>

      {viewerRole === 'merchant' ? (
        <Text style={[styles.basisHint, { color: colors.text.primary.secondary }]}>
          {t(
            'priceNegotiation.bubble.merchantBasisHint',
            'Your price, before commission'
          )}
        </Text>
      ) : null}

      {latestNote ? (
        <Text style={[styles.noteBody, { color: colors.text.primary.secondary }]}>{latestNote}</Text>
      ) : null}

      {offer.canRespond ? (
        <>
          <TextInput
            value={note}
            onChangeText={setNote}
            placeholder={t('priceNegotiation.bubble.addNoteOptional', 'Add a note (optional)')}
            placeholderTextColor={colors.text.primary.secondary}
            editable={!busy}
            style={[
              styles.inlineNote,
              {
                color: colors.text.primary,
                borderColor: colors.divider,
                backgroundColor: colors.pageBackground,
              },
            ]}
          />

          <Pressable
            onPress={() => onAccept(note.trim())}
            disabled={busy}
            style={[styles.acceptBtn, { backgroundColor: CTA_GREEN, opacity: busy ? 0.65 : 1 }]}
            accessibilityRole="button"
          >
            {busy ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <>
                <MaterialCommunityIcons name="check" size={18} color="#FFFFFF" />
                <Text style={styles.acceptBtnText}>
                  {t('priceNegotiation.bubble.acceptAmount', 'Accept {{price}}', {
                    price: formattedAmount,
                  })}
                </Text>
              </>
            )}
          </Pressable>

          <View style={styles.secondaryRow}>
            {canCounter ? (
              <Pressable
                onPress={onCounter}
                disabled={busy}
                style={[styles.outlineBtn, { borderColor: colors.primary.main }]}
                accessibilityRole="button"
              >
                <Text style={[styles.outlineBtnText, { color: colors.primary.main }]}>
                  {t('priceNegotiation.bubble.counter', 'Counter')}
                </Text>
              </Pressable>
            ) : null}

            <Pressable
              onPress={() => onDecline(note.trim())}
              disabled={busy}
              style={[styles.outlineBtn, { borderColor: '#DC2626' }]}
              accessibilityRole="button"
            >
              <Text style={[styles.outlineBtnText, { color: '#DC2626' }]}>
                {viewerRole === 'merchant'
                  ? t('priceNegotiation.bubble.reject', 'Reject')
                  : t('priceNegotiation.bubble.decline', 'Decline')}
              </Text>
            </Pressable>
          </View>

          {offer.counterCount > 0 ? (
            <Text style={[styles.counterCaption, { color: colors.text.primary.secondary }]}>
              {t(
                'priceNegotiation.bubble.counterIndicator',
                'Counter-offer {{count}} of {{max}} · {{remaining}} remaining',
                {
                  count: offer.counterCount,
                  max: offer.maxCounters || MAX_NEGOTIATION_COUNTERS,
                  remaining: remainingCounters,
                }
              )}
            </Text>
          ) : null}
        </>
      ) : null}
    </View>
  );
}

export interface AcceptedOfferOrderCardProps {
  negotiatedPrice: ItemNegotiatedPrice;
  viewerRole: 'client' | 'merchant';
  itemName: string;
  itemImageUrl: string | null;
  listedPrice: number;
  clientFirstName?: string;
  onOrderNow?: () => void;
}

export function AcceptedOfferOrderCard({
  negotiatedPrice,
  viewerRole,
  itemName,
  itemImageUrl,
  listedPrice,
  clientFirstName,
  onOrderNow,
}: AcceptedOfferOrderCardProps) {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const [countdown, setCountdown] = useState<string | null>(() =>
    formatHoldCountdown(negotiatedPrice.expiresAt)
  );

  useEffect(() => {
    const tick = () => setCountdown(formatHoldCountdown(negotiatedPrice.expiresAt));
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [negotiatedPrice.expiresAt]);

  if (!countdown) return null;

  const displayAgreed =
    viewerRole === 'merchant'
      ? (negotiatedPrice.merchantAgreedUnitPrice ?? negotiatedPrice.agreedUnitPrice)
      : negotiatedPrice.agreedUnitPrice;
  const formattedAgreed = formatNegotiationPrice(
    displayAgreed,
    negotiatedPrice.currency,
    i18n.language
  );
  const savings = listedPrice > displayAgreed ? listedPrice - displayAgreed : 0;

  return (
    <View
      style={[
        styles.acceptedCard,
        { backgroundColor: colors.surface, borderColor: '#86EFAC' },
      ]}
    >
      <View style={styles.acceptedHeader}>
        <MaterialCommunityIcons name="check-circle" size={16} color={CTA_GREEN} />
        <Text style={[styles.acceptedTag, { color: CTA_GREEN }]}>
          {t('priceNegotiation.accepted.badge', 'OFFER ACCEPTED')}
        </Text>
      </View>

      <View style={styles.acceptedItemRow}>
        {itemImageUrl ? (
          <Image source={{ uri: itemImageUrl }} style={styles.acceptedThumb} />
        ) : (
          <View style={[styles.acceptedThumb, { backgroundColor: colors.pageBackground, alignItems: 'center', justifyContent: 'center' }]}>
            <MaterialCommunityIcons name="shopping-outline" size={20} color={colors.text.primary.secondary} />
          </View>
        )}
        <View style={{ flex: 1 }}>
          <Text numberOfLines={1} style={[styles.acceptedItemName, { color: colors.text.primary }]}>
            {itemName}
          </Text>
          <Text style={[styles.acceptedPrice, { color: CTA_GREEN }]}>
            {formattedAgreed}
          </Text>
          {viewerRole === 'client' && savings > 0 ? (
            <Text style={[styles.savingsLine, { color: colors.text.primary.secondary }]}>
              <Text style={styles.strikethrough}>
                {formatNegotiationPrice(listedPrice, negotiatedPrice.currency, i18n.language)}
              </Text>
              {' · '}
              {t('priceNegotiation.accepted.youSave', 'You save {{amount}}', {
                amount: formatNegotiationPrice(savings, negotiatedPrice.currency, i18n.language),
              })}
            </Text>
          ) : viewerRole === 'merchant' ? (
            <Text style={[styles.savingsLine, { color: colors.text.primary.secondary }]}>
              {t('priceNegotiation.bubble.merchantBasisHint', 'Your price, before commission')}
            </Text>
          ) : null}
        </View>
      </View>

      <View style={[styles.timerBar, { backgroundColor: '#ECFDF5' }]}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <MaterialCommunityIcons name="clock-outline" size={16} color={CTA_GREEN} />
          <Text style={[styles.timerLabel, { color: CTA_GREEN }]}>
            {viewerRole === 'client'
              ? t('priceNegotiation.accepted.yoursFor', 'This price is yours for')
              : t('priceNegotiation.accepted.reservedForClient', 'Reserved for {{name}} for', {
                  name: clientFirstName || t('itemConversations.clientLabel', 'the buyer'),
                })}
          </Text>
        </View>
        <Text style={[styles.timerDigits, { color: CTA_GREEN }]}>{countdown}</Text>
      </View>

      {viewerRole === 'client' && onOrderNow ? (
        <>
          <Pressable
            onPress={onOrderNow}
            style={[styles.acceptBtn, { backgroundColor: CTA_GREEN }]}
            accessibilityRole="button"
          >
            <MaterialCommunityIcons name="shopping-outline" size={18} color="#FFFFFF" />
            <Text style={styles.acceptBtnText}>
              {t('priceNegotiation.accepted.orderNowAt', 'Order now at {{price}}', {
                price: formattedAgreed,
              })}
            </Text>
          </Pressable>
          <Text style={[styles.reservedSub, { color: colors.text.primary.secondary }]}>
            {t(
              'priceNegotiation.accepted.reservedSub',
              'Reserved for you for 24 h. Choose pickup or delivery at checkout.'
            )}
          </Text>
        </>
      ) : null}
    </View>
  );
}

export interface AutoDeclinedOfferCardProps {
  listedPriceFormatted: string;
  canMakeNewOffer: boolean;
  onMakeNewOffer: () => void;
  onOrderAtListed?: () => void;
}

export function AutoDeclinedOfferCard({
  listedPriceFormatted,
  canMakeNewOffer,
  onMakeNewOffer,
  onOrderAtListed,
}: AutoDeclinedOfferCardProps) {
  const { t } = useTranslation();
  const { colors } = useTheme();

  return (
    <View style={[styles.autoDeclineCard, { backgroundColor: '#FFFBEB', borderColor: '#FDE68A' }]}>
      <View style={styles.acceptedHeader}>
        <MaterialCommunityIcons name="information-outline" size={17} color="#7A5200" />
        <Text style={[styles.autoDeclineTitle, { color: '#7A5200' }]}>
          {t('priceNegotiation.autoDeclined.title', 'Let’s try another price')}
        </Text>
      </View>
      <Text style={[styles.autoDeclineBody, { color: '#78350F' }]}>
        {t(
          'priceNegotiation.autoDeclined.body',
          'Thank you for your interest. This offer wasn’t accepted. You can try another price or order at the listed price.'
        )}
      </Text>

      {canMakeNewOffer ? (
        <Pressable
          onPress={onMakeNewOffer}
          style={[styles.acceptBtn, { backgroundColor: colors.primary.main }]}
          accessibilityRole="button"
        >
          <MaterialCommunityIcons name="tag-outline" size={18} color="#FFFFFF" />
          <Text style={styles.acceptBtnText}>
            {t('priceNegotiation.autoDeclined.makeNewOffer', 'Make a new offer')}
          </Text>
        </Pressable>
      ) : null}

      {onOrderAtListed ? (
        <Pressable
          onPress={onOrderAtListed}
          style={[styles.acceptBtn, { backgroundColor: CTA_GREEN, marginTop: 8 }]}
          accessibilityRole="button"
        >
          <MaterialCommunityIcons name="shopping-outline" size={18} color="#FFFFFF" />
          <Text style={styles.acceptBtnText}>
            {t('priceNegotiation.autoDeclined.orderAtListed', 'Order now at {{price}}', {
              price: listedPriceFormatted,
            })}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderWidth: 1.5,
    borderRadius: 14,
    padding: 14,
    marginVertical: 6,
    gap: 8,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  headerText: {
    fontSize: 13,
    fontWeight: '700',
  },
  turnBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  turnText: {
    fontSize: 11,
    fontWeight: '700',
  },
  priceRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
  },
  amountText: {
    fontSize: 22,
    fontWeight: '800',
  },
  discountText: {
    fontSize: 13,
    fontWeight: '600',
  },
  basisHint: {
    fontSize: 12,
  },
  noteBody: {
    fontSize: 13,
    lineHeight: 18,
  },
  inlineNote: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontSize: 13,
    marginTop: 2,
  },
  acceptBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 44,
    borderRadius: 10,
    marginTop: 4,
  },
  acceptBtnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
  secondaryRow: {
    flexDirection: 'row',
    gap: 8,
  },
  outlineBtn: {
    flex: 1,
    height: 40,
    borderWidth: 1.5,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  outlineBtnText: {
    fontSize: 14,
    fontWeight: '600',
  },
  counterCaption: {
    fontSize: 11,
    textAlign: 'center',
    marginTop: 2,
  },
  acceptedCard: {
    borderWidth: 1.5,
    borderRadius: 14,
    padding: 14,
    marginVertical: 8,
    gap: 10,
  },
  acceptedHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  acceptedTag: {
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
  acceptedItemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  acceptedThumb: {
    width: 44,
    height: 44,
    borderRadius: 10,
  },
  acceptedItemName: {
    fontSize: 14,
    fontWeight: '600',
  },
  acceptedPrice: {
    fontSize: 20,
    fontWeight: '800',
  },
  savingsLine: {
    fontSize: 12,
  },
  strikethrough: {
    textDecorationLine: 'line-through',
  },
  timerBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
  },
  timerLabel: {
    fontSize: 13,
    fontWeight: '600',
  },
  timerDigits: {
    fontSize: 15,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  reservedSub: {
    fontSize: 11,
    textAlign: 'center',
  },
  autoDeclineCard: {
    borderWidth: 1,
    borderRadius: 14,
    padding: 14,
    marginVertical: 8,
    gap: 8,
  },
  autoDeclineTitle: {
    fontSize: 14,
    fontWeight: '700',
  },
  autoDeclineBody: {
    fontSize: 13,
    lineHeight: 18,
  },
});
