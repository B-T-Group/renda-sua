import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { Text } from 'react-native-paper';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../contexts/ThemeContext';
import {
  createItemInquiry,
  getItemAvailabilityMeta,
  proposePriceOffer,
  type ItemAvailabilityMeta,
} from '../../services/itemConversationsApi';
import {
  clearPendingItemOffer,
  loadPendingItemOffer,
  savePendingItemOffer,
} from '../../utils/pendingItemOffer';
import {
  formatNegotiationPrice,
  isNegotiatedPriceActive,
} from '../../utils/priceNegotiation';
import { PriceOfferSheet } from './PriceOfferSheet';
import {
  containsContactInfoHint,
  formatShopResponseTime,
  isAvailabilityConfirmedToday,
} from '../../utils/itemAvailability';
import {
  clearPendingItemInquiry,
  loadPendingItemInquiry,
  savePendingItemInquiry,
} from '../../utils/pendingItemInquiry';

export interface ItemAvailabilitySectionProps {
  businessInventoryId: string;
  itemName: string;
  itemImageUrl: string | null;
  priceFormatted: string;
  listedBuyerPrice?: number;
  currency?: string;
  businessName: string;
  isAuthenticated: boolean;
  isRestaurant: boolean;
  initialConfirmedAt?: string | null;
  onOpenConversation: (conversationId: string, opts?: { justSent?: boolean }) => void;
  onRequireSignIn: () => void;
  onOrderNow?: () => void;
  autoOrder?: boolean;
  onAutoOrderHandled?: () => void;
}

