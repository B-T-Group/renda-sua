import AccessTimeIcon from '@mui/icons-material/AccessTime';
import CheckIcon from '@mui/icons-material/Check';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import InfoOutlinedIcon from '@mui/icons-material/InfoOutlined';
import LocalOfferOutlinedIcon from '@mui/icons-material/LocalOfferOutlined';
import ShoppingBagOutlinedIcon from '@mui/icons-material/ShoppingBagOutlined';
import {
  Box,
  Button,
  Chip,
  CircularProgress,
  Paper,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  computeDiscountPercent,
  formatHoldCountdown,
  formatNegotiationPrice,
  MAX_NEGOTIATION_COUNTERS,
} from '../../utils/priceNegotiation';

export interface WebItemPriceOffer {
  id: string;
  conversationId: string;
  businessInventoryId: string;
  itemId: string;
  currency: string;
  quantity: number;
  listedUnitPrice: number;
  merchantListedUnitPrice: number | null;
  currentAmount: number;
  merchantAmount: number | null;
  merchantNetAmount: number | null;
  lastActorRole: 'client' | 'merchant';
  canRespond: boolean;
  counterCount: number;
  maxCounters: number;
  status: 'pending' | 'countered' | 'accepted' | 'declined' | 'auto_declined' | 'expired';
  expiresAt: string;
}

export interface WebItemNegotiatedPrice {
  id: string;
  offerId: string;
  conversationId: string;
  businessInventoryId: string;
  itemId: string;
  agreedUnitPrice: number;
  merchantAgreedUnitPrice: number | null;
  merchantNetAmount: number | null;
  currency: string;
  quantity: number;
  status: 'active' | 'consumed' | 'expired' | 'cancelled';
  expiresAt: string;
}

const CTA_GREEN = '#0B7A3B';

export const ActiveOfferActionCard: React.FC<{
  offer: WebItemPriceOffer;
  viewerRole: 'client' | 'merchant';
  counterpartName: string;
  busy?: boolean;
  onAccept: (note: string) => void;
  onCounter: () => void;
  onDecline: (note: string) => void;
}> = ({ offer, viewerRole, counterpartName, busy = false, onAccept, onCounter, onDecline }) => {
  const { t, i18n } = useTranslation();
  const [note, setNote] = useState('');

  const displayAmount =
    viewerRole === 'merchant' ? (offer.merchantAmount ?? offer.currentAmount) : offer.currentAmount;
  const displayListed =
    viewerRole === 'merchant'
      ? (offer.merchantListedUnitPrice ?? offer.listedUnitPrice)
      : offer.listedUnitPrice;

  const formattedAmount = formatNegotiationPrice(displayAmount, offer.currency, i18n.language);
  const discountPct = computeDiscountPercent(displayAmount, displayListed);
  const maxCounters = offer.maxCounters || MAX_NEGOTIATION_COUNTERS;
  const canCounter = offer.counterCount < maxCounters;
  const remainingCounters = Math.max(0, maxCounters - offer.counterCount);

  const headerLabel =
    offer.lastActorRole === viewerRole
      ? t('priceNegotiation.bubble.yourOffer', 'Your offer')
      : offer.counterCount > 0
        ? viewerRole === 'client'
          ? t('priceNegotiation.bubble.shopCounterOffer', 'Shop’s counter-offer')
          : t('priceNegotiation.bubble.namedCounterOffer', '{{name}}’s counter-offer', {
              name: counterpartName,
            })
        : t('priceNegotiation.bubble.namedOffer', '{{name}}’s offer', {
            name: counterpartName,
          });

  return (
    <Paper
      variant="outlined"
      data-testid="active-offer-card"
      sx={{
        p: 2,
        borderRadius: 3,
        borderWidth: 1.5,
        borderColor: offer.canRespond ? 'primary.main' : 'divider',
      }}
    >
      <Stack spacing={1.25}>
        <Stack direction="row" alignItems="center" justifyContent="space-between">
          <Stack direction="row" spacing={0.75} alignItems="center">
            <LocalOfferOutlinedIcon fontSize="small" color="primary" />
            <Typography variant="subtitle2" fontWeight={700}>
              {headerLabel}
            </Typography>
          </Stack>
          <Chip
            size="small"
            label={
              offer.canRespond
                ? t('priceNegotiation.bubble.yourTurn', 'Your turn')
                : t('priceNegotiation.bubble.waiting', 'Waiting for reply')
            }
            color={offer.canRespond ? 'primary' : 'default'}
            variant={offer.canRespond ? 'filled' : 'outlined'}
            sx={{ fontWeight: 700, height: 24 }}
          />
        </Stack>

        <Stack direction="row" alignItems="baseline" justifyContent="space-between">
          <Typography variant="h5" fontWeight={800}>
            {formattedAmount}
          </Typography>
          {discountPct ? (
            <Typography variant="body2" color="text.secondary" fontWeight={600}>
              -{discountPct}%
            </Typography>
          ) : null}
        </Stack>

        {viewerRole === 'merchant' ? (
          <Typography variant="caption" color="text.secondary">
            {t('priceNegotiation.bubble.merchantBasisHint', 'Your price, before commission')}
          </Typography>
        ) : null}

        {offer.canRespond ? (
          <>
            <TextField
              size="small"
              fullWidth
              value={note}
              onChange={(e) => setNote(e.target.value)}
              disabled={busy}
              placeholder={t('priceNegotiation.bubble.addNoteOptional', 'Add a note (optional)')}
            />
            <Button
              variant="contained"
              fullWidth
              disabled={busy}
              startIcon={busy ? <CircularProgress size={16} color="inherit" /> : <CheckIcon />}
              onClick={() => onAccept(note.trim())}
              sx={{
                bgcolor: CTA_GREEN,
                '&:hover': { bgcolor: '#08602E' },
                fontWeight: 700,
                borderRadius: 2,
                textTransform: 'none',
              }}
              data-testid="offer-accept-btn"
            >
              {t('priceNegotiation.bubble.acceptAmount', 'Accept {{price}}', {
                price: formattedAmount,
              })}
            </Button>
            <Stack direction="row" spacing={1}>
              {canCounter ? (
                <Button
                  variant="outlined"
                  fullWidth
                  disabled={busy}
                  onClick={onCounter}
                  sx={{ borderRadius: 2, fontWeight: 600, textTransform: 'none' }}
                  data-testid="offer-counter-btn"
                >
                  {t('priceNegotiation.bubble.counter', 'Counter')}
                </Button>
              ) : null}
              <Button
                variant="outlined"
                color="error"
                fullWidth
                disabled={busy}
                onClick={() => onDecline(note.trim())}
                sx={{ borderRadius: 2, fontWeight: 600, textTransform: 'none' }}
                data-testid="offer-decline-btn"
              >
                {viewerRole === 'merchant'
                  ? t('priceNegotiation.bubble.reject', 'Reject')
                  : t('priceNegotiation.bubble.decline', 'Decline')}
              </Button>
            </Stack>
            {offer.counterCount > 0 ? (
              <Typography variant="caption" color="text.secondary" textAlign="center">
                {t(
                  'priceNegotiation.bubble.counterIndicator',
                  'Counter-offer {{count}} of {{max}} · {{remaining}} remaining',
                  {
                    count: offer.counterCount,
                    max: maxCounters,
                    remaining: remainingCounters,
                  }
                )}
              </Typography>
            ) : null}
          </>
        ) : null}
      </Stack>
    </Paper>
  );
};

