import {
  Add as AddIcon,
  History as HistoryIcon,
  Launch as LaunchIcon,
  Remove as RemoveIcon,
  Visibility as VisibilityIcon,
} from '@mui/icons-material';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Dialog,
  DialogContent,
  DialogTitle,
  IconButton,
  Snackbar,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Tooltip,
  Typography,
} from '@mui/material';
import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useUserProfileContext } from '../../contexts/UserProfileContext';
import { useAccountById } from '../../hooks/useAccountInfo';
import { useAirtelMoney } from '../../hooks/useAirtelMoney';
import { useGraphQLRequest } from '../../hooks/useGraphQLRequest';
import { useApiClient } from '../../hooks/useApiClient';
import { useMobilePayments } from '../../hooks/useMobilePayments';
import { useMtnMomoTopUp } from '../../hooks/useMtnMomoTopUp';
import { useStripeConnect } from '../../hooks/useStripeConnect';
import { useStripeWithdraw } from '../../hooks/useStripeWithdraw';
import TopUpModal from '../business/TopUpModal';
import WithdrawModal from '../business/WithdrawModal';
import ManualWithdrawalRequestDialog, {
  useManualWithdrawalGate,
} from '../wallet/ManualWithdrawalRequestDialog';
import PendingWithdrawalsPanel from './PendingWithdrawalsPanel';
import { resolveTopUpRequest } from '../../utils/topUpRouting';
import { formatMoney } from '../../utils/money';

// GraphQL query for fetching account transactions
const GET_ACCOUNT_TRANSACTIONS = `
  query GetAccountTransactions($accountId: uuid!, $limit: Int = 10) {
    account_transactions(
      where: { account_id: { _eq: $accountId } }
      order_by: { created_at: desc }
      limit: $limit
    ) {
      id
      account_id
      transaction_type
      amount
      memo
      reference_id
      created_at
      account {
        currency
      }
    }
  }
`;

export interface AccountTransaction {
  id: string;
  account_id: string;
  transaction_type: string;
  amount: number;
  memo?: string;
  reference_id?: string;
  created_at: string;
  account: {
    currency: string;
  };
}

interface UserAccountProps {
  accountId: string;
  compactView?: boolean;
  showTransactions?: boolean;
  onRefresh?: (() => Promise<void>) | (() => void);
}

