import { AccountBalance, History as HistoryIcon } from '@mui/icons-material';
import {
  Box,
  Button,
  Chip,
  CircularProgress,
  Divider,
  Drawer,
  FormControlLabel,
  List,
  ListItem,
  Menu,
  MenuItem,
  Switch,
  Typography,
} from '@mui/material';
import React, { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSnackbar } from 'notistack';
import { useAccountSubscription } from '../../hooks/useAccountSubscription';
import { useAgentAutoWithdrawCommissions } from '../../hooks/useAgentAutoWithdrawCommissions';
import { useGraphQLRequest } from '../../hooks/useGraphQLRequest';
import { useIsStripeRail } from '../../hooks/useIsStripeRail';
import { useMobilePayments } from '../../hooks/useMobilePayments';
import { useStripeWithdraw } from '../../hooks/useStripeWithdraw';
import {
  Account,
  isLegacyWalletAccount,
  useUserProfileContext,
} from '../../contexts/UserProfileContext';
import WithdrawModal from '../business/WithdrawModal';
import ManualWithdrawalRequestDialog, {
  useManualWithdrawalGate,
} from '../wallet/ManualWithdrawalRequestDialog';
import PendingWithdrawalsPanel from './PendingWithdrawalsPanel';
import { formatMoney } from '../../utils/money';

const XAF_CURRENCY = 'XAF';
const TRANSACTIONS_LIMIT = 20;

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
      account { currency }
    }
  }
