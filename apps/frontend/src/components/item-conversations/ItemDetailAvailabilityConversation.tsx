import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import ChevronRightIcon from '@mui/icons-material/ChevronRight';
import LocalOfferOutlinedIcon from '@mui/icons-material/LocalOfferOutlined';
import QuestionAnswerOutlinedIcon from '@mui/icons-material/QuestionAnswerOutlined';
import SendIcon from '@mui/icons-material/Send';
import ShieldOutlinedIcon from '@mui/icons-material/ShieldOutlined';
import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Paper,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { useAuthGate } from '../../contexts/AuthGateContext';
import { useSessionAuth } from '../../contexts/SessionAuthContext';
import { useApiClient } from '../../hooks/useApiClient';
import { useAuthFunnelTracking } from '../../hooks/useAuthFunnelTracking';
import {
  clearPendingWebInquiry,
  containsContactInfoHint,
  formatShopResponseTime,
  isAvailabilityConfirmedToday,
  loadPendingWebInquiry,
  savePendingWebInquiry,
  type ItemAvailabilityMeta,
} from '../../utils/itemAvailability';
import {
  clearPendingItemOffer,
  loadPendingItemOffer,
  savePendingItemOffer,
} from '../../utils/pendingItemOffer';
import {
  formatNegotiationPrice,
  isNegotiatedPriceActive,
} from '../../utils/priceNegotiation';
import { PriceOfferDialog } from './PriceOfferDialog';

interface Props {
  businessInventoryId: string;
  itemName: string;
  itemImageUrl: string | null;
  priceFormatted: string;
  listedBuyerPrice?: number;
  currency?: string;
  businessName: string;
  initialConfirmedAt?: string | null;
  onOrderNow?: () => void;
  autoOrder?: boolean;
  onAutoOrder?: () => void;
}

