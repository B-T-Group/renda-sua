import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { Button } from 'react-native-paper';
import { useTheme } from '@/contexts/ThemeContext';
import { splitBusinessActionBar } from '../../utils/businessOrderActionBarLayout';
import { readyButtonColors } from '../../utils/readyAction';

export interface BusinessActionBarItem {
  id: string;
  label: string;
  icon?: string;
  destructive?: boolean;
  primary?: boolean;
  /** ready = gold "Mark ready" button (see utils/readyAction). */
  tone?: 'ready';
  loading?: boolean;
  disabled?: boolean;
}

export interface BusinessOrderActionBarProps {
  actions: BusinessActionBarItem[];
  onActionPress: (actionId: string) => void;
  style?: StyleProp<ViewStyle>;
}

/** Minimum touch target for every action in the bar. */
export const BUSINESS_ACTION_MIN_HEIGHT = 48;

/**
 * Business order actions, stacked so nothing is cramped:
 * - the main action (e.g. Complete preparation) is full width, filled blue (gold for Mark ready), 52px tall;
 * - a single secondary action (e.g. Cancel order) sits under it, full width,
 *   outlined (red when destructive), 48px tall;
 * - any other actions stack below, each full width and outlined, 48px tall.
 * Full-width buttons keep long FR labels ("Terminer la préparation", "Annuler la commande")
 * on one line without truncating.
 */
export function BusinessOrderActionBar({ actions, onActionPress, style }: BusinessOrderActionBarProps) {
  const { colors, spacing, borderRadius } = useTheme();
  const { main, secondary } = splitBusinessActionBar(actions);

  if (actions.length === 0) return null;

  const radius = borderRadius?.md ?? 12;
  const labelStyle = styles.label;

  const renderSecondary = (action: BusinessActionBarItem, inRow: boolean) => (
    <Button
      key={action.id}
      mode="outlined"
      icon={action.icon}
      loading={action.loading}
      disabled={action.disabled || action.loading}
      textColor={action.destructive ? colors.error.main : colors.primary.main}
      onPress={() => onActionPress(action.id)}
      contentStyle={styles.secondaryContent}
      labelStyle={labelStyle}
      style={[
        styles.button,
        { borderRadius: radius },
        action.destructive
          ? { borderColor: colors.error.main }
          : { borderColor: colors.primary.main },
        inRow ? styles.rowItem : styles.fullWidth,
      ]}
      accessibilityRole="button"
    >
      {action.label}
    </Button>
  );

  const mainIsDestructive = !!main?.destructive;
  const mainIsReady = main?.tone === 'ready' && !mainIsDestructive;
  const ready = readyButtonColors(colors);

  return (
    <View style={[styles.container, { gap: spacing.sm }, style]}>
      {main ? (
        <Button
          mode={mainIsDestructive ? 'outlined' : 'contained'}
          icon={main.icon}
          loading={main.loading}
          disabled={main.disabled || main.loading}
          buttonColor={mainIsDestructive ? undefined : mainIsReady ? ready.background : colors.primary.main}
          textColor={
            mainIsDestructive
              ? colors.error.main
              : mainIsReady
                ? ready.text
                : colors.background?.paper ?? '#FFFFFF'
          }
          onPress={() => onActionPress(main.id)}
          contentStyle={styles.mainContent}
          labelStyle={[labelStyle, styles.mainLabel]}
          style={[
            styles.button,
            styles.fullWidth,
            { borderRadius: radius },
            mainIsDestructive ? { borderColor: colors.error.main } : null,
            mainIsReady ? { borderColor: ready.border, borderWidth: 1 } : null,
          ]}
          accessibilityRole="button"
        >
          {main.label}
        </Button>
      ) : null}

      {/* Secondary actions always stack full width so long FR labels never truncate. */}
      {secondary.map((a) => renderSecondary(a, false))}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'column',
    alignItems: 'stretch',
    marginTop: 8,
  },
  button: {
    justifyContent: 'center',
  },
  fullWidth: {
    alignSelf: 'stretch',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'stretch',
  },
  rowItem: {
    flex: 1,
  },
  mainContent: {
    minHeight: 52,
    paddingVertical: 4,
  },
  secondaryContent: {
    minHeight: BUSINESS_ACTION_MIN_HEIGHT,
    paddingVertical: 4,
  },
  label: {
    fontSize: 15,
    textAlign: 'center',
    marginVertical: 6,
  },
  mainLabel: {
    fontSize: 16,
    fontWeight: '700',
  },
});
