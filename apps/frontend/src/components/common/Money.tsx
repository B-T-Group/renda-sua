import { Box, type SxProps, type Theme } from '@mui/material';
import React from 'react';
import { useTranslation } from 'react-i18next';
import { NBSP, moneyParts, splitMoneyTemplate } from '../../utils/money';

export type MoneySize = 'sm' | 'md' | 'lg' | 'xl';

const SIZES: Record<MoneySize, { amount: string; unit: string }> = {
  sm: { amount: '0.875rem', unit: '0.6875rem' },
  md: { amount: '1rem', unit: '0.75rem' },
  lg: { amount: '1.375rem', unit: '0.875rem' },
  xl: { amount: '1.75rem', unit: '1rem' },
};

const SORA = '"Sora Variable", Sora, "Inter Variable", Inter, sans-serif';

export interface MoneyProps {
  amount: number | string | null | undefined;
  currency?: string | null;
  size?: MoneySize;
  /** CSS colour or theme path such as `primary.main`. Defaults to primary text. */
  color?: string;
  /** A previous price: muted and struck through. */
  strike?: boolean;
  /** A translated sentence that contains MONEY_SLOT, e.g. "From {{price}}". */
  template?: string;
  sx?: SxProps<Theme>;
  'data-testid'?: string;
}

/**
 * The Rendasua price: Sora numerals, then a smaller FCFA. `12 000 FCFA`.
 * Same layout in English and French. Screen readers get the plain label.
 */
export const Money: React.FC<MoneyProps> = ({
  amount,
  currency,
  size = 'md',
  color,
  strike = false,
  template,
  sx,
  'data-testid': testId,
}) => {
  const { i18n } = useTranslation();
  const parts = moneyParts(amount, currency, i18n.language);
  const s = SIZES[size];
  const around = template ? splitMoneyTemplate(template) : null;
  const sign = parts.negative ? '-' : '';
  const amountSx = {
    fontFamily: SORA,
    fontSize: s.amount,
    fontWeight: size === 'sm' || size === 'md' ? 600 : 700,
    letterSpacing: '-0.01em',
    fontVariantNumeric: 'tabular-nums',
  } as const;
  const unitSx = { fontSize: s.unit, fontWeight: 600 } as const;
  const label = around ? `${around[0]}${parts.text}${around[1]}` : parts.text;

  return (
    <Box
      component="span"
      data-testid={testId}
      aria-label={label}
      title={label}
      sx={[
        {
          color: strike ? 'text.secondary' : color ?? 'text.primary',
          textDecoration: strike ? 'line-through' : 'none',
          whiteSpace: 'nowrap',
          lineHeight: 1.25,
        },
        ...(Array.isArray(sx) ? sx : [sx]),
      ]}
    >
      {around?.[0] ? (
        <Box component="span" aria-hidden sx={{ fontSize: s.unit, fontWeight: 500 }}>
          {around[0]}
        </Box>
      ) : null}
      {parts.unitFirst ? (
        <Box component="span" aria-hidden sx={amountSx}>
          {`${sign}${parts.unit}${parts.amount}`}
        </Box>
      ) : (
        <>
          <Box component="span" aria-hidden sx={amountSx}>
            {`${sign}${parts.amount}`}
          </Box>
          <Box component="span" aria-hidden sx={unitSx}>
            {`${NBSP}${parts.unit}`}
          </Box>
        </>
      )}
      {around?.[1] ? (
        <Box component="span" aria-hidden sx={{ fontSize: s.unit, fontWeight: 500 }}>
          {around[1]}
        </Box>
      ) : null}
    </Box>
  );
};

export default Money;
