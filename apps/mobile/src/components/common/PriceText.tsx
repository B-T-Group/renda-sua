import { StyleSheet, View } from 'react-native';
import { useTheme } from '@/contexts/ThemeContext';
import { AppText } from './AppText';
import { Money } from './Money';

type Props = {
  amount: number;
  currency?: string | null;
  compareAt?: number | null;
  size?: 'md' | 'lg';
  /** @deprecated The app language decides; kept so callers still compile. */
  locale?: string;
};

/** Price, optional previous price, and the discount it implies. */
export function PriceText({ amount, currency, compareAt, size = 'md' }: Props) {
  const { colors, spacing } = useTheme();
  const showCompare = compareAt != null && compareAt > amount;
  const discount = showCompare ? Math.round((1 - amount / compareAt) * 100) : 0;

  return (
    <View style={styles.row}>
      <Money amount={amount} currency={currency} size={size === 'lg' ? 'xl' : 'md'} />
      {showCompare ? (
        <Money amount={compareAt} currency={currency} size="sm" strike style={{ marginLeft: spacing.xs }} />
      ) : null}
      {discount > 0 ? (
        <AppText role="label" style={{ marginLeft: spacing.xs, color: colors.success.main }}>
          {`-${discount}%`}
        </AppText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'baseline', flexWrap: 'wrap' },
});