export const AcceptedOfferOrderCard: React.FC<{
  negotiatedPrice: WebItemNegotiatedPrice;
  viewerRole: 'client' | 'merchant';
  itemName: string;
  itemImageUrl: string | null;
  listedPrice: number;
  clientFirstName?: string;
  onOrderNow?: () => void;
}> = ({
  negotiatedPrice,
  viewerRole,
  itemName,
  itemImageUrl,
  listedPrice,
  clientFirstName,
  onOrderNow,
}) => {
  const { t, i18n } = useTranslation();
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
    <Paper
      variant="outlined"
      data-testid="accepted-offer-card"
      sx={{ p: 2, borderRadius: 3, borderWidth: 1.5, borderColor: '#86EFAC' }}
    >
      <Stack spacing={1.5}>
        <Stack direction="row" spacing={0.75} alignItems="center">
          <CheckCircleIcon fontSize="small" sx={{ color: CTA_GREEN }} />
          <Typography variant="caption" fontWeight={800} sx={{ color: CTA_GREEN, letterSpacing: 0.4 }}>
            {t('priceNegotiation.accepted.badge', 'OFFER ACCEPTED')}
          </Typography>
        </Stack>

        <Stack direction="row" spacing={1.5} alignItems="center">
          {itemImageUrl ? (
            <Box
              component="img"
              src={itemImageUrl}
              alt={itemName}
              sx={{ width: 48, height: 48, borderRadius: 2, objectFit: 'cover' }}
            />
          ) : null}
          <Box sx={{ flex: 1, minWidth: 0 }}>
            <Typography variant="body2" fontWeight={600} noWrap>
              {itemName}
            </Typography>
            <Typography variant="h6" fontWeight={800} sx={{ color: CTA_GREEN }}>
              {formattedAgreed}
            </Typography>
            {viewerRole === 'client' && savings > 0 ? (
              <Typography variant="caption" color="text.secondary">
                <Box component="span" sx={{ textDecoration: 'line-through', mr: 0.5 }}>
                  {formatNegotiationPrice(listedPrice, negotiatedPrice.currency, i18n.language)}
                </Box>
                ·{' '}
                {t('priceNegotiation.accepted.youSave', 'You save {{amount}}', {
                  amount: formatNegotiationPrice(savings, negotiatedPrice.currency, i18n.language),
                })}
              </Typography>
            ) : viewerRole === 'merchant' ? (
              <Typography variant="caption" color="text.secondary">
                {t('priceNegotiation.bubble.merchantBasisHint', 'Your price, before commission')}
              </Typography>
            ) : null}
          </Box>
        </Stack>

        <Stack
          direction="row"
          alignItems="center"
          justifyContent="space-between"
          sx={{ px: 1.5, py: 1, borderRadius: 2, bgcolor: '#ECFDF5' }}
        >
          <Stack direction="row" spacing={0.75} alignItems="center">
            <AccessTimeIcon fontSize="small" sx={{ color: CTA_GREEN }} />
            <Typography variant="body2" fontWeight={600} sx={{ color: CTA_GREEN }}>
              {viewerRole === 'client'
                ? t('priceNegotiation.accepted.yoursFor', 'This price is yours for')
                : t('priceNegotiation.accepted.reservedForClient', 'Reserved for {{name}} for', {
                    name: clientFirstName || t('itemConversations.clientLabel', 'the buyer'),
                  })}
            </Typography>
          </Stack>
          <Typography variant="subtitle2" fontWeight={800} sx={{ color: CTA_GREEN, fontVariantNumeric: 'tabular-nums' }}>
            {countdown}
          </Typography>
        </Stack>

        {viewerRole === 'client' && onOrderNow ? (
          <>
            <Button
              variant="contained"
              fullWidth
              size="large"
              startIcon={<ShoppingBagOutlinedIcon />}
              onClick={onOrderNow}
              sx={{
                bgcolor: CTA_GREEN,
                '&:hover': { bgcolor: '#08602E' },
                fontWeight: 700,
                borderRadius: 2,
                textTransform: 'none',
              }}
              data-testid="accepted-offer-order-btn"
            >
              {t('priceNegotiation.accepted.orderNowAt', 'Order now at {{price}}', {
                price: formattedAgreed,
              })}
            </Button>
            <Typography variant="caption" color="text.secondary" textAlign="center">
              {t(
                'priceNegotiation.accepted.reservedSub',
                'Reserved for you for 24 h. Choose pickup or delivery at checkout.'
              )}
            </Typography>
          </>
        ) : null}
      </Stack>
    </Paper>
  );
};

