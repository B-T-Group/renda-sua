import { EditOutlined, TableRestaurant } from '@mui/icons-material';
import {
  Alert,
  Button,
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
  showBusinessTableCard,
  tableErrorCopy,
  type OrderTableLike,
} from '../../utils/orderTable';
import { EatInIllustration } from './EatInIllustration';

type Props = {
  order: OrderTableLike & { id: string };
  persona: 'client' | 'business' | 'agent' | string;
  onUpdated?: () => void;
};

/**
 * Eat-in table on order details. Client: read-only "Your table".
 * Business: the table with Assign / Change while the order is open.
 */
export function OrderTableSection({ order, persona, onUpdated }: Props) {
  if (persona === 'client') {
    const table = clientTableLabel(order);
    return table ? <TableCard title="client" table={table} /> : null;
  }
  if (persona !== 'business' || !showBusinessTableCard(order)) return null;
  return <BusinessTableCard order={order} onUpdated={onUpdated} />;
}

function TableCard({
  title,
  table,
  action,
}: {
  title: 'client' | 'business';
  table: string | null;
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
            {table ?? t('orders.eatInTable.none', 'No table yet')}
          </Typography>
        </Stack>
      </Stack>
      {action ? <Stack sx={{ mt: 1.5 }}>{action}</Stack> : null}
    </Paper>
  );
}

function BusinessTableCard({
  order,
  onUpdated,
}: {
  order: OrderTableLike & { id: string };
  onUpdated?: () => void;
}) {
  const { t } = useTranslation();
  const { enqueueSnackbar } = useSnackbar();
  const { assignOrderTable } = useBackendOrders();
  const [open, setOpen] = useState(false);
  const table = order.table_label?.trim() || null;
  const editable = canAssignOrderTable(order);

  const save = async (next: string | null) => {
    await assignOrderTable(order.id, next);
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
        onClose={() => setOpen(false)}
        onSubmit={save}
      />
    </>
  );
}

export function AssignTableDialog({
  open,
  initialTable,
  onClose,
  onSubmit,
}: {
  open: boolean;
  initialTable: string | null;
  onClose: () => void;
  onSubmit: (table: string | null) => Promise<void>;
}) {
  const { t } = useTranslation();
  const [value, setValue] = useState(initialTable ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setValue(initialTable ?? '');
    setError(null);
  }, [open, initialTable]);

  const next = normalizeTableInput(value);
  const unchanged = next === normalizeTableInput(initialTable);

  const submit = async (table: string | null) => {
    setBusy(true);
    setError(null);
    try {
      await onSubmit(table);
    } catch (e: unknown) {
      const copy = tableErrorCopy((e as { code?: string } | null)?.code);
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
              void submit(next);
            }
          }}
          inputProps={{ maxLength: ORDER_TABLE_MAX_LENGTH, 'data-testid': 'assign-table-input' }}
          helperText={t(
            'orders.eatInTable.notifyHint',
            'The customer gets a notification with the table.'
          )}
          disabled={busy}
        />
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
          onClick={() => next && void submit(next)}
          disabled={busy || !next || unchanged}
        >
          {t('orders.eatInTable.save', 'Save')}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