const UserAccount: React.FC<UserAccountProps> = ({
  accountId,
  compactView = false,
  showTransactions = true,
  onRefresh,
}) => {
  const { t } = useTranslation();
  const { profile, personas } = useUserProfileContext();
  const apiClient = useApiClient();

  const isClientPersona = personas.length > 0 && personas.every((p) => p === 'client');

  // Use the new hook to fetch account data
  const { account, loading, error, subscriptionFailed, refetch } =
    useAccountById(accountId);

  // Modal states
  const [topUpModalOpen, setTopUpModalOpen] = useState(false);
  const [withdrawModalOpen, setWithdrawModalOpen] = useState(false);
  const [transactionDialogOpen, setTransactionDialogOpen] = useState(false);

  // Transaction state
  const [transactions, setTransactions] = useState<AccountTransaction[]>([]);
  const [transactionsLoading, setTransactionsLoading] = useState(false);

  // Confirmation message states
  const [showTopUpSuccess, setShowTopUpSuccess] = useState(false);
  const [showWithdrawSuccess, setShowWithdrawSuccess] = useState(false);
  const [withdrawRequirePin, setWithdrawRequirePin] = useState(false);
  const [pendingSnack, setPendingSnack] = useState<string | null>(null);

  // Hooks for payment operations
  const { requestTopUp, loading: topUpLoading } = useMtnMomoTopUp();
  const { initiatePayment, loading: mobilePaymentsLoading } =
    useMobilePayments();
  const { loading: airtelLoading } = useAirtelMoney();
  const {
    status: connectStatus,
    openDashboard: openStripeDashboard,
    startOnboarding: startStripeOnboarding,
  } = useStripeConnect();
  const { withdraw: stripeWithdraw, loading: stripeWithdrawLoading } =
    useStripeWithdraw();

  // Stripe-enabled countries withdraw to a connected Stripe account instead of
  // mobile money. The control is only enabled once Connect is active.
  const isStripeRail = connectStatus?.paymentRail === 'stripe';
  const manualWithdrawal = useManualWithdrawalGate(isStripeRail);
  const stripeConnected = !!connectStatus?.connected;
  const stripeReady =
    stripeConnected &&
    (connectStatus?.status === 'active' ||
      (!!connectStatus?.chargesEnabled && !!connectStatus?.payoutsEnabled));
  const pendingWithdrawals = account?.mobile_payment_transactions ?? [];
  const hasPendingWithdrawals =
    !isStripeRail && pendingWithdrawals.length > 0;
  const withdrawDisabled =
    loading ||
    (isStripeRail && !stripeReady) ||
    hasPendingWithdrawals;
  const withdrawTooltip = hasPendingWithdrawals
    ? t(
        'accounts.pendingWithdrawals.withdrawDisabled',
        'Resolve pending withdrawals before starting a new one.'
      )
    : isStripeRail && !stripeReady
      ? t(
          'accounts.stripePayoutSetupRequired',
          'Set up and activate Stripe payouts to withdraw.'
        )
      : t('accounts.withdraw');
  // Give stripe-rail users a clear way to reach their connected Stripe account
  // (Express dashboard) when linked, or to set it up when not yet connected.
  const stripeAccessLabel = stripeConnected
    ? t('accounts.viewStripeAccount', 'View Stripe account')
    : t('accounts.setUpStripePayouts', 'Set up Stripe payouts');
  const handleStripeAccess = () => {
    if (stripeConnected) {
      void openStripeDashboard();
    } else {
      void startStripeOnboarding();
    }
  };

  const handlePendingResolved = (message: string) => {
    setPendingSnack(message);
    void refetch();
    if (onRefresh) void onRefresh();
  };

  // GraphQL hook for transactions
  const { execute: executeTransactionsQuery } = useGraphQLRequest(
    GET_ACCOUNT_TRANSACTIONS
  );

  useEffect(() => {
    let cancelled = false;
    async function loadWithdrawalConfig() {
      try {
        if (!apiClient) return;
        const { data } = await apiClient.get(
          `/accounts/${accountId}/withdrawal-config`
        );
        if (cancelled) return;
        setWithdrawRequirePin(!!data?.data?.requirePin);
      } catch {
        if (cancelled) return;
        setWithdrawRequirePin(false);
      }
    }
    loadWithdrawalConfig();
    return () => {
      cancelled = true;
    };
  }, [apiClient, accountId]);

  // If account is still loading or not found, show loading state
  if (loading || !account) {
    return (
      <Card variant="outlined" sx={{ p: 2 }}>
        <Box
          display="flex"
          alignItems="center"
          justifyContent="center"
          minHeight={100}
        >
          <Typography variant="body2" color="text.secondary">
            {loading ? t('common.loading') : t('accounts.accountNotFound')}
          </Typography>
        </Box>
      </Card>
    );
  }

  // If there's an error, show error state
  if (error) {
    return (
      <Card variant="outlined" sx={{ p: 2 }}>
        <Box
          display="flex"
          alignItems="center"
          justifyContent="center"
          minHeight={100}
        >
          <Typography variant="body2" color="error">
            {t('common.error')}:{' '}
            {typeof error === 'string' ? error : error.message}
          </Typography>
        </Box>
      </Card>
    );
  }

  const formatCurrency = (amount: number, currency: string) => {
    return formatMoney(amount, currency);
  };

  const formatDate = (dateString: string) => {
    return new Date(dateString).toLocaleDateString();
  };

  // Get transaction type color based on type and amount
  // Matches backend determineTransactionType logic
  const getTransactionTypeColor = (type: string, amount: number) => {
    // Hold and release affect withheld balance only - show gray (neutral)
    if (type === 'hold' || type === 'release' || type === 'forfeit') return 'default';
    
    // Credits (affect available balance): deposit, refund, exchange
    if (type === 'deposit' || type === 'refund' || type === 'exchange') return 'success';
    
    // Debits (affect available balance): withdrawal, payment, fee, transfer
    if (type === 'withdrawal' || type === 'payment' || type === 'fee' || type === 'transfer') return 'error';
    
    // Adjustment depends on amount sign
    if (type === 'adjustment') {
      return amount > 0 ? 'success' : 'error';
    }
    
    // Default fallback
    return amount > 0 ? 'success' : amount < 0 ? 'error' : 'default';
  };

  // Get transaction amount display color
  // Matches backend determineTransactionType logic
  const getTransactionAmountColor = (type: string, amount: number) => {
    // Hold and release affect withheld balance only - show gray (neutral)
    if (type === 'hold' || type === 'release' || type === 'forfeit') return 'text.secondary';
    
    // Credits (affect available balance): deposit, refund, exchange
    if (type === 'deposit' || type === 'refund' || type === 'exchange') return 'success.main';
    
    // Debits (affect available balance): withdrawal, payment, fee, transfer
    if (type === 'withdrawal' || type === 'payment' || type === 'fee' || type === 'transfer') return 'error.main';
    
    // Adjustment depends on amount sign
    if (type === 'adjustment') {
      return amount > 0 ? 'success.main' : 'error.main';
    }
    
    // Default fallback
    return amount >= 0 ? 'success.main' : 'error.main';
  };

  // Format transaction amount with appropriate sign
  // Matches backend determineTransactionType logic
  const formatTransactionAmount = (type: string, amount: number, currency: string) => {
    // Hold and release affect withheld balance only - show amount without sign (neutral)
    if (type === 'hold' || type === 'release' || type === 'forfeit') {
      return formatCurrency(Math.abs(amount), currency);
    }
    
    // Credits (affect available balance): deposit, refund, exchange - show as positive
    if (type === 'deposit' || type === 'refund' || type === 'exchange') {
      return '+' + formatCurrency(Math.abs(amount), currency);
    }
    
    // Debits (affect available balance): withdrawal, payment, fee, transfer - show as negative
    if (type === 'withdrawal' || type === 'payment' || type === 'fee' || type === 'transfer') {
      return '-' + formatCurrency(Math.abs(amount), currency);
    }
    
    // Adjustment depends on amount sign
    if (type === 'adjustment') {
      const sign = amount > 0 ? '+' : '-';
      return sign + formatCurrency(Math.abs(amount), currency);
    }
    
    // Default fallback
    const sign = amount >= 0 ? '+' : '';
    return sign + formatCurrency(amount, currency);
  };

  const fetchAccountTransactions = async (limit = 10) => {
    setTransactionsLoading(true);

    try {
      const result = await executeTransactionsQuery({
        accountId: accountId,
        limit,
      });

      const transactionData = result.account_transactions || [];
      setTransactions(transactionData);
    } catch (err) {
      console.error('Error fetching transactions:', err);
    } finally {
      setTransactionsLoading(false);
    }
  };

  const handleViewTransactions = () => {
    setTransactionDialogOpen(true);
    fetchAccountTransactions();
  };

  const handleTopUp = () => {
    setTopUpModalOpen(true);
  };

  const handleWithdraw = () => {
    void manualWithdrawal.resolve(account?.id ?? accountId, () =>
      setWithdrawModalOpen(true)
    );
  };

  const handleTopUpConfirm = async (
    phoneNumber: string,
    amount: string,
    paymentMethod: any
  ): Promise<boolean> => {
    try {
      const route = resolveTopUpRequest(
        paymentMethod,
        phoneNumber,
        amount,
        account.currency,
        account.id
      );

      if (route.endpoint === 'initiate') {
        await initiatePayment(route.body);
      } else {
        // TypeScript now knows route.body is LegacyTopUpBody
        await requestTopUp(route.body);
      }

      setShowTopUpSuccess(true);
      return true;
    } catch (error) {
      console.error('Top up failed:', error);
      return false;
    }
  };

  const handleWithdrawConfirm = async (
    phoneNumber: string,
    amount: string,
    paymentMethod: any,
    pin?: string
  ): Promise<boolean> => {
    try {
      if (isStripeRail) {
        const result = await stripeWithdraw({
          amount: parseFloat(amount),
          currency: account.currency,
          accountId: account.id,
          description: 'Withdrawal',
        });
        if (!result.success) {
          console.error('Stripe withdrawal failed:', result.message);
          return false;
        }
        setShowWithdrawSuccess(true);
        return true;
      }

      await initiatePayment({
        amount: parseFloat(amount),
        currency: account.currency,
        description: 'Withdrawal',
        customerPhone: phoneNumber,
        accountId: account.id,
        transactionType: 'GIVE_CHANGE',
        withdrawalPin: pin,
      });
      setShowWithdrawSuccess(true);
      return true;
    } catch (error) {
      console.error('Withdrawal failed:', error);
      return false;
    }
  };

  // Minimal view for business dashboard
  if (compactView) {
    return (
      <Box>
        <Box
          sx={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            p: 1.5,
            border: '1px solid',
            borderColor: 'divider',
            borderRadius: 1,
            backgroundColor: 'background.paper',
          }}
        >
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
          <Typography variant="body2" color="text.secondary">
            {account.business_location?.name
              ? `${account.business_location.name} - ${account.currency}:`
              : `${account.currency} ${t('accounts.account')}:`}
          </Typography>
          <Typography variant="body2" fontWeight={600}>
            {formatCurrency(account.total_balance, account.currency)}
          </Typography>
          {account.withheld_balance > 0 && (
            <Typography
              variant="caption"
              color="warning.main"
              component="button"
              onClick={handleViewTransactions}
              sx={{
                border: 0,
                background: 'none',
                cursor: 'pointer',
                p: 0,
                textAlign: 'left',
                font: 'inherit',
              }}
            >
              {t(
                'accounts.unavailableForWithdrawal',
                '{{amount}} unavailable for withdrawal · See why',
                {
                  amount: formatCurrency(
                    account.withheld_balance,
                    account.currency
                  ),
                }
              )}
            </Typography>
          )}
        </Box>

        <Box sx={{ display: 'flex', gap: 0.5 }}>
          <Tooltip title={t('accounts.creditAccount')}>
            <IconButton
              onClick={handleTopUp}
              disabled={loading}
              color="primary"
              size="small"
              sx={{ p: 0.5 }}
            >
              <AddIcon fontSize="small" />
            </IconButton>
          </Tooltip>
          {(account.available_balance > 0 ||
              (!isStripeRail && account.withheld_balance > 0)) && (
            <Tooltip title={withdrawTooltip}>
              <span>
                <IconButton
                  onClick={handleWithdraw}
                  disabled={withdrawDisabled || isClientPersona}
                  color="error"
                  size="small"
                  sx={{ p: 0.5 }}
                >
                  <RemoveIcon fontSize="small" />
                </IconButton>
              </span>
            </Tooltip>
          )}
          {isStripeRail && (
            <Tooltip title={stripeAccessLabel}>
              <IconButton
                onClick={handleStripeAccess}
                disabled={loading}
                color="primary"
                size="small"
                sx={{ p: 0.5 }}
              >
                <LaunchIcon fontSize="small" />
              </IconButton>
            </Tooltip>
          )}
        </Box>
      </Box>
        {!isStripeRail ? (
          <PendingWithdrawalsPanel
            items={pendingWithdrawals}
            onResolved={handlePendingResolved}
            compact
          />
        ) : null}
        <Snackbar
          open={!!pendingSnack}
          autoHideDuration={6000}
          onClose={() => setPendingSnack(null)}
          message={pendingSnack}
        />
      </Box>
    );
  }

  return (
    <>
      <Card variant="outlined">
        <CardContent>
          <Box
            display="flex"
            alignItems="flex-start"
            justifyContent="space-between"
            gap={1}
            mb={2}
          >
            <Box flex={1}>
              <Box display="flex" alignItems="center" gap={1} mb={1}>
                <Typography variant="h6" color="primary">
                  {account.business_location?.name
                    ? `${account.business_location.name} - ${account.currency}`
                    : `${account.currency} ${t('accounts.account')}`}
                </Typography>
                {!subscriptionFailed && (
                  <Box
                    component="span"
                    sx={{
                      display: 'inline-block',
                      width: 8,
                      height: 8,
                      borderRadius: '50%',
                      backgroundColor: 'success.main',
                      marginLeft: 1,
                      animation: 'pulse 2s infinite',
                      '@keyframes pulse': {
                        '0%': { opacity: 1 },
                        '50%': { opacity: 0.5 },
                        '100%': { opacity: 1 },
                      },
                    }}
                    title="Real-time updates active"
                  />
                )}
              </Box>
              <Typography variant="h4" color="primary" gutterBottom>
                {formatCurrency(account.total_balance, account.currency)}
              </Typography>
              {account.withheld_balance > 0 ? (
                <Typography
                  component="button"
                  variant="body2"
                  color="warning.main"
                  onClick={handleViewTransactions}
                  sx={{
                    border: 0,
                    background: 'none',
                    cursor: 'pointer',
                    p: 0,
                    textAlign: 'left',
                    font: 'inherit',
                    display: 'block',
                    mb: 1,
                  }}
                >
                  {t(
                    'accounts.unavailableForWithdrawal',
                    '{{amount}} unavailable for withdrawal · See why',
                    {
                      amount: formatCurrency(
                        account.withheld_balance,
                        account.currency
                      ),
                    }
                  )}
                </Typography>
              ) : null}
            </Box>

            <Box sx={{ display: 'flex', gap: 1, alignItems: 'center' }}>
              <Tooltip title={t('accounts.viewTransactions')}>
                <IconButton
                  onClick={handleViewTransactions}
                  disabled={loading}
                  size="small"
                >
                  <VisibilityIcon />
                </IconButton>
              </Tooltip>
              <Tooltip title={t('accounts.creditAccount')}>
                <IconButton
                  onClick={handleTopUp}
                  disabled={loading}
                  color="primary"
                  size="small"
                >
                  <AddIcon />
                </IconButton>
              </Tooltip>
              {(account.available_balance > 0 ||
              (!isStripeRail && account.withheld_balance > 0)) && !isClientPersona && (
                <Tooltip title={withdrawTooltip}>
                  <span>
                    <IconButton
                      onClick={handleWithdraw}
                      disabled={withdrawDisabled}
                      color="error"
                      size="small"
                    >
                      <RemoveIcon />
                    </IconButton>
                  </span>
                </Tooltip>
              )}
            </Box>
          </Box>

          {isStripeRail && (
            <Box sx={{ mt: 1 }}>
              <Button
                size="small"
                variant="outlined"
                startIcon={<LaunchIcon />}
                onClick={handleStripeAccess}
                disabled={loading}
              >
                {stripeAccessLabel}
              </Button>
            </Box>
          )}

          {!isStripeRail ? (
            <PendingWithdrawalsPanel
              items={pendingWithdrawals}
              onResolved={handlePendingResolved}
            />
          ) : null}

          {showTransactions && (
            <Box
              sx={{
                display: 'flex',
                flexDirection: 'column',
                gap: 1,
                width: '100%',
                alignItems: 'flex-end',
              }}
            >
              {/* Removed action buttons from here */}
            </Box>
          )}
        </CardContent>
      </Card>

      {/* Top Up Modal */}
      <TopUpModal
        open={topUpModalOpen}
        onClose={() => setTopUpModalOpen(false)}
        userPhoneNumber={profile?.phone_number || ''}
        currency={account.currency}
        loading={topUpLoading || airtelLoading || mobilePaymentsLoading}
        onConfirm={handleTopUpConfirm}
      />

      {/* Manual withdrawal request (markets without Mobile Money or Stripe payouts) */}
      <ManualWithdrawalRequestDialog
        open={manualWithdrawal.manualOpen}
        accountId={account?.id ?? accountId}
        currency={account?.currency ?? 'XAF'}
        options={manualWithdrawal.options}
        onClose={manualWithdrawal.closeManual}
        onChanged={(message) => {
          setPendingSnack(message);
          void refetch();
          void onRefresh?.();
        }}
      />

      {/* Withdraw Modal */}
      <WithdrawModal
        open={withdrawModalOpen}
        onClose={() => setWithdrawModalOpen(false)}
        userPhoneNumber={account.business_location?.phone || profile?.phone_number || ''}
        currency={account.currency}
        availableBalance={account.available_balance}
        loading={isStripeRail ? stripeWithdrawLoading : mobilePaymentsLoading}
        onConfirm={handleWithdrawConfirm}
        requirePin={withdrawRequirePin}
        mode={isStripeRail ? 'stripe' : 'mobile_money'}
        withdrawalPhoneNote={
          account.business_location
            ? t('accounts.withdrawalPhoneNoteLocation', 'This is the phone number used for withdrawals from this location\'s account.')
            : undefined
        }
      />

      {/* Success Messages */}
      <Snackbar
        open={showTopUpSuccess}
        autoHideDuration={6000}
        onClose={() => setShowTopUpSuccess(false)}
        anchorOrigin={{ vertical: 'top', horizontal: 'center' }}
      >
        <Alert
          onClose={() => setShowTopUpSuccess(false)}
          severity="success"
          sx={{ width: '100%' }}
        >
          {t('accounts.topUpSuccess')}
        </Alert>
      </Snackbar>

      <Snackbar
        open={showWithdrawSuccess}
        autoHideDuration={6000}
        onClose={() => setShowWithdrawSuccess(false)}
        anchorOrigin={{ vertical: 'top', horizontal: 'center' }}
      >
        <Alert
          onClose={() => setShowWithdrawSuccess(false)}
          severity="success"
          sx={{ width: '100%' }}
        >
          {t('accounts.withdrawSuccess')}
        </Alert>
      </Snackbar>

      <Snackbar
        open={!!pendingSnack}
        autoHideDuration={6000}
        onClose={() => setPendingSnack(null)}
        anchorOrigin={{ vertical: 'top', horizontal: 'center' }}
      >
        <Alert
          onClose={() => setPendingSnack(null)}
          severity="info"
          sx={{ width: '100%' }}
        >
          {pendingSnack}
        </Alert>
      </Snackbar>

      {/* Transaction History Dialog */}
      <Dialog
        open={transactionDialogOpen}
        onClose={() => setTransactionDialogOpen(false)}
        maxWidth="md"
        fullWidth
      >
        <DialogTitle>
          <Box display="flex" alignItems="center" gap={1}>
            <HistoryIcon />
            {t('accounts.transactionHistory')}
            <Chip
              label={
                account.business_location?.name
                  ? `${account.business_location.name} - ${account.currency}`
                  : `${account.currency} ${t('accounts.account')}`
              }
              size="small"
              color="primary"
            />
          </Box>
        </DialogTitle>
        <DialogContent>
          <Box sx={{ mb: 3 }}>
            <Typography variant="h6" gutterBottom>
              {t('accounts.balance')}
            </Typography>
            <Box display="flex" justifyContent="space-between" gap={2}>
              <Box>
                <Typography variant="body2" color="text.secondary">
                  {t('accounts.available')}:
                </Typography>
                <Typography variant="h6" color="success.main">
                  {formatCurrency(account.available_balance, account.currency)}
                </Typography>
              </Box>
              <Box>
                <Typography variant="body2" color="text.secondary">
                  {t(
                    'accounts.unavailableShort',
                    'Not ready to withdraw'
                  )}
                  :
                </Typography>
                <Typography variant="h6" color="warning.main">
                  {formatCurrency(account.withheld_balance, account.currency)}
                </Typography>
              </Box>
              <Box>
                <Typography variant="body2" color="text.secondary">
                  {t('accounts.balance')}:
                </Typography>
                <Typography variant="h6" color="primary.main">
                  {formatCurrency(account.total_balance, account.currency)}
                </Typography>
              </Box>
            </Box>
          </Box>

          {transactionsLoading ? (
            <Typography>{t('common.loading')}...</Typography>
          ) : transactions.length === 0 ? (
            <Typography variant="body2" color="text.secondary">
              {t('accounts.noTransactions')}
            </Typography>
          ) : (
            <TableContainer>
              <Table>
                <TableHead>
                  <TableRow>
                    <TableCell>{t('accounts.date')}</TableCell>
                    <TableCell>{t('accounts.type')}</TableCell>
                    <TableCell>{t('accounts.description')}</TableCell>
                    <TableCell align="right">{t('accounts.amount')}</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {transactions.map((transaction) => (
                    <TableRow key={transaction.id}>
                      <TableCell>
                        <Typography variant="body2">
                          {formatDate(transaction.created_at)}
                        </Typography>
                      </TableCell>
                      <TableCell>
                        <Chip
                          label={transaction.transaction_type}
                          size="small"
                          color={getTransactionTypeColor(
                            transaction.transaction_type,
                            transaction.amount
                          )}
                        />
                      </TableCell>
                      <TableCell>
                        <Typography variant="body2">
                          {transaction.memo ||
                            transaction.reference_id ||
                            t('accounts.noDescription')}
                        </Typography>
                      </TableCell>
                      <TableCell align="right">
                        <Typography
                          variant="body2"
                          color={getTransactionAmountColor(
                            transaction.transaction_type,
                            transaction.amount
                          )}
                          fontWeight="medium"
                        >
                          {formatTransactionAmount(
                            transaction.transaction_type,
                            transaction.amount,
                            transaction.account.currency
                          )}
                        </Typography>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
          )}

          <Box sx={{ mt: 2, textAlign: 'center' }}>
            <Button
              onClick={() => fetchAccountTransactions(transactions.length + 10)}
              disabled={transactionsLoading}
              variant="outlined"
              size="small"
            >
              {t('accounts.loadMore')}
            </Button>
          </Box>
        </DialogContent>
      </Dialog>
    </>
  );
};

export default UserAccount;
