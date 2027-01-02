import CloseIcon from '@mui/icons-material/Close';
import InfoOutlinedIcon from '@mui/icons-material/InfoOutlined';
import LocalOfferOutlinedIcon from '@mui/icons-material/LocalOfferOutlined';
import SendIcon from '@mui/icons-material/Send';
import {
  Alert,
  Box,
  Button,
  CircularProgress,
  Dialog,
  DialogContent,
  DialogTitle,
  IconButton,
  InputAdornment,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import React, { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  buildQuickOfferSuggestions,
  formatNegotiationPrice,
  MAX_NEGOTIATION_COUNTERS,
  parseAndValidateOfferAmount,
} from '../../utils/priceNegotiation';

export interface PriceOfferDialogProps {
  open: boolean;
  mode: 'propose' | 'counter';
  viewerRole: 'client' | 'merchant';
  itemName: string;
  itemImageUrl: string | null;
  listedPrice: number;
  incomingOfferAmount?: number | null;
  incomingActorLabel?: string | null;
  currency: string;
  counterCount?: number;
  submitting?: boolean;
  errorMessage?: string | null;
  onClose: () => void;
  onSubmit: (amount: number, note: string) => void | Promise<void>;
}

export const PriceOfferDialog: React.FC<PriceOfferDialogProps> = ({
  open,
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
}) => {
  const { t, i18n } = useTranslation();
  const [amountInput, setAmountInput] = useState('');
  const [note, setNote] = useState('');

  useEffect(() => {
    if (open) {
      setAmountInput('');
      setNote('');
    }
  }, [open]);

  const suggestions = useMemo(
    () =>
      buildQuickOfferSuggestions(
        listedPrice,
        currency,
        mode === 'counter' ? [10, 15, 20] : [10, 20, 25]
      ),
    [listedPrice, currency, mode]
  );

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

  return (
    <Dialog
      open={open}
      onClose={submitting ? undefined : onClose}
      maxWidth="xs"
      fullWidth
      PaperProps={{ sx: { borderRadius: 3 } }}
    >
      <DialogTitle sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', pb: 1 }}>
        <Typography variant="h6" fontWeight={700}>
          {title}
        </Typography>
        <IconButton onClick={onClose} disabled={submitting} size="small" aria-label={t('common.close', 'Close')}>
          <CloseIcon fontSize="small" />
        </IconButton>
      </DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ pt: 0.5 }}>
          {mode === 'counter' && incomingFormatted ? (
            <Stack
              direction="row"
              justifyContent="space-between"
              sx={{ p: 1.5, borderRadius: 2, bgcolor: 'action.hover' }}
            >
              <Box>
                <Typography variant="caption" color="text.secondary">
                  {incomingActorLabel
                    ? t('priceNegotiation.sheet.theirOfferNamed', '{{name}}’s offer', {
                        name: incomingActorLabel,
                      })
                    : t('priceNegotiation.sheet.currentOffer', 'Current offer')}
                </Typography>
                <Typography variant="subtitle1" fontWeight={700}>
                  {incomingFormatted}
                </Typography>
              </Box>
              <Box textAlign="right">
                <Typography variant="caption" color="text.secondary">
                  {viewerRole === 'merchant'
                    ? t('priceNegotiation.sheet.yourPriceBeforeCommission', 'Your price, before commission')
                    : t('priceNegotiation.sheet.listedPrice', 'Listed price')}
                </Typography>
                <Typography variant="subtitle1" fontWeight={700} color="primary">
                  {listedFormatted}
                </Typography>
              </Box>
            </Stack>
          ) : (
            <Stack
              direction="row"
              spacing={1.5}
              alignItems="center"
              sx={{ p: 1.25, borderRadius: 2, bgcolor: 'action.hover' }}
            >
              {itemImageUrl ? (
                <Box
                  component="img"
                  src={itemImageUrl}
                  alt={itemName}
                  sx={{ width: 42, height: 42, borderRadius: 1.5, objectFit: 'cover' }}
                />
              ) : (
                <Box
                  sx={{
                    width: 42,
                    height: 42,
                    borderRadius: 1.5,
                    bgcolor: 'divider',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <LocalOfferOutlinedIcon fontSize="small" color="action" />
                </Box>
              )}
              <Box sx={{ flex: 1, minWidth: 0 }}>
                <Typography variant="body2" fontWeight={600} noWrap>
                  {itemName}
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  {viewerRole === 'merchant'
                    ? t('priceNegotiation.sheet.yourPriceBeforeCommission', 'Your price, before commission')
                    : t('priceNegotiation.sheet.listedPrice', 'Listed price')}
                </Typography>
              </Box>
              <Typography variant="body2" fontWeight={700} color="primary">
                {listedFormatted}
              </Typography>
            </Stack>
          )}

          <TextField
            label={
              mode === 'counter'
                ? t('priceNegotiation.sheet.yourCounterLabel', 'Your counter-offer')
                : t('priceNegotiation.sheet.yourOfferLabel', 'Your offer')
            }
            value={amountInput}
            onChange={(e) => setAmountInput(e.target.value)}
            fullWidth
            disabled={submitting}
            error={!validation.valid && validation.reason === 'exceeds_listed'}
            helperText={
              !validation.valid && validation.reason === 'exceeds_listed'
                ? t(
                    'priceNegotiation.sheet.exceedsListedError',
                    'Your offer can’t be higher than {{price}}. Enter an amount up to the listed price.',
                    { price: listedFormatted }
                  )
                : t(
                    'priceNegotiation.sheet.upToListedHint',
                    'Up to {{price}}. Enter any amount or choose a suggestion.',
                    { price: listedFormatted }
                  )
            }
            InputProps={{
              endAdornment: <InputAdornment position="end">{currency}</InputAdornment>,
              sx: { fontSize: 20, fontWeight: 700 },
            }}
            inputProps={{ inputMode: 'decimal', 'data-testid': 'price-offer-amount-input' }}
          />

          {suggestions.length > 0 ? (
            <Box>
              <Typography variant="caption" color="text.secondary" fontWeight={600} display="block" sx={{ mb: 0.75 }}>
                {t('priceNegotiation.sheet.quickSuggestions', 'Quick suggestions')}
              </Typography>
              <Stack direction="row" spacing={1}>
                {suggestions.map((chip) => {
                  const selected = validation.valid && validation.amount === chip.amount;
                  return (
                    <Button
                      key={chip.percentOff}
                      variant={selected ? 'contained' : 'outlined'}
                      onClick={() => setAmountInput(String(chip.amount))}
                      disabled={submitting}
                      sx={{
                        flex: 1,
                        flexDirection: 'column',
                        py: 0.75,
                        px: 0.5,
                        borderRadius: 2,
                        textTransform: 'none',
                      }}
                    >
                      <Typography variant="caption" fontWeight={700} color={selected ? 'inherit' : 'primary'}>
                        {chip.label}
                      </Typography>
                      <Typography variant="caption" sx={{ fontSize: 11, opacity: 0.85 }}>
                        {formatNegotiationPrice(chip.amount, currency, i18n.language)}
                      </Typography>
                    </Button>
                  );
                })}
              </Stack>
            </Box>
          ) : null}

          <TextField
            label={t('priceNegotiation.sheet.noteOptional', 'Note (optional)')}
            placeholder={t('priceNegotiation.sheet.notePlaceholder', 'Write an optional note…')}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            fullWidth
            multiline
            minRows={2}
            disabled={submitting}
            inputProps={{ maxLength: 500 }}
          />

          <Stack
            direction="row"
            spacing={1}
            alignItems="flex-start"
            sx={{ p: 1.25, borderRadius: 2, bgcolor: 'action.hover' }}
          >
            <InfoOutlinedIcon fontSize="small" color="primary" sx={{ mt: 0.15 }} />
            <Typography variant="caption" color="text.secondary">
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
            </Typography>
          </Stack>

          {errorMessage ? <Alert severity="error">{errorMessage}</Alert> : null}

          <Button
            variant="contained"
            size="large"
            fullWidth
            disabled={!canSubmit}
            startIcon={submitting ? <CircularProgress size={16} color="inherit" /> : <SendIcon />}
            onClick={() => {
              if (validation.valid) void onSubmit(validation.amount, note.trim());
            }}
            sx={{ borderRadius: 2, fontWeight: 700, py: 1.25 }}
            data-testid="price-offer-submit-btn"
          >
            {submitLabel}
          </Button>
        </Stack>
      </DialogContent>
    </Dialog>
  );
};
