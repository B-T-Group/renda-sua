import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import dedicatedAgentsService from '../services/dedicatedAgentsService';
import { dedicatedApiError, mapDedicatedError } from '../utils/dedicatedAgentsErrors';

export type LeaveSheetState =
  | { kind: 'confirm'; locationId: string; storeName: string; slotKeys: string[] }
  | { kind: 'blocked'; storeName: string; orderNumbers: string[] }
  | null;

export function parseLeaveOrderNumbers(err: unknown): string[] {
  const { data } = dedicatedApiError(err);
  const raw = data?.orderNumbers;
  if (!Array.isArray(raw)) return [];
  return raw.map((n) => String(n).trim()).filter(Boolean);
}

export function useLeaveDedicatedStore(onLeft: () => void | Promise<void>) {
  const { t } = useTranslation();
  const [sheet, setSheet] = useState<LeaveSheetState>(null);
  const [submitting, setSubmitting] = useState(false);
  const [snack, setSnack] = useState<string | null>(null);

  const openConfirm = useCallback(
    (locationId: string, storeName: string, slotKeys: string[]) => {
      setSheet({ kind: 'confirm', locationId, storeName, slotKeys });
    },
    []
  );

  const close = useCallback(() => {
    if (submitting) return;
    setSheet(null);
  }, [submitting]);

  const confirm = useCallback(async () => {
    if (!sheet || sheet.kind !== 'confirm') return;
    setSubmitting(true);
    try {
      await dedicatedAgentsService.leaveStore(sheet.locationId);
      const storeName = sheet.storeName;
      setSheet(null);
      setSnack(t('dedicatedAgents.agent.leaveSuccess', "You've left {{store}}", { store: storeName }));
      await onLeft();
    } catch (err: unknown) {
      const { code } = dedicatedApiError(err);
      if (code === 'orders_in_progress') {
        setSheet({
          kind: 'blocked',
          storeName: sheet.storeName,
          orderNumbers: parseLeaveOrderNumbers(err),
        });
      } else {
        setSnack(
          code
            ? mapDedicatedError(code, t)
            : t(
                'dedicatedAgents.agent.leaveFailed',
                "Couldn't leave this store. Try again, or contact support if it keeps happening."
              )
        );
      }
    } finally {
      setSubmitting(false);
    }
  }, [onLeft, sheet, t]);

  return { sheet, submitting, snack, setSnack, openConfirm, close, confirm };
}
