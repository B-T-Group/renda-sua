import { View } from 'react-native';
import { splitBusinessActionBar } from '../../utils/businessOrderActionBarLayout';
import { OrderActionButton } from './OrderActionButton';
import type { BusinessActionBarItem } from './BusinessOrderActionBar';

export interface BusinessOrderInlineActionsProps {
  actions: BusinessActionBarItem[];
  onActionPress: (actionId: string) => void;
  /** Also show the first secondary action (Decline / Cancel). Phones leave it for the details. */
  showSecondary?: boolean;
  testIDPrefix?: string;
}

/**
 * The actions of one order row: the main action only (phones), or the main action plus
 * Decline / Cancel (tablets). Same actions and same dialogs as the full order card.
 */
export function BusinessOrderInlineActions({
  actions,
  onActionPress,
  showSecondary = false,
  testIDPrefix = 'order-row',
}: BusinessOrderInlineActionsProps) {
  const { main, secondary } = splitBusinessActionBar(actions);
  const extra = showSecondary ? secondary[0] : undefined;
  if (!main && !extra) return null;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 8, flexShrink: 1, maxWidth: '100%' }}>
      {extra ? (
        <OrderActionButton
          testID={testIDPrefix + '-secondary-' + extra.id}
          label={extra.label}
          tone={extra.destructive ? 'danger' : 'outline'}
          loading={extra.loading}
          disabled={extra.disabled}
          onPress={() => onActionPress(extra.id)}
        />
      ) : null}
      {main ? (
        <OrderActionButton
          testID={testIDPrefix + '-main-' + main.id}
          label={main.label}
          tone={main.destructive ? 'danger' : main.tone === 'ready' ? 'ready' : 'primary'}
          loading={main.loading}
          disabled={main.disabled}
          onPress={() => onActionPress(main.id)}
        />
      ) : null}
    </View>
  );
}