`;

interface AccountTransaction {
  id: string;
  account_id: string;
  transaction_type: string;
  amount: number;
  memo?: string;
  reference_id?: string;
  created_at: string;
  account: { currency: string };
}

interface MobileBalanceChipProps {
  /** Use light colors for use on a dark header */
  inverted?: boolean;
}

const MobileBalanceChip: React.FC<MobileBalanceChipProps> = ({ inverted }) => {
  const { t } = useTranslation();
  const { enqueueSnackbar } = useSnackbar();
  const {
    accounts,
    accountsLoading,
    profile,
    refetchAccounts,
  } = useUserProfileContext();
  const { initiatePayment, loading: withdrawLoading } = useMobilePayments();
  const { withdraw: stripeWithdraw, loading: stripeWithdrawLoading } =
    useStripeWithdraw();
  const { isStripeRail, stripeReady } = useIsStripeRail();
  /** Mirrors DB `users.user_type_id` after persona switch (see setActivePersona). */
  const agentAutoWithdrawEnabled = profile?.user_type_id === 'agent';
  const {
    autoWithdrawCommissions,
    loading: agentAutoWithdrawLoading,
    setAutoWithdraw: setAgentAutoWithdraw,
  } = useAgentAutoWithdrawCommissions(agentAutoWithdrawEnabled);
  const { execute: executeTransactionsQuery } = useGraphQLRequest<{
    account_transactions: AccountTransaction[];
  }>(GET_ACCOUNT_TRANSACTIONS, { showLoading: false });

  const [anchorEl, setAnchorEl] = useState<null | HTMLElement>(null);
  const [withdrawModalOpen, setWithdrawModalOpen] = useState(false);
  const manualWithdrawal = useManualWithdrawalGate(isStripeRail);
  const [transactionsDrawerOpen, setTransactionsDrawerOpen] = useState(false);
  const [transactions, setTransactions] = useState<AccountTransaction[]>([]);
  const [transactionsLoading, setTransactionsLoading] = useState(false);
  const [liveAccount, setLiveAccount] = useState<{
    id: string;
    currency: string;
    available_balance: number;
    withheld_balance: number;
    total_balance: number;
  } | null>(null);

  // Mobile-money users transact through their legacy XAF wallet. Stripe-enabled
  // users have no XAF wallet, so fall back to their first available legacy
  // wallet (e.g. CAD/USD). Prefer /users/me currency when set.
  const legacyAccounts = accounts.filter(isLegacyWalletAccount);
  const preferredCurrency = profile?.currency?.trim().toUpperCase();
  const preferredAccount = preferredCurrency
    ? legacyAccounts.find((a) => a.currency === preferredCurrency)
    : undefined;
  const xafAccount = legacyAccounts.find(
    (a) => a.currency === XAF_CURRENCY
  );
  const firstStripeWalletAccount: Account | undefined =
    legacyAccounts.find((a) => a.currency !== XAF_CURRENCY) ??
    legacyAccounts[0];
  const walletAccount =
    preferredAccount ??
    (isStripeRail ? firstStripeWalletAccount : xafAccount);
  const displayAccount = liveAccount ?? walletAccount ?? null;
  const walletCurrency =
    walletAccount?.currency ?? preferredCurrency ?? XAF_CURRENCY;
  const pendingWithdrawals = walletAccount?.mobile_payment_transactions ?? [];
  const hasPendingWithdrawals =
    !isStripeRail && pendingWithdrawals.length > 0;

  useAccountSubscription({
    accountId: walletAccount?.id ?? '',
    enabled: !!walletAccount?.id,
    onAccountUpdate: (account) => {
      setLiveAccount({
        id: account.id,
        currency: account.currency,
        available_balance: account.available_balance,
        withheld_balance: account.withheld_balance,
        total_balance: account.total_balance,
      });
    },
  });

  useEffect(() => {
    setLiveAccount(null);
  }, [walletAccount?.id]);

  const formatCurrency = (amount: number, currency: string) =>
    formatMoney(amount, currency);

  const formatBalance = (amount: number) =>
    formatCurrency(amount, walletCurrency);

  const formatDate = (dateString: string) =>
    new Date(dateString).toLocaleString(undefined, {
      dateStyle: 'medium',
      timeStyle: 'short',
    });

  const getTransactionTypeColor = (
    type: string,
    amount: number
  ): 'default' | 'success' | 'error' => {
    if (type === 'hold' || type === 'release' || type === 'forfeit') return 'default';
    if (['deposit', 'refund', 'exchange'].includes(type)) return 'success';
    if (['withdrawal', 'payment', 'fee', 'transfer'].includes(type))
      return 'error';
    if (type === 'adjustment') return amount > 0 ? 'success' : 'error';
    return amount > 0 ? 'success' : amount < 0 ? 'error' : 'default';
  };

  const getTransactionAmountColor = (type: string, amount: number): string => {
    if (type === 'hold' || type === 'release' || type === 'forfeit') return 'text.secondary';
    if (['deposit', 'refund', 'exchange'].includes(type)) return 'success.main';
    if (['withdrawal', 'payment', 'fee', 'transfer'].includes(type))
      return 'error.main';
    if (type === 'adjustment') return amount > 0 ? 'success.main' : 'error.main';
    return amount >= 0 ? 'success.main' : 'error.main';
  };

  const formatTransactionAmount = (
    type: string,
    amount: number,
    currency: string
  ): string => {
    if (type === 'hold' || type === 'release' || type === 'forfeit')
      return formatCurrency(Math.abs(amount), currency);
    if (['deposit', 'refund', 'exchange'].includes(type))
      return '+' + formatCurrency(Math.abs(amount), currency);
    if (['withdrawal', 'payment', 'fee', 'transfer'].includes(type))
      return '-' + formatCurrency(Math.abs(amount), currency);
    if (type === 'adjustment') {
      const sign = amount > 0 ? '+' : '-';
      return sign + formatCurrency(Math.abs(amount), currency);
    }
    const sign = amount >= 0 ? '+' : '';
    return sign + formatCurrency(amount, currency);
  };

  const fetchAccountTransactions = useCallback(
    async (limit = TRANSACTIONS_LIMIT) => {
      if (!walletAccount) return;
      setTransactionsLoading(true);
      try {
        const result = await executeTransactionsQuery({
          accountId: walletAccount.id,
          limit,
        });
        setTransactions(result?.account_transactions ?? []);
      } catch {
        setTransactions([]);
      } finally {
        setTransactionsLoading(false);
      }
    },
    [walletAccount, executeTransactionsQuery]
  );

  const handleOpen = (event: React.MouseEvent<HTMLElement>) => {
    if (accountsLoading) return;
    setAnchorEl(event.currentTarget);
  };

  const handleClose = () => setAnchorEl(null);

  const handleViewTransactions = () => {
    handleClose();
    setTransactionsDrawerOpen(true);
    fetchAccountTransactions();
  };

  const handleTransactionsDrawerClose = () => setTransactionsDrawerOpen(false);

  const handleWithdrawClick = () => {
    handleClose();
    void manualWithdrawal.resolve(walletAccount?.id, () =>
      setWithdrawModalOpen(true)
    );
  };

  const handleWithdrawClose = () => setWithdrawModalOpen(false);

  const handleWithdrawConfirm = async (
    phoneNumber: string,
    amount: string,
    _paymentMethod: string
  ): Promise<boolean> => {
    if (!walletAccount) return false;
    try {
      if (isStripeRail) {
        const result = await stripeWithdraw({
          amount: parseFloat(amount),
          currency: walletAccount.currency,
          accountId: walletAccount.id,
          description: 'Withdrawal',
        });
        if (result.success) {
          enqueueSnackbar(t('accounts.withdrawSuccess'), {
            variant: 'success',
          });
          await refetchAccounts();
          return true;
        }
        if (result.message) {
          enqueueSnackbar(result.message, { variant: 'error' });
        }
        return false;
      }

      const result = await initiatePayment({
        amount: parseFloat(amount),
        currency: walletAccount.currency,
        description: 'Withdrawal',
        customerPhone: phoneNumber,
        accountId: walletAccount.id,
        transactionType: 'GIVE_CHANGE',
      });
      if (result.success) {
        enqueueSnackbar(t('accounts.withdrawSuccess'), { variant: 'success' });
        await refetchAccounts();
        return true;
      }
      return false;
    } catch {
      return false;
    }
  };

  if (!walletAccount && !accountsLoading) return null;

  return (
    <>
      <Button
        onClick={handleOpen}
        disabled={accountsLoading}
        startIcon={
          accountsLoading ? (
            <CircularProgress size={16} color="inherit" />
          ) : (
            <AccountBalance fontSize="small" />
          )
        }
        sx={{
          minHeight: 44,
          minWidth: 44,
          py: 1,
          px: 1.5,
          color: inverted ? '#ffffff' : '#1d1d1f',
          textTransform: 'none',
          fontWeight: 600,
          fontSize: '0.8rem',
          '&:hover': {
            backgroundColor: inverted ? 'rgba(255, 255, 255, 0.08)' : 'rgba(0, 0, 0, 0.04)',
          },
        }}
      >
        {accountsLoading ? (
          <Typography variant="body2" sx={{ color: inverted ? 'rgba(255,255,255,0.8)' : undefined }} color={inverted ? undefined : 'text.secondary'}>
            …
          </Typography>
        ) : (
          <Box component="span" sx={{ whiteSpace: 'nowrap' }}>
            {formatBalance(displayAccount!.available_balance)}
          </Box>
        )}
      </Button>

      <Menu
        anchorEl={anchorEl}
        open={Boolean(anchorEl)}
        onClose={handleClose}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
        transformOrigin={{ vertical: 'top', horizontal: 'right' }}
        PaperProps={{
          sx: {
            mt: 1.5,
            minWidth: 200,
            borderRadius: 2,
            boxShadow: '0 8px 32px rgba(0,0,0,0.12)',
          },
        }}
      >
        <MenuItem onClick={handleViewTransactions} sx={{ py: 1.5 }}>
          {t('accounts.viewTransactions')}
        </MenuItem>
        {displayAccount &&
          (displayAccount.available_balance > 0 ||
            (!isStripeRail && displayAccount.withheld_balance > 0)) && (
          <MenuItem
            onClick={handleWithdrawClick}
            disabled={(isStripeRail && !stripeReady) || hasPendingWithdrawals}
            sx={{ py: 1.5 }}
          >
            {t('accounts.withdraw')}
          </MenuItem>
        )}
        {hasPendingWithdrawals && (
          <Box sx={{ px: 1.5, py: 1, maxWidth: 280 }}>
            <PendingWithdrawalsPanel
              items={pendingWithdrawals}
              compact
              onResolved={(message) => {
                enqueueSnackbar(message, { variant: 'info' });
                void refetchAccounts();
              }}
            />
          </Box>
        )}
        {isStripeRail &&
          !stripeReady &&
          displayAccount &&
          displayAccount.available_balance > 0 && (
            <Typography
              variant="caption"
              color="text.secondary"
              sx={{
                px: 2,
                py: 0.5,
                display: 'block',
                whiteSpace: 'normal',
                maxWidth: 240,
              }}
            >
              {t(
                'accounts.stripePayoutSetupRequired',
                'Set up and activate Stripe payouts to withdraw.'
              )}
            </Typography>
          )}
        {hasPendingWithdrawals && (
          <Typography
            variant="caption"
            color="warning.main"
            sx={{
              px: 2,
              py: 0.5,
              display: 'block',
              whiteSpace: 'normal',
              maxWidth: 240,
            }}
          >
            {t(
              'accounts.pendingWithdrawals.withdrawDisabled',
              'Resolve pending withdrawals before starting a new one.'
            )}
          </Typography>
        )}
        {agentAutoWithdrawEnabled && (
          <>
            <Divider sx={{ my: 0.5 }} />
            {/*
              Use ListItem instead of MenuItem: MenuItem is ButtonBase and steals
              pointer events from the nested Switch so toggles often do nothing.
            */}
            <ListItem
              alignItems="flex-start"
              sx={{
                cursor: 'default',
                flexDirection: 'column',
                py: 1.5,
                whiteSpace: 'normal',
              }}
            >
              <FormControlLabel
                control={
                  <Switch
                    size="small"
                    checked={autoWithdrawCommissions}
                    disabled={agentAutoWithdrawLoading}
                    onChange={async (_, v) => {
                      const ok = await setAgentAutoWithdraw(v);
                      if (!ok) {
                        enqueueSnackbar(
                          t(
                            'agent.autoWithdrawUpdateFailed',
                            'Could not update auto-payout. Try again.'
                          ),
                          { variant: 'error' }
                        );
                      }
                    }}
                  />
                }
                label={
                  <Box component="span">
                    <Typography variant="body2" component="span" display="block">
                      {t(
                        'agent.autoWithdrawCommissions',
                        'Auto-send commissions to my phone'
                      )}
                    </Typography>
                    <Typography
                      variant="caption"
                      color="text.secondary"
                      display="block"
                      sx={{ mt: 0.5 }}
                    >
                      {t(
                        'agent.autoWithdrawCommissionsHint',
                        'When on, delivery fees are sent to your profile phone after each credit. Off by default until you enable this.'
                      )}
                    </Typography>
                  </Box>
                }
                sx={{ m: 0, alignItems: 'flex-start', gap: 1 }}
              />
            </ListItem>
          </>
        )}
      </Menu>

      {walletAccount && (
        <ManualWithdrawalRequestDialog
          open={manualWithdrawal.manualOpen}
          accountId={walletAccount.id}
          currency={walletAccount.currency}
          options={manualWithdrawal.options}
          onClose={manualWithdrawal.closeManual}
          onChanged={(message) => {
            enqueueSnackbar(message, { variant: 'success' });
            void refetchAccounts();
          }}
        />
      )}

      {walletAccount && (
        <WithdrawModal
          open={withdrawModalOpen}
          onClose={handleWithdrawClose}
          onConfirm={handleWithdrawConfirm}
          userPhoneNumber={profile?.phone_number || ''}
          currency={walletAccount.currency}
          availableBalance={
            displayAccount?.available_balance ??
            walletAccount.available_balance
          }
          loading={isStripeRail ? stripeWithdrawLoading : withdrawLoading}
          mode={isStripeRail ? 'stripe' : 'mobile_money'}
        />
      )}

      <Drawer
        anchor="bottom"
        open={transactionsDrawerOpen}
        onClose={handleTransactionsDrawerClose}
        PaperProps={{
          sx: {
            borderTopLeftRadius: 16,
            borderTopRightRadius: 16,
            maxHeight: '85vh',
            touchAction: 'pan-y',
          },
        }}
      >
        <Box sx={{ pt: 1.5, pb: 2, px: 2 }}>
          <Box
            sx={{
              width: 36,
              height: 4,
              borderRadius: 2,
              bgcolor: 'grey.300',
              mx: 'auto',
              mb: 2,
            }}
          />
          <Box
            sx={{
              display: 'flex',
              alignItems: 'center',
              gap: 1,
              mb: 2,
            }}
          >
            <HistoryIcon color="primary" />
            <Typography variant="h6" fontWeight={600}>
              {t('accounts.viewTransactions')}
            </Typography>
            <Chip
              label={`${displayAccount?.currency ?? walletCurrency} ${t('accounts.account')}`}
              size="small"
              color="primary"
              variant="outlined"
            />
          </Box>
          {walletAccount && (
            <Box
              sx={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                py: 1.5,
                px: 2,
                borderRadius: 1,
                bgcolor: 'action.hover',
                mb: 2,
              }}
            >
              <Typography variant="body2" color="text.secondary">
                {t('accounts.availableBalance')}
              </Typography>
              <Typography variant="subtitle1" fontWeight={600} color="success.main">
                {formatBalance(
                  displayAccount?.available_balance ??
                    walletAccount.available_balance
                )}
              </Typography>
            </Box>
          )}
          <Divider sx={{ mb: 1 }} />
          {transactionsLoading ? (
            <Box
              sx={{
                display: 'flex',
                justifyContent: 'center',
                alignItems: 'center',
                py: 4,
                gap: 1,
              }}
            >
              <CircularProgress size={24} />
              <Typography variant="body2" color="text.secondary">
                {t('common.loading')}…
              </Typography>
            </Box>
          ) : transactions.length === 0 ? (
            <Typography
              variant="body2"
              color="text.secondary"
              sx={{ py: 4, textAlign: 'center' }}
            >
              {t('accounts.noTransactions')}
            </Typography>
          ) : (
            <List
              disablePadding
              sx={{
                maxHeight: '55vh',
                overflowY: 'auto',
                WebkitOverflowScrolling: 'touch',
              }}
            >
              {transactions.map((tx) => (
                <ListItem
                  key={tx.id}
                  disablePadding
                  sx={{
                    py: 1.5,
                    minHeight: 56,
                    borderBottom: 1,
                    borderColor: 'divider',
                    flexDirection: 'column',
                    alignItems: 'stretch',
                  }}
                >
                  <Box
                    sx={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      flexWrap: 'wrap',
                      gap: 0.5,
                    }}
                  >
                    <Chip
                      label={tx.transaction_type}
                      size="small"
                      color={getTransactionTypeColor(tx.transaction_type, tx.amount)}
                      sx={{ textTransform: 'capitalize' }}
                    />
                    <Typography
                      variant="body2"
                      sx={{
                        color: getTransactionAmountColor(tx.transaction_type, tx.amount),
                        fontWeight: 600,
                      }}
                    >
                      {formatTransactionAmount(
                        tx.transaction_type,
                        tx.amount,
                        tx.account?.currency ?? walletCurrency
                      )}
                    </Typography>
                  </Box>
                  <Typography variant="caption" color="text.secondary" sx={{ mt: 0.5 }}>
                    {formatDate(tx.created_at)}
                  </Typography>
                  {(tx.memo || tx.reference_id) && (
                    <Typography
                      variant="caption"
                      color="text.secondary"
                      sx={{ mt: 0.25 }}
                      noWrap
                    >
                      {tx.memo || tx.reference_id || t('accounts.noDescription')}
                    </Typography>
                  )}
                </ListItem>
              ))}
            </List>
          )}
        </Box>
      </Drawer>
    </>
  );
};

export default MobileBalanceChip;
