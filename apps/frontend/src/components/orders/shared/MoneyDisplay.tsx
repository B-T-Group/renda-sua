import { Typography, type TypographyProps } from '@mui/material';
import React from 'react';
import { useTranslation } from 'react-i18next';
import { formatMoney as formatMoneyText, isFcfaCurrency } from '../../../utils/money';
import { Money } from '../../common/Money';

export interface MoneyDisplayProps {
  amount?: number | null;
  currency?: string | null;
  variant?: TypographyProps['variant'];
  color?: TypographyProps['color'];
  fontWeight?: TypographyProps['fontWeight'];
  sx?: TypographyProps['sx'];
  fallback?: string;
}

export function formatMoney(
  amount: number | null | undefined,
  currency: string | null | undefined,
  locale = 'en'
): string {
  if (amount == null || Number.isNaN(amount)) return '—';
  if (isFcfaCurrency(currency)) return formatMoneyText(amount, currency, locale);
  try {
    return new Intl.NumberFormat(locale, {
      style: 'currency',
      currency: currency || 'USD',
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(amount);
  } catch {
    return `${amount.toFixed(2)} ${currency || ''}`.trim();
  }
}

/** Order screens: totals are the large size, line amounts the body size. */
function moneySizeFor(variant: TypographyProps['variant']): 'sm' | 'md' | 'lg' | 'xl' {
  if (variant === 'h4' || variant === 'h3' || variant === 'h2' || variant === 'h1') return 'xl';
  if (variant === 'h5' || variant === 'h6') return 'lg';
  if (variant === 'body2' || variant === 'caption') return 'sm';
  return 'md';
}

export const MoneyDisplay: React.FC<MoneyDisplayProps> = ({
  amount,
  currency,
  variant = 'body1',
  color,
  fontWeight = 600,
  sx,
  fallback = '—',
}) => {
  const { i18n } = useTranslation();
  const text =
    amount == null
      ? fallback
      : formatMoney(amount, currency, i18n.language || 'en');

  if (amount != null && !Number.isNaN(amount)) {
    return (
      <Typography variant={variant} color={color} fontWeight={fontWeight} sx={sx} component="span">
        <Money amount={amount} currency={currency} size={moneySizeFor(variant)} color="inherit" />
      </Typography>
    );
  }

  return (
    <Typography
      variant={variant}
      color={color}
      fontWeight={fontWeight}
      sx={sx}
      component="span"
    >
      {text}
    </Typography>
  );
};

export default MoneyDisplay;
