import { Text, type StyleProp, type TextStyle } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useTheme } from '@/contexts/ThemeContext';
import { fontFamily } from '@/theme/fonts';
import { moneyParts, splitMoneyTemplate, NBSP } from '@/utils/money';

export type MoneySize = 'sm' | 'md' | 'lg' | 'xl';

const SIZES: Record<MoneySize, { amount: number; unit: number; line: number }> = {
  sm: { amount: 14, unit: 11, line: 18 },
  md: { amount: 16, unit: 12, line: 20 },
  lg: { amount: 22, unit: 14, line: 28 },
  xl: { amount: 28, unit: 16, line: 34 },
};

export type MoneyProps = {
  amount: number | string | null | undefined;
  currency?: string | null;
  size?: MoneySize;
  /** Defaults to primary text. Prices on product cards pass the brand blue. */
  color?: string;
  /** A previous price: muted and struck through. */
  strike?: boolean;
  /** A translated sentence that contains MONEY_SLOT, e.g. "From {{price}}". */
  template?: string;
  numberOfLines?: number;
  style?: StyleProp<TextStyle>;
  testID?: string;
};

/**
 * The Rendasua price: Sora numerals, then a smaller FCFA: `12,000 FCFA` (EN), `12 000 FCFA` (FR).
 * Same layout in English and French. Screen readers get the plain label.
 */
export function Money({
  amount,
  currency,
  size = 'md',
  color,
  strike = false,
  template,
  numberOfLines,
  style,
  testID,
}: MoneyProps) {
  const { colors } = useTheme();
  const { i18n } = useTranslation();
  const parts = moneyParts(amount, currency, i18n.language);
  const s = SIZES[size];
  const tone = strike ? colors.text.muted : color ?? colors.text.primary;
  const around = template ? splitMoneyTemplate(template) : null;
  const sign = parts.negative ? '-' : '';
  const amountStyle: TextStyle = {
    fontFamily: size === 'sm' || size === 'md' ? fontFamily.display : fontFamily.displayBold,
    fontSize: s.amount,
    letterSpacing: -0.2,
    fontVariant: ['tabular-nums'],
  };
  const unitStyle: TextStyle = { fontFamily: fontFamily.semibold, fontSize: s.unit };
  const label = around ? `${around[0]}${parts.text}${around[1]}` : parts.text;

  return (
    <Text
      testID={testID}
      accessibilityLabel={label}
      numberOfLines={numberOfLines}
      style={[
        { color: tone, lineHeight: s.line },
        strike ? { textDecorationLine: 'line-through' } : null,
        style,
      ]}
    >
      {around?.[0] ? <Text style={{ fontFamily: fontFamily.medium, fontSize: s.unit + 1 }}>{around[0]}</Text> : null}
      {parts.unitFirst ? (
        <>
          <Text style={amountStyle}>{`${sign}${parts.unit}`}</Text>
          <Text style={amountStyle}>{parts.amount}</Text>
        </>
      ) : (
        <>
          <Text style={amountStyle}>{`${sign}${parts.amount}`}</Text>
          <Text style={unitStyle}>{`${NBSP}${parts.unit}`}</Text>
        </>
      )}
      {around?.[1] ? <Text style={{ fontFamily: fontFamily.medium, fontSize: s.unit + 1 }}>{around[1]}</Text> : null}
    </Text>
  );
}
