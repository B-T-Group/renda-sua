import { EditOutlined, Restaurant, TableRestaurant } from '@mui/icons-material';
import {
  Alert,
  Box,
  Button,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Paper,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import { useSnackbar } from 'notistack';
import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useBackendOrders } from '../../hooks/useBackendOrders';
import {
  ORDER_TABLE_MAX_LENGTH,
  canAssignOrderTable,
  clientTableLabel,
  normalizeTableInput,
  clientTableState,
  isEatInOrder,
  showBusinessTableCard,
  tableCore,
  tableErrorCopy,
  type ClientTableState,
  type OrderTableLike,
} from '../../utils/orderTable';
import { readyAtCopy, type ReadyAtSource } from '../../utils/readyAt';
import {
  locationTableErrorCopy,
  resolveTablePick,
  type TablePick,
} from '../../utils/locationTables';
import {
  locationTablesApi,
  locationTablesCache,
  useLocationTables,
} from '../../hooks/useLocationTables';
import { LocationTablePicker } from '../business/tables/LocationTablePicker';
import { brandTokens } from '../../theme/brandTokens';
import { EatInIllustration } from './EatInIllustration';

type TableOrder = OrderTableLike &
  ReadyAtSource & {
    id: string;
    business_location_id?: string | null;
    table_id?: string | null;
    business?: { name?: string | null } | null;
    business_location?: { name?: string | null } | null;
  };

type Props = {
  order: TableOrder;
  persona: 'client' | 'business' | 'agent' | string;
  onUpdated?: () => void;
};

/**
 * Eat-in on order details. Client: "Eat in" chip, ready time and the table
 * (or when it comes). Business: "Eat in · Table 5" with Assign / Change.
 */
export function OrderTableSection({ order, persona, onUpdated }: Props) {
  if (persona === 'client') {
    const state = clientTableState(order);
    if (!isEatInOrder(order) || !state) return null;
    return <ClientEatInCard order={order} state={state} />;
  }
  if (persona !== 'business' || !showBusinessTableCard(order)) return null;
  return <BusinessTableCard order={order} onUpdated={onUpdated} />;
}

/** Gold "Eat in" pill (optionally with the table). */
export function EatInChip({ table }: { table?: string | null }) {
  const { t } = useTranslation();
  return (
    <Box
      data-testid="eat-in-chip"
      component="span"
      sx={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 0.5,
        px: 1.25,
        py: 0.25,
        borderRadius: 999,
        bgcolor: brandTokens.accent.tint,
        border: `1px solid ${brandTokens.accent.main}`,
        color: brandTokens.accent.text,
        fontWeight: 700,
        fontSize: 13,
      }}
    >
      <Restaurant sx={{ fontSize: 16 }} />
      {table
        ? t('orders.eatIn.chipWithTable', 'Eat in · Table {{table}}', { table: tableCore(table) })
        : t('orders.eatIn.eatIn', 'Eat in')}
    </Box>
  );
}