export function ItemAvailabilitySection({
  businessInventoryId,
  itemName,
  itemImageUrl,
  priceFormatted,
  listedBuyerPrice,
  currency = 'XAF',
  businessName,
  isAuthenticated,
  isRestaurant,
  initialConfirmedAt,
  onOpenConversation,
  onRequireSignIn,
  onOrderNow,
  autoOrder,
  onAutoOrderHandled,
}: ItemAvailabilitySectionProps) {
  const { t, i18n } = useTranslation();
  const { colors, typography, spacing, borderRadius } = useTheme();
  const [meta, setMeta] = useState<ItemAvailabilityMeta | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [offerSheetOpen, setOfferSheetOpen] = useState(false);
  const [offerSending, setOfferSending] = useState(false);
  const [offerError, setOfferError] = useState<string | null>(null);
  const [question, setQuestion] = useState(
    t('itemConversations.defaultQuestion', 'Is this still available?')
  );
  const [note, setNote] = useState('');
  const [sending, setSending] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const onOpenConversationRef = useRef(onOpenConversation);
  onOpenConversationRef.current = onOpenConversation;
  const orderCallbacks = useRef({ onOrderNow, onAutoOrderHandled });
  orderCallbacks.current = { onOrderNow, onAutoOrderHandled };
  const autoOrderDone = useRef(false);

  useEffect(() => {
    if (!autoOrder) {
      autoOrderDone.current = false;
      return;
    }
    if (autoOrderDone.current) return;
    autoOrderDone.current = true;
    orderCallbacks.current.onAutoOrderHandled?.();
    // If a variant must be chosen or the item cannot be bought, stay on item details.
    orderCallbacks.current.onOrderNow?.();
  }, [autoOrder]);

  useEffect(() => {
    if (isRestaurant || !businessInventoryId) return;
    let active = true;
    void getItemAvailabilityMeta(businessInventoryId)
      .then((res) => {
        if (active) setMeta(res);
      })
      .catch(() => {
        // Non-blocking metadata load
      });
    return () => {
      active = false;
    };
  }, [businessInventoryId, isRestaurant, isAuthenticated]);

  // Auto-send saved guest inquiry once signed in
  useEffect(() => {
    if (!isAuthenticated || isRestaurant || !businessInventoryId) return;
    let active = true;
    void loadPendingItemInquiry().then(async (pending) => {
      if (!active || !pending || pending.businessInventoryId !== businessInventoryId) {
        return;
      }
      await clearPendingItemInquiry();
      try {
        const res = await createItemInquiry({
          businessInventoryId: pending.businessInventoryId,
          question: pending.question,
          note: pending.note || undefined,
        });
        if (active) {
          onOpenConversationRef.current(res.conversation.id, { justSent: true });
        }
      } catch (err: any) {
        const existingId = err?.response?.conversationId ?? err?.conversationId;
        if (active && existingId) {
          onOpenConversationRef.current(existingId);
        }
      }
    });
    return () => {
      active = false;
    };
  }, [isAuthenticated, isRestaurant, businessInventoryId]);

  const handleSend = useCallback(async () => {
    const trimmedQ = question.trim() || t('itemConversations.defaultQuestion', 'Is this still available?');
    const trimmedNote = note.trim();
    setErrorMsg(null);

    if (!isAuthenticated) {
      await savePendingItemInquiry({
        businessInventoryId,
        question: trimmedQ,
        note: trimmedNote,
        itemName,
        businessName,
      });
      setSheetOpen(false);
      onRequireSignIn();
      return;
    }

    setSending(true);
    try {
      const res = await createItemInquiry({
        businessInventoryId,
        question: trimmedQ,
        note: trimmedNote || undefined,
      });
      setSheetOpen(false);
      setNote('');
      setMeta((prev) =>
        prev
          ? {
              ...prev,
              existingConversationId: res.conversation.id,
              existingConversationStatus: res.conversation.status,
            }
          : prev
      );
      onOpenConversation(res.conversation.id, { justSent: true });
    } catch (err: any) {
      const existingId = err?.response?.conversationId ?? err?.conversationId;
      if (existingId) {
        setSheetOpen(false);
        onOpenConversation(existingId);
        return;
      }
      setErrorMsg(
        err?.message ||
          t('itemConversations.sendFailed', 'Could not send your question. Please try again.')
      );
    } finally {
      setSending(false);
    }
  }, [
    businessInventoryId,
    businessName,
    isAuthenticated,
    itemName,
    note,
    onOpenConversation,
    onRequireSignIn,
    question,
    t,
  ]);


  // Auto-send saved guest price offer once signed in
  useEffect(() => {
    if (!isAuthenticated || isRestaurant || !businessInventoryId) return;
    let active = true;
    void loadPendingItemOffer().then(async (pending) => {
      if (!active || !pending || pending.businessInventoryId !== businessInventoryId) return;
      await clearPendingItemOffer();
      try {
        const res = await proposePriceOffer({
          businessInventoryId,
          amount: pending.amount,
          note: pending.note || undefined,
        });
        if (!active) return;
        setMeta((prev) =>
          prev
            ? {
                ...prev,
                existingConversationId: res.conversationId,
                activeOffer: res.autoDeclined ? null : res.offer,
              }
            : prev
        );
        onOpenConversationRef.current(res.conversationId);
      } catch {
        // Ignore if item is no longer eligible or an open offer already exists
      }
    });
    return () => {
      active = false;
    };
  }, [businessInventoryId, isAuthenticated, isRestaurant]);

  const handleSubmitOffer = useCallback(
    async (amount: number, offerNote: string) => {
      setOfferError(null);
      if (!isAuthenticated) {
        await savePendingItemOffer({
          businessInventoryId,
          amount,
          note: offerNote,
          itemName,
          businessName,
        });
        setOfferSheetOpen(false);
        onRequireSignIn();
        return;
      }
      setOfferSending(true);
      try {
        const res = await proposePriceOffer({
          businessInventoryId,
          amount,
          note: offerNote || undefined,
        });
        setOfferSheetOpen(false);
        setMeta((prev) =>
          prev
            ? {
                ...prev,
                existingConversationId: res.conversationId,
                activeOffer: res.autoDeclined ? null : res.offer,
              }
            : prev
        );
        onOpenConversation(res.conversationId);
      } catch (err: any) {
        setOfferError(
          err?.message ||
            t('priceNegotiation.errors.submitFailed', 'Could not send your offer. Please try again.')
        );
      } finally {
        setOfferSending(false);
      }
    },
    [businessInventoryId, businessName, isAuthenticated, itemName, onOpenConversation, onRequireSignIn, t]
  );

  if (isRestaurant || meta?.isRestaurant) {
    return null;
  }

  const confirmedAt = meta?.availabilityConfirmedAt ?? initialConfirmedAt ?? null;
  const confirmedToday = isAvailabilityConfirmedToday(confirmedAt);
  const responseTimeText = formatShopResponseTime(
    meta?.shopAverageResponseMinutes,
    i18n.language
  );
  const hasExisting = Boolean(meta?.existingConversationId);
  const showContactWarning = containsContactInfoHint(`${question} ${note}`);

  return (
    <View style={{ marginTop: spacing.sm, gap: spacing.sm }}>
      {confirmedToday ? (
        <Pressable
          onPress={onOrderNow}
          accessibilityRole="button"
          style={[
            styles.confirmedPill,
            {
              backgroundColor: '#ECFDF5',
              borderColor: '#A7F3D0',
              borderRadius: borderRadius.full,
            },
          ]}
        >
          <MaterialCommunityIcons name="check-circle" size={16} color="#0B7A3B" />
          <Text style={[typography.caption, { color: '#0B7A3B', fontWeight: '700' }]}>
            {t('itemConversations.confirmedToday', 'In stock, confirmed today')}
          </Text>
          {onOrderNow ? (
            <MaterialCommunityIcons name="chevron-right" size={15} color="#0B7A3B" />
          ) : null}
        </Pressable>
      ) : null}


      {meta?.activeNegotiatedPrice && isNegotiatedPriceActive(meta.activeNegotiatedPrice) ? (
        <Pressable
          onPress={onOrderNow}
          accessibilityRole="button"
          testID="accepted-offer-banner"
          style={[
            styles.askCard,
            {
              backgroundColor: '#ECFDF5',
              borderColor: '#86EFAC',
              borderRadius: borderRadius.md,
              padding: spacing.md,
            },
          ]}
        >
          <View style={[styles.askIconWrap, { backgroundColor: '#0B7A3B' }]}>
            <MaterialCommunityIcons name="check-decagram" size={20} color="#FFFFFF" />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[typography.subtitle2, { color: '#0B7A3B', fontWeight: '700' }]}>
              {t('priceNegotiation.itemDetail.acceptedBannerTitle', 'Your price: {{price}}', {
                price: formatNegotiationPrice(
                  meta.activeNegotiatedPrice.agreedUnitPrice,
                  meta.activeNegotiatedPrice.currency,
                  i18n.language
                ),
              })}
            </Text>
            <Text style={[typography.caption, { color: '#065F46', marginTop: 2 }]}>
              {t(
                'priceNegotiation.itemDetail.acceptedBannerSub',
                'Reserved for you for 24 h · Tap to order now'
              )}
            </Text>
          </View>
          <MaterialCommunityIcons name="chevron-right" size={20} color="#0B7A3B" />
        </Pressable>
      ) : null}

      {meta?.negotiationEligible && (listedBuyerPrice ?? 0) > 0 && !meta?.activeNegotiatedPrice ? (
        <View
          testID="item-accepts-offers-card"
          style={[
            styles.askCard,
            {
              backgroundColor: colors.primaryTint,
              borderColor: colors.primary.light,
              borderRadius: borderRadius.md,
              padding: spacing.md,
            },
          ]}
        >
          <View style={[styles.askIconWrap, { backgroundColor: colors.primary.main }]}>
            <MaterialCommunityIcons name="tag-outline" size={20} color="#FFFFFF" />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[typography.subtitle2, { color: colors.primary.dark, fontWeight: '700' }]}>
              {t('priceNegotiation.itemDetail.acceptsOffersTitle', 'This item accepts offers')}
            </Text>
            <Text style={[typography.caption, { color: colors.text.secondary, marginTop: 2 }]}>
              {t(
                'priceNegotiation.itemDetail.acceptsOffersSub',
                'Propose a price to {{shop}} in your item conversation.',
                { shop: businessName }
              )}
            </Text>
          </View>
          <Pressable
            onPress={() => {
              if (meta?.activeOffer && meta?.existingConversationId) {
                onOpenConversation(meta.existingConversationId);
              } else {
                setOfferError(null);
                setOfferSheetOpen(true);
              }
            }}
            accessibilityRole="button"
            testID="make-an-offer-button"
            style={{
              backgroundColor: colors.primary.main,
              paddingHorizontal: 12,
              paddingVertical: 8,
              borderRadius: borderRadius.md,
            }}
          >
            <Text style={[typography.caption, { color: '#FFFFFF', fontWeight: '700' }]}>
              {meta?.activeOffer
                ? t('priceNegotiation.itemDetail.viewOffer', 'View offer')
                : t('priceNegotiation.itemDetail.makeOffer', 'Make an offer')}
            </Text>
          </Pressable>
        </View>
      ) : null}

      <Pressable
        onPress={() => {
          if (hasExisting && meta?.existingConversationId) {
            onOpenConversation(meta.existingConversationId);
          } else {
            setErrorMsg(null);
            setSheetOpen(true);
          }
        }}
        accessibilityRole="button"
        testID="ask-availability-card"
        style={[
          styles.askCard,
          {
            backgroundColor: colors.primaryTint,
            borderColor: colors.primary.light,
            borderRadius: borderRadius.md,
            padding: spacing.md,
          },
        ]}
      >
        <View style={[styles.askIconWrap, { backgroundColor: colors.primary.main }]}>
          <MaterialCommunityIcons name="message-question-outline" size={20} color="#FFFFFF" />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={[typography.subtitle2, { color: colors.primary.dark, fontWeight: '700' }]}>
            {hasExisting
              ? t('itemConversations.viewConversation', 'View conversation')
              : t('itemConversations.askTitle', 'Ask about availability')}
          </Text>
          {responseTimeText ? (
            <Text style={[typography.caption, { color: colors.text.secondary, marginTop: 2 }]}>
              {responseTimeText}
            </Text>
          ) : (
            <Text style={[typography.caption, { color: colors.text.secondary, marginTop: 2 }]}>
              {t(
                'itemConversations.askSubtitle',
                'Message {{shop}} directly on Rendasua',
                { shop: businessName }
              )}
            </Text>
          )}
        </View>
        <MaterialCommunityIcons name="chevron-right" size={20} color={colors.primary.main} />
      </Pressable>

      <Modal
        visible={sheetOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setSheetOpen(false)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.modalBackdrop}
        >
          <Pressable style={styles.backdropDismiss} onPress={() => setSheetOpen(false)} />
          <View
            style={[
              styles.sheet,
              {
                backgroundColor: colors.surface,
                borderTopLeftRadius: borderRadius.xl,
                borderTopRightRadius: borderRadius.xl,
                padding: spacing.lg,
              },
            ]}
          >
            <View style={styles.sheetHeader}>
              <View style={{ flex: 1 }}>
                <Text style={[typography.h6, { color: colors.text.primary, fontWeight: '700' }]}>
                  {t('itemConversations.askTitle', 'Ask about availability')}
                </Text>
                <Text style={[typography.caption, { color: colors.text.secondary, marginTop: 2 }]}>
                  {t('itemConversations.messageShop', 'Message {{shop}}', { shop: businessName })}
                </Text>
              </View>
              <Pressable onPress={() => setSheetOpen(false)} hitSlop={10}>
                <MaterialCommunityIcons name="close" size={22} color={colors.text.secondary} />
              </Pressable>
            </View>

            <View
              style={[
                styles.itemPreview,
                {
                  backgroundColor: colors.pageBackground,
                  borderColor: colors.divider,
                  borderRadius: borderRadius.md,
                  padding: spacing.sm,
                  marginTop: spacing.md,
                },
              ]}
            >
              {itemImageUrl ? (
                <Image source={{ uri: itemImageUrl }} style={styles.itemThumb} />
              ) : (
                <View style={[styles.itemThumb, { backgroundColor: colors.divider }]} />
              )}
              <View style={{ flex: 1 }}>
                <Text
                  style={[typography.body2, { color: colors.text.primary, fontWeight: '600' }]}
                  numberOfLines={1}
                >
                  {itemName}
                </Text>
                <Text style={[typography.subtitle2, { color: colors.primary.main, fontWeight: '700' }]}>
                  {priceFormatted}
                </Text>
              </View>
            </View>

            <Text style={[typography.caption, { color: colors.text.secondary, marginTop: spacing.md, fontWeight: '600' }]}>
              {t('itemConversations.yourQuestion', 'Your question')}
            </Text>
            <TextInput
              value={question}
              onChangeText={setQuestion}
              style={[
                styles.input,
                {
                  color: colors.text.primary,
                  borderColor: colors.divider,
                  backgroundColor: colors.pageBackground,
                  borderRadius: borderRadius.md,
                },
              ]}
              placeholder={t('itemConversations.defaultQuestion', 'Is this still available?')}
              placeholderTextColor={colors.text.disabled}
              maxLength={300}
            />

            <Text style={[typography.caption, { color: colors.text.secondary, marginTop: spacing.sm, fontWeight: '600' }]}>
              {t('itemConversations.addNoteOptional', 'Add a note (optional)')}
            </Text>
            <TextInput
              value={note}
              onChangeText={setNote}
              multiline
              numberOfLines={3}
              style={[
                styles.input,
                styles.noteInput,
                {
                  color: colors.text.primary,
                  borderColor: colors.divider,
                  backgroundColor: colors.pageBackground,
                  borderRadius: borderRadius.md,
                },
              ]}
              placeholder={t(
                'itemConversations.notePlaceholder',
                'Could I pick it up tomorrow?'
              )}
              placeholderTextColor={colors.text.disabled}
              maxLength={500}
            />

            {responseTimeText ? (
              <View style={styles.responseHintRow}>
                <MaterialCommunityIcons
                  name="clock-outline"
                  size={15}
                  color={colors.text.secondary}
                />
                <Text style={[typography.caption, { color: colors.text.secondary, flex: 1 }]}>
                  {responseTimeText}
                </Text>
              </View>
            ) : null}

            {showContactWarning ? (
              <View style={styles.warningBox}>
                <MaterialCommunityIcons name="shield-alert-outline" size={16} color="#7A5200" />
                <Text style={[typography.caption, { color: '#7A5200', flex: 1 }]}>
                  {t(
                    'itemConversations.contactMaskNotice',
                    'Phone numbers and links will be hidden. Keep your conversation on Rendasua.'
                  )}
                </Text>
              </View>
            ) : null}

            {errorMsg ? (
              <Text style={[typography.caption, { color: colors.error.main, marginTop: spacing.xs }]}>
                {errorMsg}
              </Text>
            ) : null}

            <Pressable
              onPress={() => void handleSend()}
              disabled={sending}
              style={[
                styles.sendButton,
                {
                  backgroundColor: colors.primary.main,
                  borderRadius: borderRadius.md,
                  marginTop: spacing.md,
                  opacity: sending ? 0.7 : 1,
                },
              ]}
            >
              {sending ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <>
                  <MaterialCommunityIcons name="send" size={18} color="#FFFFFF" />
                  <Text style={[typography.button, { color: '#FFFFFF', fontWeight: '700' }]}>
                    {isAuthenticated
                      ? t('itemConversations.sendQuestion', 'Send question')
                      : t('itemConversations.signInToSend', 'Sign in to send question')}
                  </Text>
                </>
              )}
            </Pressable>

            <Text
              style={[
                typography.caption,
                {
                  color: colors.text.disabled,
                  textAlign: 'center',
                  marginTop: spacing.sm,
                },
              ]}
            >
              {t(
                'itemConversations.stayOnRendasuaNote',
                'Don’t share phone numbers or links. Keep your conversation on Rendasua.'
              )}
            </Text>
          </View>
        </KeyboardAvoidingView>
      </Modal>
      {(listedBuyerPrice ?? 0) > 0 ? (
        <PriceOfferSheet
          visible={offerSheetOpen}
          mode="propose"
          viewerRole="client"
          itemName={itemName}
          itemImageUrl={itemImageUrl}
          listedPrice={listedBuyerPrice ?? 0}
          currency={currency}
          submitting={offerSending}
          errorMessage={offerError}
          onClose={() => setOfferSheetOpen(false)}
          onSubmit={handleSubmitOffer}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  confirmedPill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderWidth: 1,
  },
  askCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderWidth: 1,
  },
  askIconWrap: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalBackdrop: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(15, 23, 42, 0.45)',
  },
  backdropDismiss: {
    flex: 1,
  },
  sheet: {
    maxHeight: '88%',
  },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 12,
  },
  itemPreview: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
  },
  itemThumb: {
    width: 44,
    height: 44,
    borderRadius: 8,
  },
  input: {
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginTop: 6,
    fontSize: 15,
  },
  noteInput: {
    minHeight: 72,
    textAlignVertical: 'top',
  },
  responseHintRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 10,
  },
  warningBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#FEF9E7',
    borderColor: '#F5B91E',
    borderWidth: 1,
    borderRadius: 8,
    padding: 10,
    marginTop: 10,
  },
  sendButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 14,
  },
});
