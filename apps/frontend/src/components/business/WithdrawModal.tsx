import { formatMoney } from '../../utils/money';
import { Close as CloseIcon } from '@mui/icons-material';
import {
  Alert,
  Box,
  Button,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  TextField,
  Typography,
} from '@mui/material';
import { alpha } from '@mui/material/styles';
import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { isCmOrGaPhone } from '../../utils/withdrawPhone';
import {
  MOBILE_MONEY_COUNTRY_CODES,
  pickMobileMoneyDefaultCountry,
} from '../../utils/mobileMoneyCountry';
import PhoneInput from '../common/PhoneInput';
import { environment } from '../../config/environment';
import { useOptionalUserProfileContext } from '../../contexts/UserProfileContext';
import { useOptionalSessionAuth } from '../../contexts/SessionAuthContext';

type PaymentMethod = 'mtn-momo' | 'airtel-money' | 'moov-money' | 'credit-card';

const MIN_WITHDRAW_AMOUNT = 150;

interface WithdrawModalProps {
  open: boolean;
  onClose: () => void;
  onConfirm: (
    phoneNumber: string,
    amount: string,
    paymentMethod: PaymentMethod,
    pin?: string
  ) => Promise<boolean>;
  userPhoneNumber?: string;
  currency: string;
  availableBalance: number;
  loading?: boolean;
  /** When set, shown as helper text under the phone field (e.g. for location account withdrawals). */
  withdrawalPhoneNote?: string;
  requirePin?: boolean;
  /**
   * Withdrawal rail. In `stripe` mode the dialog only collects the amount
   * (no phone number, no PIN, no minimum) and the payout is wired to the
   * user's Stripe Connect account by the caller.
   */
  mode?: 'mobile_money' | 'stripe';
}

