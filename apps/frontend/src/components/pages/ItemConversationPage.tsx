import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import CheckIcon from '@mui/icons-material/Check';
import CloseIcon from '@mui/icons-material/Close';
import SendIcon from '@mui/icons-material/Send';
import ShieldOutlinedIcon from '@mui/icons-material/ShieldOutlined';
import ShoppingBagOutlinedIcon from '@mui/icons-material/ShoppingBagOutlined';
import {
  Alert,
  Box,
  Button,
  Checkbox,
  Chip,
  CircularProgress,
  Container,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  IconButton,
  Paper,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import React, { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useApiClient } from '../../hooks/useApiClient';
import { formatMoney as formatCurrencyMoney } from '../../utils/money';
import {
  containsContactInfoHint,
  formatShopResponseTime,
  isAvailabilityConfirmedToday,
  type ItemConversationDetail,
} from '../../utils/itemAvailability';
import {
  AcceptedOfferOrderCard,
  ActiveOfferActionCard,
  AutoDeclinedOfferCard,
} from '../item-conversations/OfferThreadCards';
import { PriceOfferDialog } from '../item-conversations/PriceOfferDialog';
import {
  formatNegotiationPrice,
  isNegotiatedPriceActive,
} from '../../utils/priceNegotiation';

function formatMoney(amount: number | null, currency: string): string {
  if (amount == null) return '';
  return formatCurrencyMoney(amount, currency);
}

export const ItemConversationPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const [searchParams] = useSearchParams();
  const justSent = searchParams.get('justSent') === '1';
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const apiClient = useApiClient();

  const [detail, setDetail] = useState<ItemConversationDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [composerText, setComposerText] = useState('');
  const [sending, setSending] = useState(false);
  const [responding, setResponding] = useState(false);
  const [unavailOpen, setUnavailOpen] = useState(false);
  const [unavailNote, setUnavailNote] = useState(
    t('itemConversations.defaultUnavailableNote', 'Sorry, this item is currently unavailable.')
  );
  const [markOutOfStock, setMarkOutOfStock] = useState(true);
  const [offerBusy, setOfferBusy] = useState(false);
  const [offerDialogMode, setOfferDialogMode] = useState<'propose' | 'counter' | null>(null);
  const [offerDialogError, setOfferDialogError] = useState<string | null>(null);

  const load = useCallback(
    async (silent = false) => {
      if (!id) return;
      if (!silent) setLoading(true);
      setError(null);
      try {
        const res = await apiClient.get<ItemConversationDetail>(`/item-conversations/${id}`);
        setDetail(res.data);
        if (res.data.conversation.unreadCount > 0) {
          void apiClient.post(`/item-conversations/${id}/read`).catch(() => undefined);
        }
      } catch (e: unknown) {
        setError((e as { response?: { data?: { message?: string } } })?.response?.data?.message || t('common.error', 'Something went wrong'));
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [apiClient, id, t]
  );

  useEffect(() => {
    void load(false);
    const timer = setInterval(() => {
      if (document.visibilityState !== 'hidden') void load(true);
    }, 15000);
    return () => clearInterval(timer);
  }, [load]);

  const handleSend = useCallback(
    async (override?: string) => {
      const text = (override ?? composerText).trim();
      if (!id || !text || sending) return;
      setSending(true);
      try {
        const res = await apiClient.post(`/item-conversations/${id}/messages`, { body: text });
        setComposerText('');
        setDetail((prev) =>
          prev
            ? {
                ...prev,
                conversation: res.data.conversation,
                messages: [...prev.messages, res.data.message],
              }
            : prev
        );
      } catch (e: unknown) {
        setError((e as { response?: { data?: { message?: string } } })?.response?.data?.message || t('common.error'));
      } finally {
        setSending(false);
      }
    },
    [apiClient, composerText, id, sending, t]
  );

  const handleRespond = useCallback(
    async (action: 'available' | 'unavailable', opts?: { note?: string; markOutOfStock?: boolean }) => {
      if (!id || responding) return;
      setResponding(true);
      try {
        const res = await apiClient.post(`/item-conversations/${id}/respond`, {
          action,
          note: opts?.note,
          markOutOfStock: opts?.markOutOfStock,
        });
        setUnavailOpen(false);
        setDetail((prev) =>
          prev
            ? {
                ...prev,
                conversation: res.data.conversation,
                messages: [...prev.messages, res.data.message],
              }
            : prev
        );
      } catch (e: unknown) {
        setError((e as { response?: { data?: { message?: string } } })?.response?.data?.message || t('common.error'));
      } finally {
        setResponding(false);
      }
    },
    [apiClient, id, responding, t]
  );

const handleAcceptOffer = useCallback(
    async (note: string) => {
      const offerId = detail?.activeOffer?.id;
      if (!offerId || offerBusy) return;
      setOfferBusy(true);
      setError(null);
      try {
        await apiClient.post(`/item-conversations/offers/${offerId}/accept`, note ? { note } : {});
        await load(true);
      } catch (e: unknown) {
        setError((e as { response?: { data?: { message?: string } } })?.response?.data?.message || t('common.error', 'Something went wrong'));
      } finally {
        setOfferBusy(false);
      }
    },
    [apiClient, detail?.activeOffer?.id, load, offerBusy, t]
  );

  const handleDeclineOffer = useCallback(
    async (note: string) => {
      const offerId = detail?.activeOffer?.id;
      if (!offerId || offerBusy) return;
      setOfferBusy(true);
      setError(null);
      try {
        await apiClient.post(`/item-conversations/offers/${offerId}/decline`, note ? { note } : {});
        await load(true);
      } catch (e: unknown) {
        setError((e as { response?: { data?: { message?: string } } })?.response?.data?.message || t('common.error', 'Something went wrong'));
      } finally {
        setOfferBusy(false);
      }
    },
    [apiClient, detail?.activeOffer?.id, load, offerBusy, t]
  );

  const handleOfferDialogSubmit = useCallback(
    async (amount: number, note: string) => {
      if (!detail || offerBusy) return;
      setOfferBusy(true);
      setOfferDialogError(null);
      try {
        if (offerDialogMode === 'counter' && detail.activeOffer) {
          await apiClient.post(`/item-conversations/offers/${detail.activeOffer.id}/counter`, {
            amount,
            note: note || undefined,
          });
        } else {
          await apiClient.post('/item-conversations/offers', {
            businessInventoryId: detail.conversation.businessInventoryId,
            amount,
            note: note || undefined,
          });
        }
        setOfferDialogMode(null);
        await load(true);
      } catch (e: unknown) {
        setOfferDialogError(
          (e as { response?: { data?: { message?: string } } })?.response?.data?.message ||
            t('priceNegotiation.errors.submitFailed', 'Could not send your offer.')
        );
      } finally {
        setOfferBusy(false);
      }
    },
    [apiClient, detail, load, offerBusy, offerDialogMode, t]
  );


  if (loading && !detail) {
    return (
      <Container maxWidth="sm" sx={{ py: 6, textAlign: 'center' }}>
        <CircularProgress />
      </Container>
    );
  }

  if (error && !detail) {
    return (
      <Container maxWidth="sm" sx={{ py: 4 }}>
        <Alert severity="error">{error}</Alert>
      </Container>
    );
  }

  if (!detail) return null;

  const { conversation, messages, shopAverageResponseMinutes, similarItems } = detail;
  const isMerchant = conversation.viewerRole === 'merchant';
  const isOpen = conversation.status === 'open';
  const isAvailable = conversation.status === 'available';
  const isUnavailable = conversation.status === 'unavailable';
  const isClosed = conversation.status === 'closed';
  const confirmedToday = isAvailabilityConfirmedToday(conversation.item.availabilityConfirmedAt);
  const responseTimeText = formatShopResponseTime(shopAverageResponseMinutes, i18n.language);
  const displayPrice = isMerchant
    ? formatMoney(conversation.item.sellingPrice, conversation.item.currency)
    : formatMoney(conversation.item.buyerPrice, conversation.item.currency);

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

  return (
    <Container maxWidth="sm" sx={{ py: 2.5 }}>
      <Paper variant="outlined" sx={{ borderRadius: 3, overflow: 'hidden' }}>
        {/* Header */}
        <Box sx={{ p: 2, borderBottom: '1px solid', borderColor: 'divider', display: 'flex', alignItems: 'center', gap: 1.5 }}>
          <IconButton onClick={() => navigate('/messages')} size="small">
            <ArrowBackIcon />
          </IconButton>
          <Box sx={{ flex: 1, minWidth: 0 }}>
            <Typography variant="subtitle1" fontWeight={700} noWrap>
              {isMerchant ? conversation.clientFirstName : conversation.item.businessName}
            </Typography>
            <Typography variant="caption" color="text.secondary">
              {isMerchant
                ? t('itemConversations.clientLabel', 'Client')
                : [t('itemConversations.shopLabel', 'Shop'), conversation.item.locationCity]
                    .filter(Boolean)
                    .join(' · ')}
            </Typography>
          </Box>
          <Chip
            size="small"
            label={
              isAvailable
                ? t('itemConversations.statusAvailable', 'Available')
                : isUnavailable
                  ? t('itemConversations.statusUnavailable', 'Unavailable')
                  : isClosed
                    ? t('itemConversations.statusClosed', 'Question closed')
                    : t('itemConversations.statusWaiting', 'Waiting for reply')
            }
            sx={{
              fontWeight: 700,
              bgcolor: isAvailable ? '#ECFDF5' : isUnavailable ? '#FEF2F2' : isClosed ? '#FEF9E7' : 'rgba(10,79,181,0.08)',
              color: isAvailable ? '#0B7A3B' : isUnavailable ? '#DC2626' : isClosed ? '#7A5200' : 'primary.main',
            }}
          />
        </Box>

        {/* Item strip */}
        <Box
          onClick={() => !isMerchant && navigate(`/items/${conversation.businessInventoryId}`)}
          sx={{
            px: 2,
            py: 1.25,
            borderBottom: '1px solid',
            borderColor: 'divider',
            display: 'flex',
            alignItems: 'center',
            gap: 1.5,
            cursor: isMerchant ? 'default' : 'pointer',
            bgcolor: 'background.default',
          }}
        >
          {conversation.item.imageUrl ? (
            <Box
              component="img"
              src={conversation.item.imageUrl}
              alt={conversation.item.name}
              sx={{ width: 42, height: 42, borderRadius: 1.5, objectFit: 'cover' }}
            />
          ) : null}
          <Box sx={{ flex: 1, minWidth: 0 }}>
            <Typography variant="body2" fontWeight={600} noWrap>
              {conversation.item.name}
            </Typography>
            <Typography variant="caption" color="text.secondary" fontWeight={700}>
              {displayPrice}
            </Typography>
          </Box>
        </Box>

        {/* Messages */}
        <Stack spacing={1.5} sx={{ p: 2, bgcolor: '#FAF9F7', minHeight: 280 }}>
          {messages.map((msg) => {
            if (msg.senderRole === 'system') {
              return (
                <Alert key={msg.id} severity="warning" sx={{ borderRadius: 2 }}>
                  {msg.body}
                </Alert>
              );
            }
            const isOwn =
              (isMerchant && msg.senderRole === 'merchant') ||
              (!isMerchant && msg.senderRole === 'client');
            return (
              <Box
                key={msg.id}
                sx={{ display: 'flex', justifyContent: isOwn ? 'flex-end' : 'flex-start' }}
              >
                <Paper
                  elevation={0}
                  sx={{
                    maxWidth: '82%',
                    px: 1.75,
                    py: 1.1,
                    borderRadius: 2.5,
                    bgcolor: isOwn ? 'primary.main' : '#fff',
                    color: isOwn ? '#fff' : 'text.primary',
                    border: '1px solid',
                    borderColor: isOwn ? 'primary.main' : 'divider',
                  }}
                >
                  <Typography variant="body2" sx={{ whiteSpace: 'pre-wrap', color: isOwn ? '#fff' : '#0F172A' }}>
                    {(() => {
                      const meta = (msg.metadata ?? {}) as Record<string, unknown>;
                      const cur = String(meta.currency ?? conversation.item.currency ?? 'XAF');
                      if (
                        msg.messageType === 'price_offer' ||
                        msg.messageType === 'price_counter' ||
                        msg.messageType === 'price_accepted' ||
                        msg.messageType === 'price_rejected'
                      ) {
                        const rawAmt = isMerchant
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
                  </Typography>
                  {msg.wasMasked ? (
                    <Typography
                      variant="caption"
                      display="block"
                      sx={{ mt: 0.5, opacity: 0.85, color: isOwn ? '#fff' : '#7A5200' }}
                    >
                      {t(
                        'itemConversations.maskedInlineNote',
                        'Contact details or links were hidden to keep this conversation on Rendasua.'
                      )}
                    </Typography>
                  ) : null}
                </Paper>
              </Box>
            );
          })}


          {detail.activeOffer ? (
            <ActiveOfferActionCard
              offer={detail.activeOffer}
              viewerRole={isMerchant ? 'merchant' : 'client'}
              counterpartName={isMerchant ? conversation.clientFirstName : conversation.item.businessName}
              busy={offerBusy}
              onAccept={(note) => void handleAcceptOffer(note)}
              onCounter={() => {
                setOfferDialogError(null);
                setOfferDialogMode('counter');
              }}
              onDecline={(note) => void handleDeclineOffer(note)}
            />
          ) : null}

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
              onOrderNow={
                !isMerchant
                  ? () => navigate(`/items/${conversation.businessInventoryId}?order=1`)
                  : undefined
              }
            />
          ) : null}

          {!isMerchant &&
          !detail.activeOffer &&
          !(detail.activeNegotiatedPrice && isNegotiatedPriceActive(detail.activeNegotiatedPrice)) &&
          detail.offerHistory?.[0]?.status === 'auto_declined' ? (
            <AutoDeclinedOfferCard
              listedPriceFormatted={displayPrice}
              canMakeNewOffer={Boolean(detail.negotiationEligible)}
              onMakeNewOffer={() => {
                setOfferDialogError(null);
                setOfferDialogMode('propose');
              }}
              onOrderAtListed={() => navigate(`/items/${conversation.businessInventoryId}?order=1`)}
            />
          ) : null}

          {justSent && isOpen && !isMerchant ? (
            <Alert severity="success" sx={{ borderRadius: 2 }}>
              <Typography variant="subtitle2" fontWeight={700}>
                {t('itemConversations.questionSentTitle', 'Question sent')}
              </Typography>
              <Typography variant="caption" display="block">
                {t(
                  'itemConversations.questionSentBody',
                  'We’ll notify you as soon as the shop replies. If there’s no reply after 4 hours, we’ll remind the shop, and after 24 hours we’ll show you similar items.'
                )}
              </Typography>
              {responseTimeText ? (
                <Typography variant="caption" fontWeight={700} display="block" sx={{ mt: 0.5 }}>
                  {responseTimeText}
                </Typography>
              ) : null}
            </Alert>
          ) : null}

          {error ? <Alert severity="error">{error}</Alert> : null}

          {isMerchant && isOpen ? (
            <Paper variant="outlined" sx={{ p: 2, borderRadius: 2.5, bgcolor: '#fff' }}>
              <Typography variant="caption" sx={{ color: '#0B7A3B', display: 'block', mb: 1.5 }}>
                {t(
                  'itemConversations.merchantAvailableHint',
                  'Tap “Available” to reply and show other shoppers that stock was confirmed today.'
                )}
              </Typography>
              <Stack direction="row" spacing={1.5}>
                <Button
                  fullWidth
                  variant="contained"
                  startIcon={<CheckIcon />}
                  disabled={responding}
                  onClick={() => void handleRespond('available')}
                  sx={{ bgcolor: '#0B7A3B', '&:hover': { bgcolor: '#096330' }, fontWeight: 700 }}
                >
                  {t('itemConversations.availableBtn', 'Available')}
                </Button>
                <Button
                  fullWidth
                  variant="outlined"
                  color="error"
                  startIcon={<CloseIcon />}
                  disabled={responding}
                  onClick={() => setUnavailOpen(true)}
                  sx={{ fontWeight: 700 }}
                >
                  {t('itemConversations.unavailableBtn', 'Unavailable')}
                </Button>
              </Stack>
            </Paper>
          ) : null}

          {isAvailable && !(detail.activeNegotiatedPrice && isNegotiatedPriceActive(detail.activeNegotiatedPrice)) ? (
            <Paper
              variant="outlined"
              sx={{ p: 2, borderRadius: 2.5, borderColor: '#0B7A3B', borderWidth: 1.5, bgcolor: '#fff' }}
            >
              <Typography variant="caption" fontWeight={800} sx={{ color: '#0B7A3B', letterSpacing: 0.6 }}>
                {t('itemConversations.readyToOrder', 'READY TO ORDER')}
              </Typography>
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, my: 1.25 }}>
                {conversation.item.imageUrl ? (
                  <Box
                    component="img"
                    src={conversation.item.imageUrl}
                    alt={conversation.item.name}
                    sx={{ width: 54, height: 54, borderRadius: 2, objectFit: 'cover' }}
                  />
                ) : null}
                <Box>
                  <Typography variant="body2" fontWeight={600}>
                    {conversation.item.name}
                  </Typography>
                  <Typography variant="subtitle1" fontWeight={800}>
                    {displayPrice}
                  </Typography>
                  {confirmedToday ? (
                    <Typography variant="caption" fontWeight={700} sx={{ color: '#0B7A3B' }}>
                      ✓ {t('itemConversations.confirmedToday', 'In stock, confirmed today')}
                    </Typography>
                  ) : null}
                </Box>
              </Box>
              {!isMerchant ? (
                <>
                  <Button
                    fullWidth
                    variant="contained"
                    startIcon={<ShoppingBagOutlinedIcon />}
                    onClick={() => navigate(`/items/${conversation.businessInventoryId}?order=1`)}
                    sx={{ bgcolor: '#0B7A3B', '&:hover': { bgcolor: '#096330' }, py: 1.2, fontWeight: 700 }}
                  >
                    {t('itemConversations.orderNow', 'Order now')}
                  </Button>
                  <Typography variant="caption" color="text.secondary" display="block" textAlign="center" sx={{ mt: 0.75 }}>
                    {t('itemConversations.choosePickupOrDelivery', 'Choose pickup or delivery at checkout.')}
                  </Typography>
                </>
              ) : (
                <Alert severity="success" sx={{ py: 0.5 }}>
                  {t(
                    'itemConversations.merchantClientCanOrder',
                    '{{name}} can now order this item directly on Rendasua.',
                    { name: conversation.clientFirstName }
                  )}
                </Alert>
              )}
            </Paper>
          ) : null}

          {!isMerchant && (isUnavailable || isClosed) && similarItems.length > 0 ? (
            <Stack spacing={1}>
              <Typography variant="subtitle2" fontWeight={700}>
                {t('itemConversations.similarItemsTitle', 'Similar items you may like')}
              </Typography>
              {similarItems.map((sim) => (
                <Paper
                  key={sim.businessInventoryId}
                  variant="outlined"
                  onClick={() => navigate(`/items/${sim.businessInventoryId}`)}
                  sx={{
                    p: 1.25,
                    display: 'flex',
                    alignItems: 'center',
                    gap: 1.5,
                    cursor: 'pointer',
                    borderRadius: 2,
                    bgcolor: '#fff',
                  }}
                >
                  {sim.imageUrl ? (
                    <Box
                      component="img"
                      src={sim.imageUrl}
                      alt={sim.name}
                      sx={{ width: 48, height: 48, borderRadius: 1.5, objectFit: 'cover' }}
                    />
                  ) : null}
                  <Box sx={{ flex: 1, minWidth: 0 }}>
                    <Typography variant="body2" fontWeight={600} noWrap>
                      {sim.name}
                    </Typography>
                    <Typography variant="subtitle2" fontWeight={700} color="primary.main">
                      {formatMoney(sim.buyerPrice, sim.currency)}
                    </Typography>
                    <Typography variant="caption" color="text.secondary">
                      {[sim.businessName, sim.locationCity].filter(Boolean).join(' · ')}
                    </Typography>
                  </Box>
                </Paper>
              ))}
            </Stack>
          ) : null}
        </Stack>

        {/* Composer */}
        {!isClosed ? (
          <Box sx={{ p: 1.5, borderTop: '1px solid', borderColor: 'divider', bgcolor: '#fff' }}>
            {showContactWarning ? (
              <Alert severity="warning" icon={<ShieldOutlinedIcon fontSize="small" />} sx={{ mb: 1, py: 0 }}>
                {t(
                  'itemConversations.contactMaskNotice',
                  'Phone numbers and links will be hidden. Keep your conversation on Rendasua.'
                )}
              </Alert>
            ) : null}
            <Stack direction="row" spacing={1} sx={{ mb: 1, flexWrap: 'wrap', gap: 0.75 }}>
              {!isMerchant && isAvailable ? (
                <Chip
                  label={t('itemConversations.orderNow', 'Order now')}
                  size="small"
                  onClick={() => navigate(`/items/${conversation.businessInventoryId}?order=1`)}
                  sx={{ bgcolor: '#0B7A3B', color: '#fff', fontWeight: 700 }}
                />
              ) : null}
              {quickReplies.map((qr) => (
                <Chip
                  key={qr}
                  label={qr}
                  size="small"
                  variant="outlined"
                  color="primary"
                  onClick={() => void (isMerchant && isOpen && qr === t('itemConversations.qrMerchantAvailable', 'Available')
                          ? handleRespond('available')
                          : handleSend(qr))}
                />
              ))}
            </Stack>
            <Stack direction="row" spacing={1}>
              <TextField
                fullWidth
                size="small"
                placeholder={t('itemConversations.writeMessage', 'Write a message…')}
                value={composerText}
                onChange={(e) => setComposerText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    void handleSend();
                  }
                }}
              />
              <IconButton
                color="primary"
                disabled={sending || !composerText.trim()}
                onClick={() => void handleSend()}
              >
                <SendIcon />
              </IconButton>
            </Stack>
          </Box>
        ) : null}
      </Paper>

      <Dialog open={unavailOpen} onClose={() => setUnavailOpen(false)} fullWidth maxWidth="xs">
        <DialogTitle>{t('itemConversations.itemUnavailableTitle', 'Item unavailable')}</DialogTitle>
        <DialogContent>
          <TextField
            fullWidth
            multiline
            minRows={2}
            label={t('itemConversations.messageToClient', 'Message to {{name}}', {
              name: conversation.clientFirstName,
            })}
            value={unavailNote}
            onChange={(e) => setUnavailNote(e.target.value)}
            sx={{ mt: 1, mb: 1.5 }}
          />
          <FormControlLabel
            control={
              <Checkbox
                checked={markOutOfStock}
                onChange={(e) => setMarkOutOfStock(e.target.checked)}
              />
            }
            label={t('itemConversations.alsoMarkOutOfStock', 'Also mark this item as out of stock')}
          />
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setUnavailOpen(false)}>{t('common.cancel', 'Cancel')}</Button>
          <Button
            variant="contained"
            disabled={responding}
            onClick={() =>
              void handleRespond('unavailable', { note: unavailNote, markOutOfStock })
            }
          >
            {markOutOfStock
              ? t('itemConversations.sendAndMarkOutOfStock', 'Send and mark out of stock')
              : t('itemConversations.sendReply', 'Send reply')}
          </Button>
        </DialogActions>
      </Dialog>
    
      <PriceOfferDialog
        open={offerDialogMode !== null}
        mode={offerDialogMode ?? 'propose'}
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
          offerDialogMode === 'counter' && detail.activeOffer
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
        errorMessage={offerDialogError}
        onClose={() => setOfferDialogMode(null)}
        onSubmit={handleOfferDialogSubmit}
      />
    </Container>
  );
};

export default ItemConversationPage;