function ClientEatInCard({ order, state }: { order: TableOrder; state: ClientTableState }) {
  const { t, i18n } = useTranslation();
  const table = clientTableLabel(order);
  const readyAt = readyAtCopy(order, i18n.language || 'en');
  const business = (order.business?.name || order.business_location?.name || '').trim();
  const assigned = state === 'assigned' && table;
  const core = table ? tableCore(table) : '';
  return (
    <Paper
      variant="outlined"
      data-testid="order-table-card"
      sx={{ mb: 2, p: 2, borderRadius: 2 }}
    >
      <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
        <EatInChip />
        {readyAt ? (
          <Typography data-testid="order-ready-at" variant="subtitle2" fontWeight={700}>
            {readyAt.kind === 'at'
              ? t('orders.cookedFood.readyAtAbout', 'Ready at about {{time}}', { time: readyAt.time })
              : t('orders.cookedFood.readyAfterPay', 'Ready about {{m}} min after you pay', {
                  m: readyAt.minutes,
                })}
          </Typography>
        ) : null}
      </Stack>
      {assigned ? (
        <Box
          sx={{
            mt: 1.5,
            p: 2,
            borderRadius: 2,
            bgcolor: 'primary.main',
            color: 'primary.contrastText',
          }}
        >
          <Stack direction="row" spacing={2} alignItems="center">
            <Box
              sx={{
                width: 52,
                height: 52,
                borderRadius: '14px',
                bgcolor: brandTokens.accent.main,
                color: brandTokens.accent.contrastText,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              <TableRestaurant />
            </Box>
            <Box sx={{ minWidth: 0 }}>
              <Typography variant="overline" sx={{ opacity: 0.85, lineHeight: 1.4 }}>
                {t('orders.eatInTable.clientTitle', 'Your table')}
              </Typography>
              <Typography
                data-testid="order-table-value"
                variant="h4"
                fontWeight={800}
                sx={{ wordBreak: 'break-word', lineHeight: 1.1 }}
              >
                {t('orders.eatInTable.tableName', 'Table {{table}}', { table: core })}
              </Typography>
            </Box>
          </Stack>
          {order.current_status !== 'complete' ? (
            <Typography variant="body2" sx={{ mt: 1.5 }}>
              {business
                ? t(
                    'orders.eatInTable.arrivalHint',
                    'When you arrive at {{business}}, sit at Table {{table}}. Show this screen if anyone asks.',
                    { business, table: core }
                  )
                : t(
                    'orders.eatInTable.arrivalHintNoName',
                    'When you arrive, sit at Table {{table}}. Show this screen if anyone asks.',
                    { table: core }
                  )}
            </Typography>
          ) : null}
        </Box>
      ) : (
        <Stack
          direction="row"
          spacing={2}
          alignItems="center"
          sx={{ mt: 1.5, p: 2, borderRadius: 2, border: '1.5px dashed', borderColor: 'divider' }}
        >
          <TableRestaurant color="action" />
          <Box>
            <Typography variant="caption" color="text.secondary" fontWeight={700}>
              {t('orders.eatInTable.clientTitle', 'Your table')}
            </Typography>
            <Typography data-testid="order-table-value" variant="subtitle1" fontWeight={700}>
              {t('orders.eatInTable.notAssigned', 'Not assigned yet')}
            </Typography>
            <Typography variant="body2" color="text.secondary">
              {state === 'awaiting_confirm'
                ? t(
                    'orders.eatInTable.assignedOnConfirm',
                    'Your table will be assigned when the restaurant confirms.'
                  )
                : t(
                    'orders.eatInTable.atArrival',
                    'The restaurant will show you a table when you arrive.'
                  )}
            </Typography>
          </Box>
        </Stack>
      )}
    </Paper>
  );
}

function TableCard({
  title,
  table,
  hint,
  action,
}: {
  title: 'client' | 'business';
  table: string | null;
  hint?: string | null;
  action?: React.ReactNode;
}) {
  const { t } = useTranslation();
  return (
    <Paper
      variant="outlined"
      data-testid="order-table-card"
      sx={{ mb: 2, p: 2, borderLeft: 4, borderLeftColor: 'primary.main' }}
    >
      <Stack direction="row" spacing={2} alignItems="center">
        <EatInIllustration size={48} />
        <Stack sx={{ flex: 1, minWidth: 0 }}>
          <Typography variant="overline" color="text.secondary" lineHeight={1.4}>
            {title === 'client'
              ? t('orders.eatInTable.clientTitle', 'Your table')
              : t('orders.eatInTable.title', 'Table')}
          </Typography>
          <Typography
            data-testid="order-table-value"
            variant={table ? 'h5' : 'body1'}
            fontWeight={table ? 700 : 400}
            color={table ? 'text.primary' : 'text.secondary'}
            sx={{ wordBreak: 'break-word' }}
          >
            {table
              ? t('orders.eatInTable.tableName', 'Table {{table}}', { table: tableCore(table) })
              : t('orders.eatInTable.none', 'No table yet')}
          </Typography>
        </Stack>
        {title === 'business' ? <EatInChip /> : null}
      </Stack>
      {hint ? (
        <Typography variant="body2" color="text.secondary" sx={{ mt: 1.5 }}>
          {hint}
        </Typography>
      ) : null}
      {action ? <Stack sx={{ mt: 1.5 }}>{action}</Stack> : null}
    </Paper>
  );
}

function BusinessTableCard({
  order,
  onUpdated,
}: {
  order: OrderTableLike & { id: string; business_location_id?: string | null; table_id?: string | null };
  onUpdated?: () => void;
}) {
  const { t } = useTranslation();
  const { enqueueSnackbar } = useSnackbar();
  const { assignOrderTable } = useBackendOrders();
  const [open, setOpen] = useState(false);
  const table = order.table_label?.trim() || null;
  const editable = canAssignOrderTable(order);
  const kitchenHasIt = ['confirmed', 'preparing'].includes(order.current_status ?? '');
  const hint = !kitchenHasIt
    ? null
    : table
      ? t('orders.eatInTable.serveHint', 'Serve it at Table {{table}}, then mark it ready.', {
          table: tableCore(table),
        })
      : t('orders.eatInTable.addHint', 'Add the table so the customer knows where to sit.');

  const save = async (next: string | null, tableId: string | null = null) => {
    await assignOrderTable(order.id, next, tableId);
    setOpen(false);
    enqueueSnackbar(
      next
        ? t('orders.eatInTable.saved', 'Table saved. The customer was told.')
        : t('orders.eatInTable.removed', 'Table removed.'),
      { variant: 'success' }
    );
    onUpdated?.();
  };

  return (
    <>
      <TableCard
        title="business"
        table={table}
        hint={hint}
        action={
          editable ? (
            <Button
              data-testid="order-table-edit"
              variant={table ? 'outlined' : 'contained'}
              startIcon={table ? <EditOutlined /> : <TableRestaurant />}
              onClick={() => setOpen(true)}
              sx={{ alignSelf: 'flex-start', minHeight: 44 }}
            >
              {table
                ? t('orders.eatInTable.change', 'Change table')
                : t('orders.eatInTable.assign', 'Assign table')}
            </Button>
          ) : null
        }
      />
      <AssignTableDialog
        open={open}
        initialTable={table}
        initialTableId={order.table_id ?? null}
        locationId={order.business_location_id ?? null}
        orderId={order.id}
        onClose={() => setOpen(false)}
        onSubmit={save}
      />
    </>
  );
}

export function AssignTableDialog({
  open,
  initialTable,
  initialTableId = null,
  locationId = null,
  orderId = null,
  onClose,
  onSubmit,
}: {
  open: boolean;
  initialTable: string | null;
  initialTableId?: string | null;
  /** The order's location: its tables load when the dialog opens. */
  locationId?: string | null;
  /** Busy marks ignore this order. */
  orderId?: string | null;
  onClose: () => void;
  onSubmit: (table: string | null, tableId?: string | null) => Promise<void>;
}) {
  const { t } = useTranslation();
  const [value, setValue] = useState(initialTable ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pick, setPick] = useState<TablePick>(null);
  const [adding, setAdding] = useState(false);
  const { tables, loading } = useLocationTables(locationId, open);
  const hasTables = (tables?.length ?? 0) > 0;

  useEffect(() => {
    if (!open) return;
    setValue(initialTable ?? '');
    setError(null);
    const current = (tables ?? []).find((tb) => tb.id === initialTableId);
    setPick(current ? { kind: 'table', table: current } : initialTable ? { kind: 'other', text: initialTable } : null);
    // Only when the dialog opens, the order's table changes or tables arrive.
  }, [open, initialTable, initialTableId, hasTables]);

  const resolved = hasTables ? resolveTablePick(pick, '', tables ?? []) : resolveTablePick(null, value, []);
  const next = resolved?.label ?? null;
  const nextId = resolved?.tableId ?? null;
  const unchanged =
    next === normalizeTableInput(initialTable) && (!hasTables || nextId === (initialTableId ?? null));

  const addToTables = async (name: string) => {
    if (!locationId) return;
    setAdding(true);
    setError(null);
    try {
      const created = await locationTablesApi.create(locationId, { name: name.trim() });
      locationTablesCache.update(locationId, (list) => [...list, { ...created, active_orders: [] }]);
      setPick({ kind: 'table', table: created });
    } catch (e: unknown) {
      const copy = locationTableErrorCopy((e as { code?: string })?.code);
      setError(copy ? t(copy.key, copy.fallback) : t('business.tables.saveFailed', 'Could not save. Try again.'));
    } finally {
      setAdding(false);
    }
  };

  const submit = async (table: string | null, tableId: string | null = null) => {
    setBusy(true);
    setError(null);
    try {
      await onSubmit(table, tableId);
    } catch (e: unknown) {
      const code = (e as { code?: string } | null)?.code;
      const copy = tableErrorCopy(code) ?? locationTableErrorCopy(code);
      setError(
        copy
          ? t(copy.key, copy.fallback)
          : t('orders.eatInTable.saveFailed', 'Could not save the table. Try again.')
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onClose={busy ? undefined : onClose} maxWidth="xs" fullWidth>
      <DialogTitle>{t('orders.eatInTable.sheetTitle', 'Which table?')}</DialogTitle>
      <DialogContent>
        {loading && tables == null ? (
          <Stack alignItems="center" sx={{ py: 2 }}>
            <CircularProgress size={24} />
          </Stack>
        ) : hasTables ? (
          <Box sx={{ pt: 1 }}>
            <LocationTablePicker
              tables={tables ?? []}
              value={pick}
              onChange={setPick}
              disabled={busy}
              currentOrderId={orderId}
              onAddToTables={addToTables}
              addingToTables={adding}
            />
            <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1 }}>
              {t('orders.eatInTable.notifyHint', 'The customer gets a notification with the table.')}
            </Typography>
          </Box>
        ) : (
        <TextField
          autoFocus
          fullWidth
          margin="dense"
          label={t('orders.eatInTable.inputLabel', 'Table')}
          placeholder={t('orders.eatInTable.placeholder', 'e.g. 4 or Terrace')}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && next && !unchanged && !busy) {
              e.preventDefault();
              void submit(next, nextId);
            }
          }}
          inputProps={{ maxLength: ORDER_TABLE_MAX_LENGTH, 'data-testid': 'assign-table-input' }}
          helperText={t(
            'orders.eatInTable.notifyHint',
            'The customer gets a notification with the table.'
          )}
          disabled={busy}
        />
        )}
        {error ? (
          <Alert severity="error" sx={{ mt: 1 }}>
            {error}
          </Alert>
        ) : null}
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2 }}>
        {initialTable ? (
          <Button
            color="error"
            onClick={() => void submit(null)}
            disabled={busy}
            sx={{ mr: 'auto' }}
          >
            {t('orders.eatInTable.remove', 'Remove')}
          </Button>
        ) : null}
        <Button onClick={onClose} disabled={busy}>
          {t('common.cancel', 'Cancel')}
        </Button>
        <Button
          variant="contained"
          data-testid="assign-table-save"
          onClick={() => next && void submit(next, nextId)}
          disabled={busy || !next || unchanged}
        >
          {t('orders.eatInTable.save', 'Save')}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