export const AutoDeclinedOfferCard: React.FC<{
  listedPriceFormatted: string;
  canMakeNewOffer: boolean;
  onMakeNewOffer: () => void;
  onOrderAtListed?: () => void;
}> = ({ listedPriceFormatted, canMakeNewOffer, onMakeNewOffer, onOrderAtListed }) => {
  const { t } = useTranslation();
  return (
    <Paper
      variant="outlined"
      data-testid="auto-declined-offer-card"
      sx={{ p: 2, borderRadius: 3, bgcolor: '#FFFBEB', borderColor: '#FDE68A' }}
    >
      <Stack spacing={1.25}>
        <Stack direction="row" spacing={0.75} alignItems="center">
          <InfoOutlinedIcon fontSize="small" sx={{ color: '#7A5200' }} />
          <Typography variant="subtitle2" fontWeight={700} sx={{ color: '#7A5200' }}>
            {t('priceNegotiation.autoDeclined.title', 'Let’s try another price')}
          </Typography>
        </Stack>
        <Typography variant="body2" sx={{ color: '#78350F' }}>
          {t(
            'priceNegotiation.autoDeclined.body',
            'Thank you for your interest. This offer wasn’t accepted. You can try another price or order at the listed price.'
          )}
        </Typography>
        {canMakeNewOffer ? (
          <Button
            variant="contained"
            fullWidth
            startIcon={<LocalOfferOutlinedIcon />}
            onClick={onMakeNewOffer}
            sx={{ borderRadius: 2, fontWeight: 700, textTransform: 'none' }}
          >
            {t('priceNegotiation.autoDeclined.makeNewOffer', 'Make a new offer')}
          </Button>
        ) : null}
        {onOrderAtListed ? (
          <Button
            variant="contained"
            fullWidth
            startIcon={<ShoppingBagOutlinedIcon />}
            onClick={onOrderAtListed}
            sx={{
              bgcolor: CTA_GREEN,
              '&:hover': { bgcolor: '#08602E' },
              borderRadius: 2,
              fontWeight: 700,
              textTransform: 'none',
            }}
          >
            {t('priceNegotiation.autoDeclined.orderAtListed', 'Order now at {{price}}', {
              price: listedPriceFormatted,
            })}
          </Button>
        ) : null}
      </Stack>
    </Paper>
  );
};
