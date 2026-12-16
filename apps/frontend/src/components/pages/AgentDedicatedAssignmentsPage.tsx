import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  CircularProgress,
  Container,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Stack,
  Typography,
} from '@mui/material';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSnackbar } from 'notistack';
import { useDedicatedAgents } from '../../hooks/useDedicatedAgents';
import type { MyDedicatedAssignment, SlotKey } from '../../types/dedicatedAgents';
import { extractDedicatedAgentsError, mapDedicatedAgentsErrorCode } from '../../utils/dedicatedAgentsErrors';

const SLOT_ORDER: SlotKey[] = ['morning', 'afternoon', 'evening'];

interface StoreGroup {
  locationId: string;
  storeName: string;
  assignments: MyDedicatedAssignment[];
}

function groupStores(assignments: MyDedicatedAssignment[]): StoreGroup[] {
  const map = new Map<string, StoreGroup>();
  for (const a of assignments) {
    if ((a.status as string) === 'removed') continue;
    const row = map.get(a.locationId) ?? { locationId: a.locationId, storeName: a.storeName, assignments: [] };
    row.assignments.push(a);
    map.set(a.locationId, row);
  }
  return [...map.values()]
    .map((s) => ({
      ...s,
      assignments: [...s.assignments].sort(
        (x, y) => SLOT_ORDER.indexOf(x.slotKey) - SLOT_ORDER.indexOf(y.slotKey)
      ),
    }))
    .sort((x, y) => x.storeName.localeCompare(y.storeName));
}

type Sheet =
  | { kind: 'confirm'; locationId: string; storeName: string; slotKeys: string[] }
  | { kind: 'blocked'; storeName: string; orderNumbers: string[] }
  | null;

