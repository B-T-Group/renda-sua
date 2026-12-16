import React from 'react';
import { useTranslation } from 'react-i18next';
import { Button, Dialog, Portal, Text } from 'react-native-paper';
import { useTheme } from '../../contexts/ThemeContext';
import type { LeaveSheetState } from '../../hooks/useLeaveDedicatedStore';
import { spacing } from '../../theme/spacing';

export default function LeaveStoreSheet({
  sheet,
  submitting,
  onClose,
  onConfirm,
}: {
  sheet: LeaveSheetState;
  submitting: boolean;
  onClose: () => void;
  onConfirm: () => void;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const visible = !!sheet;
  const blocked = sheet?.kind === 'blocked';
  const storeName = sheet?.storeName ?? '';
  const slotKeys = sheet?.kind === 'confirm' ? sheet.slotKeys : [];
  const orderNumbers = sheet?.kind === 'blocked' ? sheet.orderNumbers : [];
  const slotLabels = slotKeys.map((k) => t(`dedicatedAgents.slots.${k}`, k)).join(', ');
  const orderList = orderNumbers.join(', ');

  return (
    <Portal>
      <Dialog visible={visible} onDismiss={onClose} testID="leave-store-dialog">
        <Dialog.Title>
          {blocked
            ? t('dedicatedAgents.agent.leaveBlockedTitle', 'Finish your current delivery first')
            : t('dedicatedAgents.agent.leaveConfirmTitle', 'Leave {{store}}?', { store: storeName })}
        </Dialog.Title>
        <Dialog.Content>
          {blocked ? (
            <Text variant="bodyMedium">
              {orderNumbers.length > 1
                ? t(
                    'dedicatedAgents.agent.leaveBlockedBodyMany',
                    "You have orders in progress for this store ({{orderNumbers}}). You can leave after you've delivered them.",
                    { orderNumbers: orderList }
                  )
                : t(
                    'dedicatedAgents.agent.leaveBlockedBody',
                    "You have an order in progress for this store ({{orderNumber}}). You can leave after you've delivered it.",
                    { orderNumber: orderList || '—' }
                  )}
            </Text>
          ) : (
            <>
              <Text variant="bodyMedium">
                {t(
                  'dedicatedAgents.agent.leaveConfirmBody',
                  "You'll stop being a dedicated agent for this store. Scheduled orders still assigned to you will be offered to other agents. You can apply again if the store posts a new opening."
                )}
              </Text>
              {slotKeys.length > 1 ? (
                <Text variant="bodyMedium" style={{ marginTop: spacing.sm }}>
                  {t('dedicatedAgents.agent.leaveConfirmSlots', 'This includes {{slots}}.', {
                    slots: slotLabels,
                  })}
                </Text>
              ) : null}
              <Text variant="bodySmall" style={{ color: colors.text.secondary, marginTop: spacing.sm }}>
                {t(
                  'dedicatedAgents.agent.leaveConfirmHint',
                  'If you only need a short break, use Off today instead.'
                )}
              </Text>
            </>
          )}
        </Dialog.Content>
        <Dialog.Actions>
          {blocked ? (
            <Button testID="leave-store-ok" onPress={onClose}>
              {t('dedicatedAgents.agent.leaveOk', 'OK')}
            </Button>
          ) : (
            <>
              <Button testID="leave-store-stay" onPress={onClose} disabled={submitting}>
                {t('dedicatedAgents.agent.leaveConfirmStay', 'Stay')}
              </Button>
              <Button
                testID="leave-store-confirm"
                textColor={colors.error.main}
                onPress={onConfirm}
                loading={submitting}
                disabled={submitting}
              >
                {t('dedicatedAgents.agent.leaveConfirmCta', 'Leave store')}
              </Button>
            </>
          )}
        </Dialog.Actions>
      </Dialog>
    </Portal>
  );
}
