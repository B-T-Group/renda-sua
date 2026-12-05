import { AccountBalance } from '@mui/icons-material';
import { Box, Chip, CircularProgress, Stack, Typography } from '@mui/material';
import React from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import {
  isLegacyWalletAccount,
  useUserProfileContext,
} from '../../contexts/UserProfileContext';
import { formatMoney, isFcfaCurrency } from '../../utils/money';

interface UserBalanceSummaryProps {
  compact?: boolean;
  showIcon?: boolean;
  /** Use light colors for use on a dark header */
  inverted?: boolean;
}

const UserBalanceSummary: React.FC<UserBalanceSummaryProps> = ({
  compact = true,
  showIcon = true,
  inverted,
}) => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { accounts, accountsLoading } = useUserProfileContext();

  const handleClick = () => {
    navigate('/profile');
  };

  const legacyAccounts = accounts.filter(isLegacyWalletAccount);
  const accountsWithBalance = legacyAccounts.filter(
    (account) => account.total_balance > 0
  );

  // Show loading state
  if (accountsLoading) {
    return (
      <Box
        onClick={handleClick}
        sx={{
          display: 'flex',
          alignItems: 'center',
          gap: 1,
          cursor: 'pointer',
          '&:hover': {
            opacity: 0.8,
          },
          transition: 'opacity 0.2s ease-in-out',
        }}
      >
        {showIcon && <AccountBalance sx={inverted ? { color: '#ffffff' } : undefined} color={inverted ? undefined : 'primary'} />}
        <CircularProgress size={16} sx={inverted ? { color: '#ffffff' } : undefined} color={inverted ? 'inherit' : 'primary'} />
        <Typography variant="body2" color={inverted ? undefined : 'text.secondary'} sx={inverted ? { color: 'rgba(255,255,255,0.9)' } : undefined}>
          {t('common.loading', 'Loading...')}
        </Typography>
      </Box>
    );
  }

  // Don't show anything if no accounts with balance
  if (accountsWithBalance.length === 0) {
    return null;
  }

  // Format currency helper
  const formatCurrency = (amount: number, currency: string) => {
    if (isFcfaCurrency(currency)) return formatMoney(amount, currency);
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: currency,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(amount);
  };

  if (compact) {
    // Show total balance across all accounts
    const totalBalance = accountsWithBalance.reduce(
      (total, account) => total + account.total_balance,
      0
    );

    // If all accounts have the same currency, show total
    const currencies = [
      ...new Set(accountsWithBalance.map((acc) => acc.currency)),
    ];

    if (currencies.length === 1) {
      return (
        <Box
          onClick={handleClick}
          sx={{
            display: 'flex',
            alignItems: 'center',
            gap: 1,
            cursor: 'pointer',
            '&:hover': {
              opacity: 0.8,
            },
            transition: 'opacity 0.2s ease-in-out',
          }}
        >
          {showIcon && <AccountBalance sx={inverted ? { color: '#ffffff' } : undefined} color={inverted ? undefined : 'primary'} />}
          <Typography variant="body2" fontWeight="medium" sx={inverted ? { color: '#ffffff' } : undefined}>
            {t('accounts.balance', 'Balance')}:{' '}
            {formatCurrency(totalBalance, currencies[0])}
          </Typography>
        </Box>
      );
    } else {
      // Multiple currencies - show each currency separately
      return (
        <Box
          onClick={handleClick}
          sx={{
            display: 'flex',
            alignItems: 'center',
            gap: 1,
            cursor: 'pointer',
            '&:hover': {
              opacity: 0.8,
            },
            transition: 'opacity 0.2s ease-in-out',
          }}
        >
          {showIcon && <AccountBalance sx={inverted ? { color: '#ffffff' } : undefined} color={inverted ? undefined : 'primary'} />}
          <Typography variant="body2" fontWeight="medium" sx={inverted ? { color: '#ffffff' } : undefined}>
            {t('accounts.balance', 'Balance')}:
          </Typography>
          <Stack direction="row" spacing={0.5} sx={{ flexWrap: 'wrap' }}>
            {currencies.map((currency) => {
              const currencyBalance = accountsWithBalance
                .filter((acc) => acc.currency === currency)
                .reduce((total, acc) => total + acc.total_balance, 0);

              return (
                <Chip
                  key={currency}
                  label={formatCurrency(currencyBalance, currency)}
                  size="small"
                  color="primary"
                  variant="outlined"
                  sx={{
                    fontSize: '0.75rem',
                    height: 20,
                    ...(inverted && {
                      color: '#ffffff',
                      borderColor: 'rgba(255,255,255,0.5)',
                      '& .MuiChip-label': { color: '#ffffff' },
                    }),
                  }}
                />
              );
            })}
          </Stack>
        </Box>
      );
    }
  } else {
    // Non-compact view - show each account separately
    return (
      <Box
        onClick={handleClick}
        sx={{
          display: 'flex',
          alignItems: 'center',
          gap: 1,
          cursor: 'pointer',
          '&:hover': {
            opacity: 0.8,
          },
          transition: 'opacity 0.2s ease-in-out',
        }}
        >
          {showIcon && <AccountBalance sx={inverted ? { color: '#ffffff' } : undefined} color={inverted ? undefined : 'primary'} />}
        <Typography variant="body2" fontWeight="medium" sx={inverted ? { color: '#ffffff' } : undefined}>
          {t('accounts.balance', 'Balance')}:
        </Typography>
        <Stack direction="row" spacing={0.5} sx={{ flexWrap: 'wrap' }}>
          {accountsWithBalance.map((account) => (
            <Chip
              key={account.id}
              label={formatCurrency(account.total_balance, account.currency)}
              size="small"
              color="primary"
              variant="outlined"
              sx={{
                fontSize: '0.75rem',
                height: 20,
                ...(inverted && {
                  color: '#ffffff',
                  borderColor: 'rgba(255,255,255,0.5)',
                  '& .MuiChip-label': { color: '#ffffff' },
                }),
              }}
            />
          ))}
        </Stack>
      </Box>
    );
  }
};

export default UserBalanceSummary;