const AgentDedicatedAssignmentsPage: React.FC = () => {
  const { t } = useTranslation();
  const { enqueueSnackbar } = useSnackbar();
  const { getMyAssignments, leaveStore } = useDedicatedAgents();
  const [assignments, setAssignments] = useState<MyDedicatedAssignment[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [sheet, setSheet] = useState<Sheet>(null);
  const [submitting, setSubmitting] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    try {
      const res = await getMyAssignments();
      setAssignments(res.assignments ?? []);
    } catch {
      setError(t('dedicatedAgents.generic', 'Something went wrong'));
    } finally {
      setLoading(false);
    }
  }, [getMyAssignments, t]);

  useEffect(() => {
    void load();
  }, [load]);

  const stores = useMemo(() => groupStores(assignments), [assignments]);

  const confirmLeave = async () => {
    if (!sheet || sheet.kind !== 'confirm') return;
    setSubmitting(true);
    try {
      await leaveStore(sheet.locationId);
      const store = sheet.storeName;
      setSheet(null);
      enqueueSnackbar(t('dedicatedAgents.agent.leaveSuccess', "You've left {{store}}", { store }), {
        variant: 'success',
      });
      await load();
    } catch (err: unknown) {
      const extracted = extractDedicatedAgentsError(err);
      if (extracted.code === 'orders_in_progress') {
        setSheet({ kind: 'blocked', storeName: sheet.storeName, orderNumbers: extracted.orderNumbers ?? [] });
      } else {
        const key = extracted.code
          ? mapDedicatedAgentsErrorCode(extracted.code)
          : 'dedicatedAgents.agent.leaveFailed';
        enqueueSnackbar(
          t(
            key,
            "Couldn't leave this store. Try again, or contact support if it keeps happening."
          ),
          { variant: 'error' }
        );
      }
    } finally {
      setSubmitting(false);
    }
  };

  const blocked = sheet?.kind === 'blocked';
  const orderList = sheet?.kind === 'blocked' ? sheet.orderNumbers.join(', ') : '';
  const slotLabels =
    sheet?.kind === 'confirm'
      ? sheet.slotKeys.map((k) => t(`dedicatedAgents.slots.${k}`, k)).join(', ')
      : '';

  return (
    <Container maxWidth="md" sx={{ py: 3 }} data-testid="agent-my-stores-page">
      <Typography variant="h5" fontWeight={700} sx={{ mb: 2 }}>
        {t('dedicatedAgents.agent.myStores', 'My stores')}
      </Typography>

      {loading ? (
        <Box sx={{ display: 'flex', justifyContent: 'center', py: 6 }}>
          <CircularProgress />
        </Box>
      ) : error ? (
        <Alert
          severity="error"
          action={
            <Button color="inherit" size="small" onClick={() => { setLoading(true); void load(); }}>
              {t('dedicatedAgents.retry', 'Retry')}
            </Button>
          }
        >
          {error}
        </Alert>
      ) : stores.length === 0 ? (
        <Typography color="text.secondary">{t('dedicatedAgents.agent.stores.empty', 'No stores yet')}</Typography>
      ) : (
        <Stack spacing={2}>
          {stores.map((store) => (
            <Card key={store.locationId} variant="outlined" data-testid={`my-store-${store.locationId}`}>
              <CardContent>
                <Stack direction="row" alignItems="center" spacing={1} sx={{ mb: 1 }}>
                  <Typography variant="h6" fontWeight={600} sx={{ flex: 1 }}>
                    {store.storeName}
                  </Typography>
                  <Button
                    data-testid={`leave-store-${store.locationId}`}
                    color="error"
                    onClick={() =>
                      setSheet({
                        kind: 'confirm',
                        locationId: store.locationId,
                        storeName: store.storeName,
                        slotKeys: store.assignments.map((a) => a.slotKey),
                      })
                    }
                  >
                    {t('dedicatedAgents.agent.leaveStore', 'Leave this store')}
                  </Button>
                </Stack>
                <Stack spacing={1}>
                  {store.assignments.map((a) => (
                    <Stack key={a.assignmentId} direction="row" spacing={1} alignItems="center" flexWrap="wrap">
                      <Typography variant="body2">
                        {t(`dedicatedAgents.slots.${a.slotKey}`, a.slotKey)} {a.startTime}–{a.endTime}
                      </Typography>
                      {a.status === 'active' && !a.offToday ? (
                        <Chip size="small" label={t('dedicatedAgents.chips.status.active', 'Active')} color="success" variant="outlined" />
                      ) : null}
                      {a.status === 'paused' ? (
                        <Chip size="small" label={t('dedicatedAgents.agent.pausedByStore', 'Paused by the store')} />
                      ) : null}
                      {a.offToday ? (
                        <Chip size="small" label={t('dedicatedAgents.agent.offToday', 'Off today')} />
                      ) : null}
                      <Typography variant="body2" color="text.secondary">
                        {t('dedicatedAgents.load', '{{active}}/{{max}} orders', {
                          active: a.activeOrders,
                          max: a.maxActiveOrders,
                        })}
                      </Typography>
                    </Stack>
                  ))}
                </Stack>
              </CardContent>
            </Card>
          ))}
        </Stack>
      )}

      <Dialog
        open={!!sheet}
        onClose={() => !submitting && setSheet(null)}
        data-testid="leave-store-dialog"
      >
        <DialogTitle>
          {blocked
            ? t('dedicatedAgents.agent.leaveBlockedTitle', 'Finish your current delivery first')
            : t('dedicatedAgents.agent.leaveConfirmTitle', 'Leave {{store}}?', { store: sheet?.storeName ?? '' })}
        </DialogTitle>
        <DialogContent>
          {blocked ? (
            <Typography>
              {sheet && sheet.kind === 'blocked' && sheet.orderNumbers.length > 1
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
            </Typography>
          ) : (
            <>
              <Typography>
                {t(
                  'dedicatedAgents.agent.leaveConfirmBody',
                  "You'll stop being a dedicated agent for this store. Scheduled orders still assigned to you will be offered to other agents. You can apply again if the store posts a new opening."
                )}
              </Typography>
              {sheet?.kind === 'confirm' && sheet.slotKeys.length > 1 ? (
                <Typography sx={{ mt: 1 }}>
                  {t('dedicatedAgents.agent.leaveConfirmSlots', 'This includes {{slots}}.', { slots: slotLabels })}
                </Typography>
              ) : null}
              <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
                {t(
                  'dedicatedAgents.agent.leaveConfirmHint',
                  'If you only need a short break, use Off today instead.'
                )}
              </Typography>
            </>
          )}
        </DialogContent>
        <DialogActions>
          {blocked ? (
            <Button onClick={() => setSheet(null)}>{t('dedicatedAgents.agent.leaveOk', 'OK')}</Button>
          ) : (
            <>
              <Button onClick={() => setSheet(null)} disabled={submitting}>
                {t('dedicatedAgents.agent.leaveConfirmStay', 'Stay')}
              </Button>
              <Button color="error" variant="contained" onClick={() => void confirmLeave()} disabled={submitting}>
                {t('dedicatedAgents.agent.leaveConfirmCta', 'Leave store')}
              </Button>
            </>
          )}
        </DialogActions>
      </Dialog>
    </Container>
  );
};

export default AgentDedicatedAssignmentsPage;