const WithdrawModal: React.FC<WithdrawModalProps> = ({
  open,
  onClose,
  onConfirm,
  userPhoneNumber,
  currency,
  availableBalance,
  loading = false,
  withdrawalPhoneNote,
  requirePin = false,
  mode = 'mobile_money',
}) => {
  const { t } = useTranslation();
  const profileCtx = useOptionalUserProfileContext();
  const sessionAuth = useOptionalSessionAuth();
  const profilePhone = (profileCtx?.profile?.phone_number || '').trim();
  const [accountPhone, setAccountPhone] = useState('');
  const [accountPhoneSaving, setAccountPhoneSaving] = useState(false);
  const needsAccountPhone = Boolean(profileCtx?.profile) && !profilePhone;
  const [phoneNumber, setPhoneNumber] = useState<string>('');
  const [amount, setAmount] = useState('');
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [showResult, setShowResult] = useState(false);

  const [paymentMethod] = useState<PaymentMethod>('airtel-money');
  const [phoneLocked, setPhoneLocked] = useState(false);

  const isStripe = mode === 'stripe';
  const minWithdrawAmount = isStripe ? 0 : MIN_WITHDRAW_AMOUNT;

  useEffect(() => {
    if (!open) return;
    const next = userPhoneNumber?.trim() || '';
    setPhoneNumber(next);
    setPhoneLocked(!!next);
  }, [open, userPhoneNumber]);

  useEffect(() => {
    if (!open) {
      setError('');
      setSuccess('');
      setShowResult(false);
      setAmount('');
      setPin('');
    }
  }, [open]);

  const note = withdrawalPhoneNote ?? '';
  const cmGaHint = t(
    'accounts.withdrawPhoneCmGaHint',
    'Use a Cameroon (+237), Gabon (+241), or Togo (+228) mobile number.'
  );
  const getPhoneNumberHint = () =>
    [note, cmGaHint].filter(Boolean).join(' ') || cmGaHint;

  const handleConfirm = async () => {
    if (needsAccountPhone) {
      setError(
        t(
          'phoneNumberRequired.withdrawal',
          'Add a phone number to request a withdrawal. No SMS code is required.'
        )
      );
      return;
    }
    if (!isStripe) {
      if (!phoneNumber.trim()) {
        setError(t('accounts.phoneNumberRequired'));
        return;
      }

      if (!isCmOrGaPhone(phoneNumber)) {
        setError(
          t(
            'accounts.withdrawPhoneCmGaOnly',
            'Only Cameroon (+237), Gabon (+241), or Togo (+228) phone numbers are supported.'
          )
        );
        return;
      }
    }

    if (!amount.trim() || parseFloat(amount) <= 0) {
      setError(t('accounts.amountRequired'));
      return;
    }

    const amountValue = parseFloat(amount);
    if (!isStripe && amountValue < MIN_WITHDRAW_AMOUNT) {
      setError(
        t(
          'accounts.minWithdrawAmount',
          'Withdrawal amount must be greater than or equal to {{min}}',
          { min: formatMoney(MIN_WITHDRAW_AMOUNT, currency) }
        )
      );
      return;
    }

    if (amountValue > availableBalance) {
      setError(t('accounts.insufficientFunds'));
      return;
    }

    if (!isStripe && requirePin && !/^\d{4}$/.test(pin.trim())) {
      setError(
        t(
          'accounts.withdrawalPinRequired',
          'A 4-digit withdrawal PIN is required.'
        )
      );
      return;
    }

    setError('');
    setSuccess('');

    try {
      const ok = await onConfirm(
        phoneNumber,
        amount,
        paymentMethod,
        !isStripe && requirePin ? pin.trim() : undefined
      );
      if (ok) {
        setSuccess(t('accounts.withdrawRequestSent'));
        setShowResult(true);
        setTimeout(() => {
          onClose();
        }, 2000);
      } else {
        setError(t('accounts.withdrawFailed'));
      }
    } catch {
      setError(t('accounts.withdrawFailed'));
    }
  };

  const handleClose = () => {
    if (!loading) {
      onClose();
    }
  };

  const formatCurrency = (value: number) => {
    return formatMoney(value, currency);
  };

  const parsedAmount = parseFloat(amount);
  const amountOk =
    Number.isFinite(parsedAmount) &&
    parsedAmount > 0 &&
    parsedAmount >= minWithdrawAmount &&
    parsedAmount <= availableBalance;
  const balanceAllowsWithdraw = isStripe
    ? availableBalance > 0
    : availableBalance >= MIN_WITHDRAW_AMOUNT;
  const phoneOk = isStripe || (phoneNumber.trim() && isCmOrGaPhone(phoneNumber));
  const pinOk = isStripe || !requirePin || /^\d{4}$/.test(pin.trim());
  const canSubmit =
    balanceAllowsWithdraw &&
    phoneOk &&
    amountOk &&
    pinOk &&
    !loading &&
    !showResult;

  const amountNumericInvalid =
    !amount.trim() ||
    !Number.isFinite(parsedAmount) ||
    parsedAmount <= 0 ||
    parsedAmount < minWithdrawAmount ||
    parsedAmount > availableBalance;
  const amountFieldError = !!error && amountNumericInvalid;

  return (
    <Dialog open={open} onClose={handleClose} maxWidth="sm" fullWidth>
      <DialogTitle>
        <Box display="flex" alignItems="center" justifyContent="space-between">
          <Typography variant="h6">
            {isStripe
              ? t('accounts.stripeWithdrawTitle', 'Withdraw to Stripe')
              : t('accounts.withdrawRequest')}
          </Typography>
          <IconButton onClick={handleClose} disabled={loading}>
            <CloseIcon />
          </IconButton>
        </Box>
      </DialogTitle>
      <DialogContent>
        {showResult ? (
          <Box textAlign="center" py={2}>
            <Alert severity="success" sx={{ mb: 2 }}>
              {success}
            </Alert>
          </Box>
        ) : (
          <Box sx={{ pt: 1 }}>
            {needsAccountPhone ? (
              <Box sx={{ mb: 2, p: 2, border: 1, borderColor: 'divider', borderRadius: 1 }}>
                <Typography variant="subtitle2" fontWeight={700} gutterBottom>
                  {t('phoneNumberRequired.title', 'Add your phone number')}
                </Typography>
                <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
                  {t(
                    'phoneNumberRequired.withdrawal',
                    'Add a phone number to request a withdrawal. No SMS code is required.'
                  )}
                </Typography>
                <PhoneInput
                  value={accountPhone}
                  onChange={(value) => setAccountPhone(value || '')}
                  label={t('auth.phoneNumber', 'Phone Number')}
                  fullWidth
                />
                <Button
                  sx={{ mt: 1 }}
                  variant="outlined"
                  disabled={accountPhoneSaving || !accountPhone.trim()}
                  onClick={async () => {
                    setAccountPhoneSaving(true);
                    setError('');
                    try {
                      const response = await fetch(
                        `${environment.apiUrl.replace(/\/$/, '')}/users/me/phone`,
                        {
                          method: 'POST',
                          credentials: 'include',
                          headers: {
                            'Content-Type': 'application/json',
                            ...((await sessionAuth?.getAccessToken?.())
                              ? {
                                  Authorization: `Bearer ${await sessionAuth?.getAccessToken?.()}`,
                                }
                              : {}),
                          },
                          body: JSON.stringify({ phoneNumber: accountPhone.trim() }),
                        }
                      );
                      if (!response.ok) {
                        const data = await response.json().catch(() => ({}));
                        throw new Error(data?.error || 'save failed');
                      }
                      await profileCtx?.refetch?.();
                    } catch (err: unknown) {
                      const data = (err as { response?: { data?: { error?: string } } })
                        ?.response?.data;
                      setError(data?.error || t('accounts.withdrawFailed', 'Please try again.'));
                    } finally {
                      setAccountPhoneSaving(false);
                    }
                  }}
                >
                  {t('phoneNumberRequired.save', 'Save')}
                </Button>
              </Box>
            ) : null}
            <Box
              sx={{
                mb: 3,
                p: 2,
                bgcolor: 'background.default',
                borderRadius: 1,
              }}
            >
              <Typography variant="body2" color="text.secondary" gutterBottom>
                {t('accounts.availableBalance')}
              </Typography>
              <Typography variant="h5" color="success.main" fontWeight="bold">
                {formatCurrency(availableBalance)}
              </Typography>
            </Box>

            {!balanceAllowsWithdraw && !isStripe && (
              <Alert severity="info" sx={{ mb: 2 }}>
                {t(
                  'accounts.withdrawBalanceBelowMin',
                  'You need at least {{min}} available to withdraw.',
                  { min: formatMoney(MIN_WITHDRAW_AMOUNT, currency) }
                )}
              </Alert>
            )}

            {isStripe && (
              <Alert severity="info" sx={{ mb: 2 }}>
                {t(
                  'accounts.stripeWithdrawHelper',
                  'Funds will be transferred to your connected Stripe account.'
                )}
              </Alert>
            )}

            {!isStripe && (
              <Box>
                {phoneLocked ? (
                  <Box sx={{ display: 'flex', justifyContent: 'flex-end', mb: 0.5 }}>
                    <Button
                      variant="text"
                      size="small"
                      onClick={() => setPhoneLocked(false)}
                      disabled={loading}
                    >
                      {t('accounts.updatePhone', 'Update')}
                    </Button>
                  </Box>
                ) : null}
                <PhoneInput
                  value={phoneNumber}
                  onChange={(value) => setPhoneNumber(value || '')}
                  label={t('accounts.phoneNumber')}
                  placeholder={t('accounts.phoneNumberPlaceholder')}
                  helperText={getPhoneNumberHint()}
                  disabled={loading || !balanceAllowsWithdraw || phoneLocked}
                  defaultCountry={pickMobileMoneyDefaultCountry()}
                  onlyCountries={[...MOBILE_MONEY_COUNTRY_CODES]}
                />
              </Box>
            )}

            <TextField
              fullWidth
              label={t('accounts.amount')}
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              type="number"
              placeholder={t('accounts.amountPlaceholder')}
              error={amountFieldError}
              helperText={
                amountFieldError
                  ? error
                  : isStripe
                  ? undefined
                  : t(
                      'accounts.withdrawAmountHelper',
                      'Minimum withdrawal: {{min}}',
                      { min: formatMoney(MIN_WITHDRAW_AMOUNT, currency) }
                    )
              }
              inputProps={{
                min: minWithdrawAmount,
                max: availableBalance,
                step: 0.01,
              }}
              sx={{ mb: 2, mt: 1 }}
              disabled={loading || !balanceAllowsWithdraw}
            />

            {!isStripe && requirePin ? (
              <TextField
                fullWidth
                label={t('accounts.withdrawalPin', 'Withdrawal PIN')}
                value={pin}
                onChange={(e) =>
                  setPin(e.target.value.replace(/\D/g, '').slice(0, 4))
                }
                type="password"
                placeholder={t('accounts.withdrawalPinPlaceholder', '4 digits')}
                helperText={t(
                  'accounts.withdrawalPinHelper',
                  'Enter the 4-digit PIN set by your admin.'
                )}
                inputProps={{ inputMode: 'numeric', maxLength: 4 }}
                sx={{ mb: 2 }}
                disabled={loading || !balanceAllowsWithdraw}
              />
            ) : null}

            {error && !amountFieldError && (
              <Alert severity="error" sx={{ mb: 2 }}>
                {error}
              </Alert>
            )}

            {success && (
              <Alert severity="success" sx={{ mb: 2 }}>
                {success}
              </Alert>
            )}
          </Box>
        )}
      </DialogContent>
      <DialogActions sx={{ p: 3, pt: 0 }}>
        <Button onClick={handleClose} disabled={loading}>
          {t('common.cancel')}
        </Button>
        <Button
          onClick={handleConfirm}
          variant="contained"
          disabled={!canSubmit}
          startIcon={loading ? <CircularProgress size={16} /> : null}
          sx={(theme) => ({
            background: `linear-gradient(45deg, ${theme.palette.primary.main} 30%, ${theme.palette.primary.light} 90%)`,
            color: theme.palette.primary.contrastText,
            fontWeight: 600,
            textTransform: 'none',
            boxShadow: `0 3px 5px 2px ${alpha(theme.palette.primary.main, 0.3)}`,
            '&:hover': {
              background: `linear-gradient(45deg, ${theme.palette.primary.dark} 30%, ${theme.palette.primary.main} 90%)`,
              boxShadow: `0 4px 8px 2px ${alpha(theme.palette.primary.main, 0.4)}`,
            },
            '&:disabled': {
              background: theme.palette.action.disabledBackground,
              boxShadow: 'none',
            },
          })}
        >
          {loading ? t('common.processing') : t('accounts.withdraw')}
        </Button>
      </DialogActions>
    </Dialog>
  );
};

export default WithdrawModal;