export const ItemDetailAvailabilityConversation: React.FC<Props> = ({
  businessInventoryId,
  itemName,
  itemImageUrl,
  priceFormatted,
  listedBuyerPrice,
  currency = 'XAF',
  businessName,
  initialConfirmedAt,
  onOrderNow,
  autoOrder,
  onAutoOrder,
}) => {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const apiClient = useApiClient();
  const { isAuthenticated } = useSessionAuth();
  const { flagOn, requireAuth } = useAuthGate();
  const { loginWithRedirectTracked } = useAuthFunnelTracking('item_detail');

  const [meta, setMeta] = useState<ItemAvailabilityMeta | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [offerDialogOpen, setOfferDialogOpen] = useState(false);
  const [offerSending, setOfferSending] = useState(false);
  const [offerError, setOfferError] = useState<string | null>(null);
  const [question, setQuestion] = useState(
    t('itemConversations.defaultQuestion', 'Is this still available?')
  );
  const [note, setNote] = useState('');
  const [sending, setSending] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const autoOrderCallback = useRef(onAutoOrder);
  autoOrderCallback.current = onAutoOrder;
  const autoOrderDone = useRef(false);

  useEffect(() => {
    if (!autoOrder) {
      autoOrderDone.current = false;
      return;
    }
    if (autoOrderDone.current) return;
    autoOrderDone.current = true;
    autoOrderCallback.current?.();
  }, [autoOrder]);

  useEffect(() => {
    if (!businessInventoryId) return;
    let active = true;
    void apiClient
      .get<ItemAvailabilityMeta>(`/item-conversations/item-meta/${businessInventoryId}`)
      .then((res) => {
        if (active) setMeta(res.data);
      })
      .catch(() => {
        // Non-blocking
      });
    return () => {
      active = false;
    };
  }, [apiClient, businessInventoryId, isAuthenticated]);

  const submitInquiry = useCallback(
    async (q: string, n: string) => {
      setSending(true);
      setErrorMsg(null);
      try {
        const res = await apiClient.post<{
          conversation: { id: string; status: string };
        }>('/item-conversations', {
          businessInventoryId,
          question: q,
          note: n || undefined,
        });
        setDialogOpen(false);
        setNote('');
        navigate(`/item-conversations/${res.data.conversation.id}?justSent=1`);
      } catch (err: unknown) {
        const resp = (err as { response?: { data?: { conversationId?: string; message?: string } } })?.response?.data;
        const existingId = resp?.conversationId;
        if (existingId) {
          setDialogOpen(false);
          navigate(`/item-conversations/${existingId}`);
          return;
        }
        setQuestion(q);
        setNote(n);
        setDialogOpen(true);
        setErrorMsg(
          resp?.message ||
            t('itemConversations.sendFailed', 'Could not send your question. Please try again.')
        );
      } finally {
        setSending(false);
      }
    },
    [apiClient, businessInventoryId, navigate, t]
  );

  // Auto-send guest inquiry after returning authenticated
  useEffect(() => {
    if (!isAuthenticated || !businessInventoryId) return;
    const pending = loadPendingWebInquiry();
    if (!pending || pending.businessInventoryId !== businessInventoryId) return;
    clearPendingWebInquiry();
    void submitInquiry(pending.question, pending.note);
  }, [isAuthenticated, businessInventoryId, submitInquiry]);

  const handleSendClick = useCallback(() => {
    const q = question.trim() || t('itemConversations.defaultQuestion', 'Is this still available?');
    const n = note.trim();
    if (!isAuthenticated) {
      savePendingWebInquiry({ businessInventoryId, question: q, note: n });
      setDialogOpen(false);
      if (flagOn) {
        void requireAuth({
          context: 'generic',
          entry: 'item_availability_check',
          run: () => {
            // Auto-sent by useEffect once authenticated
          },
        });
      } else {
        void loginWithRedirectTracked(
          window.location.pathname + window.location.search
        );
      }
      return;
    }
    void submitInquiry(q, n);
  }, [
    businessInventoryId,
    flagOn,
    isAuthenticated,
    loginWithRedirectTracked,
    note,
    question,
    requireAuth,
    submitInquiry,
    t,
  ]);


  const submitOffer = useCallback(
    async (amount: number, offerNote: string) => {
      setOfferSending(true);
      setOfferError(null);
      try {
        const res = await apiClient.post<{
          conversationId: string;
          autoDeclined: boolean;
        }>('/item-conversations/offers', {
          businessInventoryId,
          amount,
          note: offerNote || undefined,
        });
        setOfferDialogOpen(false);
        navigate(`/item-conversations/${res.data.conversationId}`);
      } catch (e: unknown) {
        setOfferError(
          (e as { response?: { data?: { message?: string } } })?.response?.data?.message ||
            t('priceNegotiation.errors.submitFailed', 'Could not send your offer. Please try again.')
        );
      } finally {
        setOfferSending(false);
      }
    },
    [apiClient, businessInventoryId, navigate, t]
  );

  useEffect(() => {
    if (!isAuthenticated || !businessInventoryId) return;
    const pending = loadPendingItemOffer();
    if (!pending || pending.businessInventoryId !== businessInventoryId) return;
    clearPendingItemOffer();
    void submitOffer(pending.amount, pending.note);
  }, [businessInventoryId, isAuthenticated, submitOffer]);

  const handleOfferSubmit = useCallback(
    (amount: number, offerNote: string) => {
      if (!isAuthenticated) {
        savePendingItemOffer({ businessInventoryId, amount, note: offerNote });
        setOfferDialogOpen(false);
        if (flagOn) {
          void requireAuth({
            context: 'generic',
            entry: 'item_price_offer',
            run: () => {
              // Auto-sent by useEffect once authenticated
            },
          });
        } else {
          void loginWithRedirectTracked(window.location.pathname + window.location.search);
        }
        return;
      }
      void submitOffer(amount, offerNote);
    },
    [businessInventoryId, flagOn, isAuthenticated, loginWithRedirectTracked, requireAuth, submitOffer]
  );

  if (meta?.isRestaurant) return null;

  const confirmedAt = meta?.availabilityConfirmedAt ?? initialConfirmedAt ?? null;
  const confirmedToday = isAvailabilityConfirmedToday(confirmedAt);
  const responseTimeText = formatShopResponseTime(
    meta?.shopAverageResponseMinutes,
    i18n.language
  );
  const hasExisting = Boolean(meta?.existingConversationId);
  const showContactWarning = containsContactInfoHint(`${question} ${note}`);

  return (
    <Stack spacing={1.25} sx={{ my: 1.5 }}>
      {confirmedToday ? (
        <Box>
          <Chip
            icon={<CheckCircleIcon sx={{ color: '#0B7A3B !important' }} />}
            label={t('itemConversations.confirmedToday', 'In stock, confirmed today')}
            onClick={onOrderNow}
            sx={{
              bgcolor: '#ECFDF5',
              color: '#0B7A3B',
              border: '1px solid #A7F3D0',
              fontWeight: 700,
            }}
          />
        </Box>
      ) : null}


      {meta?.activeNegotiatedPrice && isNegotiatedPriceActive(meta.activeNegotiatedPrice) ? (
        <Paper
          variant="outlined"
          onClick={onOrderNow}
          role="button"
          tabIndex={0}
          data-testid="web-accepted-offer-banner"
          sx={{
            p: 1.5,
            display: 'flex',
            alignItems: 'center',
            gap: 1.5,
            cursor: 'pointer',
            borderRadius: 2.5,
            borderColor: '#86EFAC',
            bgcolor: '#ECFDF5',
          }}
        >
          <CheckCircleIcon sx={{ color: '#0B7A3B' }} />
          <Box sx={{ flex: 1 }}>
            <Typography variant="subtitle2" fontWeight={700} sx={{ color: '#0B7A3B' }}>
              {t('priceNegotiation.itemDetail.acceptedBannerTitle', 'Your price: {{price}}', {
                price: formatNegotiationPrice(
                  meta.activeNegotiatedPrice.agreedUnitPrice,
                  meta.activeNegotiatedPrice.currency,
                  i18n.language
                ),
              })}
            </Typography>
            <Typography variant="caption" sx={{ color: '#065F46' }}>
              {t(
                'priceNegotiation.itemDetail.acceptedBannerSub',
                'Reserved for you for 24 h · Tap to order now'
              )}
            </Typography>
          </Box>
          <ChevronRightIcon sx={{ color: '#0B7A3B' }} />
        </Paper>
      ) : null}

      {meta?.negotiationEligible && (listedBuyerPrice ?? 0) > 0 && !meta?.activeNegotiatedPrice ? (
        <Paper
          variant="outlined"
          data-testid="web-accepts-offers-card"
          sx={{
            p: 1.75,
            display: 'flex',
            alignItems: 'center',
            gap: 1.5,
            borderRadius: 2.5,
            borderColor: 'primary.light',
            bgcolor: 'rgba(10, 79, 181, 0.05)',
          }}
        >
          <Box
            sx={{
              width: 40,
              height: 40,
              borderRadius: '50%',
              bgcolor: 'primary.main',
              color: '#fff',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            <LocalOfferOutlinedIcon fontSize="small" />
          </Box>
          <Box sx={{ flex: 1, minWidth: 0 }}>
            <Typography variant="subtitle2" fontWeight={700} color="primary.dark">
              {t('priceNegotiation.itemDetail.acceptsOffersTitle', 'This item accepts offers')}
            </Typography>
            <Typography variant="caption" color="text.secondary">
              {t(
                'priceNegotiation.itemDetail.acceptsOffersSub',
                'Propose a price to {{shop}} in your item conversation.',
                { shop: businessName }
              )}
            </Typography>
          </Box>
          <Button
            variant="contained"
            size="small"
            onClick={() => {
              if (meta?.activeOffer && meta?.existingConversationId) {
                navigate(`/item-conversations/${meta.existingConversationId}`);
              } else {
                setOfferError(null);
                setOfferDialogOpen(true);
              }
            }}
            sx={{ borderRadius: 2, fontWeight: 700, textTransform: 'none', flexShrink: 0 }}
            data-testid="web-make-an-offer-btn"
          >
            {meta?.activeOffer
              ? t('priceNegotiation.itemDetail.viewOffer', 'View offer')
              : t('priceNegotiation.itemDetail.makeOffer', 'Make an offer')}
          </Button>
        </Paper>
      ) : null}

      <Paper
        variant="outlined"
        onClick={() => {
          if (hasExisting && meta?.existingConversationId) {
            navigate(`/item-conversations/${meta.existingConversationId}`);
          } else {
            setErrorMsg(null);
            setDialogOpen(true);
          }
        }}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            if (hasExisting && meta?.existingConversationId) {
              navigate(`/item-conversations/${meta.existingConversationId}`);
            } else {
              setDialogOpen(true);
            }
          }
        }}
        sx={{
          p: 1.75,
          display: 'flex',
          alignItems: 'center',
          gap: 1.5,
          cursor: 'pointer',
          borderRadius: 2.5,
          borderColor: 'primary.light',
          bgcolor: 'rgba(10, 79, 181, 0.05)',
          '&:hover': { bgcolor: 'rgba(10, 79, 181, 0.09)' },
        }}
      >
        <Box
          sx={{
            width: 40,
            height: 40,
            borderRadius: '50%',
            bgcolor: 'primary.main',
            color: '#fff',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            flexShrink: 0,
          }}
        >
          <QuestionAnswerOutlinedIcon fontSize="small" />
        </Box>
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <Typography variant="subtitle2" fontWeight={700} color="primary.dark">
            {hasExisting
              ? t('itemConversations.viewConversation', 'View conversation')
              : t('itemConversations.askTitle', 'Ask about availability')}
          </Typography>
          <Typography variant="caption" color="text.secondary" display="block">
            {responseTimeText ||
              t('itemConversations.askSubtitle', 'Message {{shop}} directly on Rendasua', {
                shop: businessName,
              })}
          </Typography>
        </Box>
        <ChevronRightIcon color="primary" />
      </Paper>

      <Dialog
        open={dialogOpen}
        onClose={() => setDialogOpen(false)}
        fullWidth
        maxWidth="xs"
      >
        <DialogTitle sx={{ pb: 0.5 }}>
          <Typography variant="h6" fontWeight={700}>
            {t('itemConversations.askTitle', 'Ask about availability')}
          </Typography>
          <Typography variant="caption" color="text.secondary">
            {t('itemConversations.messageShop', 'Message {{shop}}', { shop: businessName })}
          </Typography>
        </DialogTitle>
        <DialogContent sx={{ pt: 1.5 }}>
          <Paper
            variant="outlined"
            sx={{ p: 1.25, mb: 2, display: 'flex', alignItems: 'center', gap: 1.5, borderRadius: 2 }}
          >
            {itemImageUrl ? (
              <Box
                component="img"
                src={itemImageUrl}
                alt={itemName}
                sx={{ width: 48, height: 48, borderRadius: 1.5, objectFit: 'cover' }}
              />
            ) : null}
            <Box sx={{ minWidth: 0 }}>
              <Typography variant="body2" fontWeight={600} noWrap>
                {itemName}
              </Typography>
              <Typography variant="subtitle2" fontWeight={700} color="primary.main">
                {priceFormatted}
              </Typography>
            </Box>
          </Paper>

          <Stack spacing={1.5}>
            <TextField
              label={t('itemConversations.yourQuestion', 'Your question')}
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              fullWidth
              size="small"
              inputProps={{ maxLength: 300 }}
            />
            <TextField
              label={t('itemConversations.addNoteOptional', 'Add a note (optional)')}
              placeholder={t('itemConversations.notePlaceholder', 'Could I pick it up tomorrow?')}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              fullWidth
              multiline
              minRows={2}
              size="small"
              inputProps={{ maxLength: 500 }}
            />

            {responseTimeText ? (
              <Typography variant="caption" color="text.secondary">
                {responseTimeText}
              </Typography>
            ) : null}

            {showContactWarning ? (
              <Alert severity="warning" icon={<ShieldOutlinedIcon fontSize="small" />}>
                {t(
                  'itemConversations.contactMaskNotice',
                  'Phone numbers and links will be hidden. Keep your conversation on Rendasua.'
                )}
              </Alert>
            ) : null}

            {errorMsg ? <Alert severity="error">{errorMsg}</Alert> : null}
          </Stack>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2, flexDirection: 'column', gap: 1 }}>
          <Button
            variant="contained"
            fullWidth
            onClick={handleSendClick}
            disabled={sending}
            startIcon={sending ? <CircularProgress size={16} color="inherit" /> : <SendIcon />}
            sx={{ py: 1.2, fontWeight: 700 }}
          >
            {isAuthenticated
              ? t('itemConversations.sendQuestion', 'Send question')
              : t('itemConversations.signInToSend', 'Sign in to send question')}
          </Button>
          <Typography variant="caption" color="text.disabled" textAlign="center">
            {t(
              'itemConversations.stayOnRendasuaNote',
              'Don’t share phone numbers or links. Keep your conversation on Rendasua.'
            )}
          </Typography>
        </DialogActions>
      </Dialog>
      {(listedBuyerPrice ?? 0) > 0 ? (
        <PriceOfferDialog
          open={offerDialogOpen}
          mode="propose"
          viewerRole="client"
          itemName={itemName}
          itemImageUrl={itemImageUrl}
          listedPrice={listedBuyerPrice ?? 0}
          currency={currency}
          submitting={offerSending}
          errorMessage={offerError}
          onClose={() => setOfferDialogOpen(false)}
          onSubmit={handleOfferSubmit}
        />
      ) : null}
    </Stack>
  );
};
