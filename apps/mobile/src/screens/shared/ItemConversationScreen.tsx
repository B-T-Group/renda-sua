import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  FlatList,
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
import { useIsFocused, useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '../../contexts/ThemeContext';
import { formatCatalogMoney } from '../../utils/catalogInventoryDisplay';
import {
  acceptPriceOffer,
  counterPriceOffer,
  declinePriceOffer,
  getItemConversation,
  markItemConversationRead,
  proposePriceOffer,
  respondToItemInquiry,
  sendItemConversationMessage,
  type ItemConversationDetail,
  type ItemConversationMessage,
} from '../../services/itemConversationsApi';
import {
  AcceptedOfferOrderCard,
  ActiveOfferActionCard,
  AutoDeclinedOfferCard,
} from '../../components/item-conversations/OfferThreadCards';
import { PriceOfferSheet } from '../../components/item-conversations/PriceOfferSheet';
import {
  formatNegotiationPrice,
  isNegotiatedPriceActive,
} from '../../utils/priceNegotiation';
import {
  containsContactInfoHint,
  formatShopResponseTime,
  isAvailabilityConfirmedToday,
} from '../../utils/itemAvailability';

type RouteParams = {
  ItemConversation: {
    conversationId: string;
    justSent?: boolean;
  };
};

function formatPrice(amount: number | null, currency: string): string {
  if (amount == null) return '';
  return formatCatalogMoney(amount, currency);
}

function formatTime(iso: string): string {
  return new Date(iso).toLocaleTimeString(undefined, {
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function ItemConversationScreen() {
  const { t, i18n } = useTranslation();
  const { colors, typography, spacing, borderRadius } = useTheme();
  const navigation = useNavigation<any>();
  const route = useRoute<RouteProp<RouteParams, 'ItemConversation'>>();
  const { conversationId, justSent } = route.params;
  const isFocused = useIsFocused();

  const [detail, setDetail] = useState<ItemConversationDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [composerText, setComposerText] = useState('');
  const [sending, setSending] = useState(false);
  const [responding, setResponding] = useState(false);
  const [unavailableSheetOpen, setUnavailableSheetOpen] = useState(false);
  const [unavailableNote, setUnavailableNote] = useState(
    t('itemConversations.defaultUnavailableNote', 'Sorry, this item is currently unavailable.')
  );
  const [markOutOfStock, setMarkOutOfStock] = useState(true);
  const [offerBusy, setOfferBusy] = useState(false);
  const [offerSheetMode, setOfferSheetMode] = useState<'propose' | 'counter' | null>(null);
  const [offerSheetError, setOfferSheetError] = useState<string | null>(null);
  const listRef = useRef<FlatList<ItemConversationMessage>>(null);

  const load = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setError(null);
    try {
      const data = await getItemConversation(conversationId);
      setDetail(data);
      if (data.conversation.unreadCount > 0) {
        void markItemConversationRead(conversationId).catch(() => undefined);
      }
    } catch (e: any) {
      setError(e?.message ?? t('common.error', 'Something went wrong'));
    } finally {
      if (!silent) setLoading(false);
    }
  }, [conversationId, t]);

  const loadedConversation = useRef<string | null>(null);
  useEffect(() => {
    if (!isFocused) return;
    void load(loadedConversation.current === conversationId);
    loadedConversation.current = conversationId;
    const interval = setInterval(() => {
      if (AppState.currentState === 'active') void load(true);
    }, 15000);
    return () => clearInterval(interval);
  }, [load, isFocused, conversationId]);

  const handleSendText = useCallback(
    async (textOverride?: string) => {
      const text = (textOverride ?? composerText).trim();
      if (!text || sending) return;
      setSending(true);
      try {
        const res = await sendItemConversationMessage(conversationId, text);
        setComposerText('');
        setDetail((prev) =>
          prev
            ? {
                ...prev,
                conversation: res.conversation,
                messages: [...prev.messages, res.message],
              }
            : prev
        );
        setTimeout(() => listRef.current?.scrollToEnd({ animated: true }), 100);
      } catch (e: any) {
        setError(e?.message ?? t('common.error'));
      } finally {
        setSending(false);
      }
    },
    [composerText, conversationId, sending, t]
  );

  const handleMerchantRespond = useCallback(
    async (action: 'available' | 'unavailable', opts?: { note?: string; markOutOfStock?: boolean }) => {
      if (responding) return;
      setResponding(true);
      try {
        const res = await respondToItemInquiry(conversationId, {
          action,
          note: opts?.note,
          markOutOfStock: opts?.markOutOfStock,
        });
        setUnavailableSheetOpen(false);
        setDetail((prev) =>
          prev
            ? {
                ...prev,
                conversation: res.conversation,
                messages: [...prev.messages, res.message],
              }
            : prev
        );
      } catch (e: any) {
        setError(e?.message ?? t('common.error'));
      } finally {
        setResponding(false);
      }
    },
    [conversationId, responding, t]
  );

  const openOrderNow = useCallback(() => {
    if (!detail) return;
    navigation.navigate('InventoryItemDetail', {
      inventoryItemId: detail.conversation.businessInventoryId,
      autoOpenCheckout: true,
    });
  }, [detail, navigation]);

const handleAcceptOffer = useCallback(
    async (note: string) => {
      const offerId = detail?.activeOffer?.id;
      if (!offerId || offerBusy) return;
      setOfferBusy(true);
      setError(null);
      try {
        await acceptPriceOffer(offerId, note ? { note } : undefined);
        await load(true);
        setTimeout(() => listRef.current?.scrollToEnd({ animated: true }), 120);
      } catch (e: any) {
        setError(e?.message ?? t('common.error', 'Something went wrong'));
      } finally {
        setOfferBusy(false);
      }
    },
    [detail?.activeOffer?.id, load, offerBusy, t]
  );

  const handleDeclineOffer = useCallback(
    async (note: string) => {
      const offerId = detail?.activeOffer?.id;
      if (!offerId || offerBusy) return;
      setOfferBusy(true);
      setError(null);
      try {
        await declinePriceOffer(offerId, note ? { note } : undefined);
        await load(true);
      } catch (e: any) {
        setError(e?.message ?? t('common.error', 'Something went wrong'));
      } finally {
        setOfferBusy(false);
      }
    },
    [detail?.activeOffer?.id, load, offerBusy, t]
  );

  const handleOfferSheetSubmit = useCallback(
    async (amount: number, note: string) => {
      if (!detail || offerBusy) return;
      setOfferBusy(true);
      setOfferSheetError(null);
      try {
        if (offerSheetMode === 'counter' && detail.activeOffer) {
          await counterPriceOffer(detail.activeOffer.id, {
            amount,
            note: note || undefined,
          });
        } else {
          await proposePriceOffer({
            businessInventoryId: detail.conversation.businessInventoryId,
            amount,
            note: note || undefined,
          });
        }
        setOfferSheetMode(null);
        await load(true);
        setTimeout(() => listRef.current?.scrollToEnd({ animated: true }), 120);
      } catch (e: any) {
        setOfferSheetError(
          e?.message ?? t('priceNegotiation.errors.submitFailed', 'Could not send your offer.')
        );
      } finally {
        setOfferBusy(false);
      }
    },
    [detail, load, offerBusy, offerSheetMode, t]
  );


  if (loading && !detail) {
    return (
      <SafeAreaView style={[styles.center, { backgroundColor: colors.pageBackground }]}>
        <ActivityIndicator size="large" color={colors.primary.main} />
      </SafeAreaView>
    );
  }

  if (error && !detail) {
    return (
      <SafeAreaView style={[styles.center, { backgroundColor: colors.pageBackground, padding: spacing.lg }]}>
        <Text style={[typography.body1, { color: colors.error.main, textAlign: 'center' }]}>
          {error}
        </Text>
        <Pressable onPress={() => void load(false)} style={{ marginTop: spacing.md }}>
          <Text style={[typography.button, { color: colors.primary.main }]}>
            {t('common.retry', 'Retry')}
          </Text>
        </Pressable>
      </SafeAreaView>
    );
  }

  if (!detail) return null;

  const { conversation, messages, shopAverageResponseMinutes, similarItems } = detail;
  const isMerchant = conversation.viewerRole === 'merchant';
  const isClosed = conversation.status === 'closed';
  const isAvailable = conversation.status === 'available';
  const isUnavailable = conversation.status === 'unavailable';
  const isOpen = conversation.status === 'open';
  const confirmedToday = isAvailabilityConfirmedToday(
    conversation.item.availabilityConfirmedAt
  );
  const responseTimeText = formatShopResponseTime(
    shopAverageResponseMinutes,
    i18n.language
  );
  const displayPrice = isMerchant
    ? formatPrice(conversation.item.sellingPrice, conversation.item.currency)
    : formatPrice(conversation.item.buyerPrice, conversation.item.currency);

  const headerTitle = isMerchant
    ? conversation.clientFirstName
    : conversation.item.businessName;
  const headerSubtitle = isMerchant
    ? t('itemConversations.clientLabel', 'Client')
    : [t('itemConversations.shopLabel', 'Shop'), conversation.item.locationCity]
        .filter(Boolean)
        .join(' · ');

  const quickReplies = isMerchant
    ? [
        t('itemConversations.qrMerchantAvailable', 'Available'),
        t('itemConversations.qrMerchantPickup', 'Pickup available'),
        t('itemConversations.qrMerchantDelivery', 'Delivery available'),
      ]
    : [
        t('itemConversations.qrClientDelivery', 'Can I get delivery?'),
        t('itemConversations.qrClientVariants', 'Other colours/sizes?'),
      ];

  const showContactWarning = containsContactInfoHint(composerText);

  const renderMessage = ({ item: msg }: { item: ItemConversationMessage }) => {
    if (msg.senderRole === 'system') {
      return (
        <View style={styles.systemBanner}>
          <MaterialCommunityIcons name="clock-alert-outline" size={18} color="#7A5200" />
          <Text style={[typography.caption, { color: '#7A5200', flex: 1 }]}>
            {msg.body}
          </Text>
        </View>
      );
    }

    const isOwn =
      (isMerchant && msg.senderRole === 'merchant') ||
      (!isMerchant && msg.senderRole === 'client');

    return (
      <View
        style={[
          styles.bubbleWrap,
          isOwn ? styles.bubbleWrapOwn : styles.bubbleWrapOther,
        ]}
      >
        <View
          style={[
            styles.bubble,
            {
              backgroundColor: isOwn ? colors.primary.main : colors.surface,
              borderColor: isOwn ? colors.primary.main : colors.divider,
              borderRadius: borderRadius.lg,
            },
          ]}
        >
          <Text style={[typography.body2, { color: isOwn ? '#FFFFFF' : colors.text.primary }]}>
            {(() => {
              const meta = msg.metadata ?? {};
              const cur = String(meta.currency ?? conversation.item.currency ?? 'XAF');
              if (
                msg.messageType === 'price_offer' ||
                msg.messageType === 'price_counter' ||
                msg.messageType === 'price_accepted' ||
                msg.messageType === 'price_rejected'
              ) {
                const rawAmt =
                  isMerchant
                    ? (meta.merchantAmount ?? meta.merchantAgreedUnitPrice ?? meta.amount ?? meta.agreedUnitPrice)
                    : (meta.amount ?? meta.agreedUnitPrice);
                if (typeof rawAmt === 'number' && rawAmt > 0) {
                  const formatted = formatNegotiationPrice(rawAmt, cur, i18n.language);
                  const notePart = msg.body.includes(': ') ? msg.body.slice(msg.body.indexOf(': ') + 2) : '';
                  if (msg.messageType === 'price_offer') {
                    return notePart
                      ? t('priceNegotiation.msg.offeredWithNote', 'Offered {{price}}: {{note}}', { price: formatted, note: notePart })
                      : t('priceNegotiation.msg.offered', 'Offered {{price}}', { price: formatted });
                  }
                  if (msg.messageType === 'price_counter') {
                    return notePart
                      ? t('priceNegotiation.msg.counteredWithNote', 'Counter-offered {{price}}: {{note}}', { price: formatted, note: notePart })
                      : t('priceNegotiation.msg.countered', 'Counter-offered {{price}}', { price: formatted });
                  }
                  if (msg.messageType === 'price_accepted') {
                    return notePart
                      ? t('priceNegotiation.msg.acceptedWithNote', 'Accepted {{price}}: {{note}}', { price: formatted, note: notePart })
                      : t('priceNegotiation.msg.accepted', 'Accepted {{price}} (reserved for 24 h)', { price: formatted });
                  }
                }
              }
              return msg.body;
            })()}
          </Text>
          {msg.wasMasked ? (
            <Text
              style={[
                typography.caption,
                {
                  color: isOwn ? 'rgba(255,255,255,0.85)' : '#7A5200',
                  marginTop: 4,
                  fontSize: 11,
                },
              ]}
            >
              {t(
                'itemConversations.maskedInlineNote',
                'Contact details or links were hidden to keep this conversation on Rendasua.'
              )}
            </Text>
          ) : null}
          <Text
            style={[
              typography.caption,
              {
                color: isOwn ? 'rgba(255,255,255,0.75)' : colors.text.disabled,
                alignSelf: 'flex-end',
                marginTop: 4,
                fontSize: 11,
              },
            ]}
          >
            {formatTime(msg.createdAt)}
          </Text>
        </View>
      </View>
    );
  };

  const footerContent = (
    <View style={{ gap: spacing.md, paddingTop: spacing.sm, paddingBottom: spacing.lg }}>
      {justSent && isOpen && !isMerchant ? (
        <View
          style={[
            styles.justSentCard,
            {
              backgroundColor: colors.surface,
              borderColor: colors.divider,
              borderRadius: borderRadius.lg,
              padding: spacing.md,
            },
          ]}
        >
          <View style={styles.justSentIcon}>
            <MaterialCommunityIcons name="check" size={22} color="#0B7A3B" />
          </View>
          <Text style={[typography.subtitle1, { color: colors.text.primary, fontWeight: '700' }]}>
            {t('itemConversations.questionSentTitle', 'Question sent')}
          </Text>
          <Text style={[typography.caption, { color: colors.text.secondary, textAlign: 'center' }]}>
            {t(
              'itemConversations.questionSentBody',
              'We’ll notify you as soon as the shop replies. If there’s no reply after 4 hours, we’ll remind the shop, and after 24 hours we’ll show you similar items.'
            )}
          </Text>
          {responseTimeText ? (
            <Text style={[typography.caption, { color: colors.primary.main, fontWeight: '600' }]}>
              {responseTimeText}
            </Text>
          ) : null}
        </View>
      ) : null}

      {/* Merchant quick response bar for open inquiry */}
      {isMerchant && isOpen ? (
        <View
          style={[
            styles.merchantActionCard,
            {
              backgroundColor: colors.surface,
              borderColor: colors.divider,
              borderRadius: borderRadius.lg,
              padding: spacing.md,
            },
          ]}
        >
          <Text style={[typography.caption, { color: '#0B7A3B', marginBottom: spacing.sm }]}>
            {t(
              'itemConversations.merchantAvailableHint',
              'Tap “Available” to reply and show other shoppers that stock was confirmed today.'
            )}
          </Text>
          <View style={styles.merchantActionRow}>
            <Pressable
              onPress={() => void handleMerchantRespond('available')}
              disabled={responding}
              style={[styles.availBtn, { backgroundColor: '#0B7A3B', borderRadius: borderRadius.md }]}
            >
              <MaterialCommunityIcons name="check" size={18} color="#FFFFFF" />
              <Text style={[typography.button, { color: '#FFFFFF', fontWeight: '700' }]}>
                {t('itemConversations.availableBtn', 'Available')}
              </Text>
            </Pressable>
            <Pressable
              onPress={() => setUnavailableSheetOpen(true)}
              disabled={responding}
              style={[
                styles.unavailBtn,
                { borderColor: '#DC2626', borderRadius: borderRadius.md },
              ]}
            >
              <MaterialCommunityIcons name="close" size={18} color="#DC2626" />
              <Text style={[typography.button, { color: '#DC2626', fontWeight: '700' }]}>
                {t('itemConversations.unavailableBtn', 'Unavailable')}
              </Text>
            </Pressable>
          </View>
        </View>
      ) : null}


      {/* Active price negotiation offer card */}
      {detail.activeOffer ? (
        <ActiveOfferActionCard
          offer={detail.activeOffer}
          viewerRole={isMerchant ? 'merchant' : 'client'}
          counterpartName={isMerchant ? conversation.clientFirstName : conversation.item.businessName}
          busy={offerBusy}
          onAccept={(note) => void handleAcceptOffer(note)}
          onCounter={() => {
            setOfferSheetError(null);
            setOfferSheetMode('counter');
          }}
          onDecline={(note) => void handleDeclineOffer(note)}
        />
      ) : null}

      {/* Accepted offer: 24h reserved price + Order now card */}
      {detail.activeNegotiatedPrice && isNegotiatedPriceActive(detail.activeNegotiatedPrice) ? (
        <AcceptedOfferOrderCard
          negotiatedPrice={detail.activeNegotiatedPrice}
          viewerRole={isMerchant ? 'merchant' : 'client'}
          itemName={conversation.item.name}
          itemImageUrl={conversation.item.imageUrl}
          listedPrice={
            isMerchant
              ? Number(conversation.item.sellingPrice ?? 0)
              : Number(conversation.item.buyerPrice ?? conversation.item.sellingPrice ?? 0)
          }
          clientFirstName={conversation.clientFirstName}
          onOrderNow={!isMerchant ? openOrderNow : undefined}
        />
      ) : null}

      {/* Polite auto-declined state (never reveals merchant minimum) */}
      {!isMerchant &&
      !detail.activeOffer &&
      !(detail.activeNegotiatedPrice && isNegotiatedPriceActive(detail.activeNegotiatedPrice)) &&
      detail.offerHistory?.[0]?.status === 'auto_declined' ? (
        <AutoDeclinedOfferCard
          listedPriceFormatted={displayPrice}
          canMakeNewOffer={Boolean(detail.negotiationEligible)}
          onMakeNewOffer={() => {
            setOfferSheetError(null);
            setOfferSheetMode('propose');
          }}
          onOrderAtListed={openOrderNow}
        />
      ) : null}

      {/* READY TO ORDER card when available */}
      {isAvailable && !(detail.activeNegotiatedPrice && isNegotiatedPriceActive(detail.activeNegotiatedPrice)) ? (
        <View
          style={[
            styles.readyCard,
            {
              backgroundColor: colors.surface,
              borderColor: '#0B7A3B',
              borderRadius: borderRadius.lg,
              padding: spacing.md,
            },
          ]}
        >
          <Text style={[typography.caption, { color: '#0B7A3B', fontWeight: '800', letterSpacing: 0.6 }]}>
            {t('itemConversations.readyToOrder', 'READY TO ORDER')}
          </Text>
          <View style={styles.readyItemRow}>
            {conversation.item.imageUrl ? (
              <Image source={{ uri: conversation.item.imageUrl }} style={styles.readyThumb} />
            ) : (
              <View style={[styles.readyThumb, { backgroundColor: colors.divider }]} />
            )}
            <View style={{ flex: 1 }}>
              <Text style={[typography.body2, { color: colors.text.primary, fontWeight: '600' }]} numberOfLines={2}>
                {conversation.item.name}
              </Text>
              <Text style={[typography.subtitle1, { color: colors.text.primary, fontWeight: '800' }]}>
                {displayPrice}
              </Text>
              {confirmedToday ? (
                <Text style={[typography.caption, { color: '#0B7A3B', fontWeight: '600' }]}>
                  ✓ {t('itemConversations.confirmedToday', 'In stock, confirmed today')}
                </Text>
              ) : null}
            </View>
          </View>

          {!isMerchant ? (
            <>
              <Pressable
                onPress={openOrderNow}
                style={[styles.orderNowBtn, { backgroundColor: '#0B7A3B', borderRadius: borderRadius.md }]}
              >
                <MaterialCommunityIcons name="shopping-outline" size={19} color="#FFFFFF" />
                <Text style={[typography.button, { color: '#FFFFFF', fontWeight: '700' }]}>
                  {t('itemConversations.orderNow', 'Order now')}
                </Text>
              </Pressable>
              <Text style={[typography.caption, { color: colors.text.secondary, textAlign: 'center', marginTop: 6 }]}>
                {t(
                  'itemConversations.choosePickupOrDelivery',
                  'Choose pickup or delivery at checkout.'
                )}
              </Text>
            </>
          ) : (
            <View style={styles.merchantOrderNote}>
              <MaterialCommunityIcons name="shield-check-outline" size={16} color="#0B7A3B" />
              <Text style={[typography.caption, { color: '#0B7A3B', flex: 1 }]}>
                {t(
                  'itemConversations.merchantClientCanOrder',
                  '{{name}} can now order this item directly on Rendasua.',
                  { name: conversation.clientFirstName }
                )}
              </Text>
            </View>
          )}
        </View>
      ) : null}

      {/* Similar items when unavailable or auto-closed (client view) */}
      {!isMerchant && (isUnavailable || isClosed) && similarItems.length > 0 ? (
        <View style={{ gap: spacing.sm }}>
          <Text style={[typography.subtitle2, { color: colors.text.primary, fontWeight: '700' }]}>
            {t('itemConversations.similarItemsTitle', 'Similar items you may like')}
          </Text>
          {similarItems.map((sim) => (
            <Pressable
              key={sim.businessInventoryId}
              onPress={() =>
                navigation.navigate('InventoryItemDetail', {
                  inventoryItemId: sim.businessInventoryId,
                })
              }
              style={[
                styles.similarRow,
                {
                  backgroundColor: colors.surface,
                  borderColor: colors.divider,
                  borderRadius: borderRadius.md,
                  padding: spacing.sm,
                },
              ]}
            >
              {sim.imageUrl ? (
                <Image source={{ uri: sim.imageUrl }} style={styles.similarThumb} />
              ) : (
                <View style={[styles.similarThumb, { backgroundColor: colors.divider }]} />
              )}
              <View style={{ flex: 1 }}>
                <Text style={[typography.body2, { color: colors.text.primary, fontWeight: '600' }]} numberOfLines={1}>
                  {sim.name}
                </Text>
                <Text style={[typography.subtitle2, { color: colors.primary.main, fontWeight: '700' }]}>
                  {formatPrice(sim.buyerPrice, sim.currency)}
                </Text>
                <Text style={[typography.caption, { color: colors.text.secondary }]} numberOfLines={1}>
                  {[sim.businessName, sim.locationCity].filter(Boolean).join(' · ')}
                </Text>
              </View>
              <MaterialCommunityIcons name="chevron-right" size={18} color={colors.text.disabled} />
            </Pressable>
          ))}
        </View>
      ) : null}
    </View>
  );

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.pageBackground }]} edges={['top', 'bottom']}>
      {/* Header */}
      <View style={[styles.header, { backgroundColor: colors.surface, borderBottomColor: colors.divider }]}>
        <Pressable onPress={() => navigation.goBack()} hitSlop={10} style={{ padding: 4 }}>
          <MaterialCommunityIcons name="arrow-left" size={24} color={colors.text.primary} />
        </Pressable>
        <View style={{ flex: 1 }}>
          <Text style={[typography.subtitle1, { color: colors.text.primary, fontWeight: '700' }]} numberOfLines={1}>
            {headerTitle}
          </Text>
          <Text style={[typography.caption, { color: colors.text.secondary }]} numberOfLines={1}>
            {headerSubtitle}
          </Text>
        </View>
      </View>

      {/* Item strip */}
      <Pressable
        onPress={() =>
          !isMerchant
            ? navigation.navigate('InventoryItemDetail', {
                inventoryItemId: conversation.businessInventoryId,
              })
            : undefined
        }
        style={[styles.itemStrip, { backgroundColor: colors.surface, borderBottomColor: colors.divider }]}
      >
        {conversation.item.imageUrl ? (
          <Image source={{ uri: conversation.item.imageUrl }} style={styles.stripThumb} />
        ) : (
          <View style={[styles.stripThumb, { backgroundColor: colors.divider }]} />
        )}
        <View style={{ flex: 1 }}>
          <Text style={[typography.body2, { color: colors.text.primary, fontWeight: '600' }]} numberOfLines={1}>
            {conversation.item.name}
          </Text>
          <Text style={[typography.caption, { color: colors.text.secondary }]}>
            {displayPrice}
          </Text>
        </View>
        <View
          style={[
            styles.statusPill,
            {
              backgroundColor: isAvailable
                ? '#ECFDF5'
                : isUnavailable
                  ? '#FEF2F2'
                  : isClosed
                    ? '#FEF9E7'
                    : colors.primaryTint,
            },
          ]}
        >
          <Text
            style={[
              typography.caption,
              {
                fontWeight: '700',
                color: isAvailable
                  ? '#0B7A3B'
                  : isUnavailable
                    ? '#DC2626'
                    : isClosed
                      ? '#7A5200'
                      : colors.primary.main,
              },
            ]}
          >
            {isAvailable
              ? t('itemConversations.statusAvailable', 'Available')
              : isUnavailable
                ? t('itemConversations.statusUnavailable', 'Unavailable')
                : isClosed
                  ? t('itemConversations.statusClosed', 'Question closed')
                  : t('itemConversations.statusWaiting', 'Waiting for reply')}
          </Text>
        </View>
      </Pressable>

      {error ? (
        <Text
          accessibilityRole="alert"
          style={[typography.caption, { color: colors.error.main, padding: spacing.sm }]}
        >
          {error}
        </Text>
      ) : null}
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <FlatList
          ref={listRef}
          data={messages}
          keyExtractor={(item) => item.id}
          renderItem={renderMessage}
          contentContainerStyle={{ padding: spacing.md, gap: spacing.sm }}
          ListFooterComponent={footerContent}
        />

        {!isClosed ? (
          <View style={[styles.composerArea, { backgroundColor: colors.surface, borderTopColor: colors.divider }]}>
            {showContactWarning ? (
              <View style={styles.inlineWarn}>
                <MaterialCommunityIcons name="shield-alert-outline" size={14} color="#7A5200" />
                <Text style={[typography.caption, { color: '#7A5200', flex: 1, fontSize: 11 }]}>
                  {t(
                    'itemConversations.contactMaskNotice',
                    'Phone numbers and links will be hidden. Keep your conversation on Rendasua.'
                  )}
                </Text>
              </View>
            ) : null}

            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ gap: 8, paddingBottom: 8 }}
            >
              {!isMerchant &&
              detail.negotiationEligible &&
              !detail.activeOffer &&
              !(detail.activeNegotiatedPrice && isNegotiatedPriceActive(detail.activeNegotiatedPrice)) ? (
                <Pressable
                  onPress={() => {
                    setOfferSheetError(null);
                    setOfferSheetMode('propose');
                  }}
                  style={[styles.quickChip, { backgroundColor: colors.primary.main, borderColor: colors.primary.main }]}
                >
                  <Text style={[typography.caption, { color: '#FFFFFF', fontWeight: '700' }]}>
                    {t('priceNegotiation.itemDetail.makeOffer', 'Make an offer')}
                  </Text>
                </Pressable>
              ) : null}
              {!isMerchant && isAvailable ? (
                <Pressable
                  onPress={openOrderNow}
                  style={[styles.quickChip, { backgroundColor: '#0B7A3B', borderColor: '#0B7A3B' }]}
                >
                  <Text style={[typography.caption, { color: '#FFFFFF', fontWeight: '700' }]}>
                    {t('itemConversations.orderNow', 'Order now')}
                  </Text>
                </Pressable>
              ) : null}
              {quickReplies.map((qr) => (
                <Pressable
                  key={qr}
                  onPress={() =>
                    void (isMerchant &&
                    isOpen &&
                    qr === t('itemConversations.qrMerchantAvailable', 'Available')
                      ? handleMerchantRespond('available')
                      : handleSendText(qr))
                  }
                  style={[styles.quickChip, { borderColor: colors.primary.light, backgroundColor: colors.primaryTint }]}
                >
                  <Text style={[typography.caption, { color: colors.primary.dark, fontWeight: '600' }]}>
                    {qr}
                  </Text>
                </Pressable>
              ))}
            </ScrollView>

            <View style={styles.inputRow}>
              <TextInput
                value={composerText}
                onChangeText={setComposerText}
                placeholder={t('itemConversations.writeMessage', 'Write a message…')}
                placeholderTextColor={colors.text.disabled}
                style={[
                  styles.composerInput,
                  {
                    backgroundColor: colors.pageBackground,
                    borderColor: colors.divider,
                    color: colors.text.primary,
                    borderRadius: borderRadius.full,
                  },
                ]}
                maxLength={1000}
              />
              <Pressable
                onPress={() => void handleSendText()}
                disabled={sending || !composerText.trim()}
                style={[
                  styles.sendCircle,
                  {
                    backgroundColor: colors.primary.main,
                    opacity: sending || !composerText.trim() ? 0.45 : 1,
                  },
                ]}
              >
                <MaterialCommunityIcons name="send" size={18} color="#FFFFFF" />
              </Pressable>
            </View>
          </View>
        ) : null}
      </KeyboardAvoidingView>

      {/* Merchant Unavailable Modal */}
      <Modal
        visible={unavailableSheetOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setUnavailableSheetOpen(false)}
      >
        <View style={styles.modalBackdrop}>
          <Pressable style={{ flex: 1 }} onPress={() => setUnavailableSheetOpen(false)} />
          <View
            style={[
              styles.unavailSheet,
              {
                backgroundColor: colors.surface,
                borderTopLeftRadius: borderRadius.xl,
                borderTopRightRadius: borderRadius.xl,
                padding: spacing.lg,
              },
            ]}
          >
            <Text style={[typography.h6, { color: colors.text.primary, fontWeight: '700' }]}>
              {t('itemConversations.itemUnavailableTitle', 'Item unavailable')}
            </Text>
            <Text style={[typography.caption, { color: colors.text.secondary, marginTop: spacing.sm, fontWeight: '600' }]}>
              {t('itemConversations.messageToClient', 'Message to {{name}}', {
                name: conversation.clientFirstName,
              })}
            </Text>
            <TextInput
              value={unavailableNote}
              onChangeText={setUnavailableNote}
              multiline
              style={[
                styles.unavailInput,
                {
                  color: colors.text.primary,
                  borderColor: colors.divider,
                  backgroundColor: colors.pageBackground,
                  borderRadius: borderRadius.md,
                },
              ]}
            />

            <Pressable
              onPress={() => setMarkOutOfStock((v) => !v)}
              style={[
                styles.stockCheckboxRow,
                {
                  backgroundColor: colors.primaryTint,
                  borderColor: colors.primary.light,
                  borderRadius: borderRadius.md,
                  padding: spacing.sm,
                },
              ]}
            >
              <MaterialCommunityIcons
                name={markOutOfStock ? 'checkbox-marked' : 'checkbox-blank-outline'}
                size={22}
                color={colors.primary.main}
              />
              <View style={{ flex: 1 }}>
                <Text style={[typography.body2, { color: colors.text.primary, fontWeight: '700' }]}>
                  {t('itemConversations.alsoMarkOutOfStock', 'Also mark this item as out of stock')}
                </Text>
                <Text style={[typography.caption, { color: colors.text.secondary }]}>
                  {t(
                    'itemConversations.outOfStockHint',
                    'It will no longer be available to buy. Uncheck to only reply to {{name}}.',
                    { name: conversation.clientFirstName }
                  )}
                </Text>
              </View>
            </Pressable>

            <Pressable
              onPress={() =>
                void handleMerchantRespond('unavailable', {
                  note: unavailableNote,
                  markOutOfStock,
                })
              }
              disabled={responding}
              style={[
                styles.confirmUnavailBtn,
                { backgroundColor: colors.primary.main, borderRadius: borderRadius.md },
              ]}
            >
              <Text style={[typography.button, { color: '#FFFFFF', fontWeight: '700' }]}>
                {markOutOfStock
                  ? t('itemConversations.sendAndMarkOutOfStock', 'Send and mark out of stock')
                  : t('itemConversations.sendReply', 'Send reply')}
              </Text>
            </Pressable>

            <Pressable
              onPress={() => setUnavailableSheetOpen(false)}
              style={{ alignItems: 'center', paddingVertical: spacing.sm }}
            >
              <Text style={[typography.button, { color: colors.text.secondary }]}>
                {t('common.cancel', 'Cancel')}
              </Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    
      <PriceOfferSheet
        visible={offerSheetMode !== null}
        mode={offerSheetMode ?? 'propose'}
        viewerRole={isMerchant ? 'merchant' : 'client'}
        itemName={conversation.item.name}
        itemImageUrl={conversation.item.imageUrl}
        listedPrice={
          isMerchant
            ? Number(
                detail.activeOffer?.merchantListedUnitPrice ??
                  conversation.item.sellingPrice ??
                  0
              )
            : Number(
                detail.activeOffer?.listedUnitPrice ??
                  conversation.item.buyerPrice ??
                  conversation.item.sellingPrice ??
                  0
              )
        }
        incomingOfferAmount={
          offerSheetMode === 'counter' && detail.activeOffer
            ? isMerchant
              ? (detail.activeOffer.merchantAmount ?? detail.activeOffer.currentAmount)
              : detail.activeOffer.currentAmount
            : null
        }
        incomingActorLabel={
          isMerchant ? conversation.clientFirstName : conversation.item.businessName
        }
        currency={conversation.item.currency}
        counterCount={detail.activeOffer?.counterCount ?? 0}
        submitting={offerBusy}
        errorMessage={offerSheetError}
        onClose={() => setOfferSheetMode(null)}
        onSubmit={handleOfferSheetSubmit}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderBottomWidth: 1,
  },
  itemStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderBottomWidth: 1,
  },
  stripThumb: { width: 36, height: 36, borderRadius: 6 },
  statusPill: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 },
  bubbleWrap: { flexDirection: 'row' },
  bubbleWrapOwn: { justifyContent: 'flex-end' },
  bubbleWrapOther: { justifyContent: 'flex-start' },
  bubble: { maxWidth: '82%', paddingHorizontal: 12, paddingVertical: 9, borderWidth: 1 },
  systemBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#FEF9E7',
    borderColor: '#F5B91E',
    borderWidth: 1,
    borderRadius: 10,
    padding: 10,
  },
  justSentCard: {
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
  },
  justSentIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#ECFDF5',
    alignItems: 'center',
    justifyContent: 'center',
  },
  merchantActionCard: { borderWidth: 1 },
  merchantActionRow: { flexDirection: 'row', gap: 10 },
  availBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 12,
  },
  unavailBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 12,
    borderWidth: 1.5,
    backgroundColor: '#FFFFFF',
  },
  readyCard: { borderWidth: 1.5, gap: 10 },
  readyItemRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  readyThumb: { width: 52, height: 52, borderRadius: 8 },
  orderNowBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 13,
  },
  merchantOrderNote: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#ECFDF5',
    padding: 10,
    borderRadius: 8,
  },
  similarRow: { flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1 },
  similarThumb: { width: 48, height: 48, borderRadius: 8 },
  composerArea: { borderTopWidth: 1, paddingHorizontal: 12, paddingTop: 8, paddingBottom: 10 },
  inlineWarn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#FEF9E7',
    borderRadius: 6,
    padding: 6,
    marginBottom: 6,
  },
  quickChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
  },
  inputRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  composerInput: { flex: 1, borderWidth: 1, paddingHorizontal: 14, paddingVertical: 9, fontSize: 15 },
  sendCircle: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  modalBackdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(15,23,42,0.45)' },
  unavailSheet: { gap: 12 },
  unavailInput: { borderWidth: 1, padding: 10, minHeight: 70, textAlignVertical: 'top' },
  stockCheckboxRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, borderWidth: 1 },
  confirmUnavailBtn: { alignItems: 'center', paddingVertical: 13 },
});
