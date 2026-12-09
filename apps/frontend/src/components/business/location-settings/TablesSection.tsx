import {
  Add as AddIcon,
  ArrowDownward,
  ArrowUpward,
  EditOutlined,
  TableRestaurant,
} from '@mui/icons-material';
import {
  Alert,
  Autocomplete,
  Box,
  Button,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  Paper,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import { useSnackbar } from 'notistack';
import React, { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useGraphQLRequest } from '../../../hooks/useGraphQLRequest';
import {
  locationTablesApi,
  locationTablesCache,
  useLocationTables,
} from '../../../hooks/useLocationTables';
import { brandTokens } from '../../../theme/brandTokens';
import type { LocationTable } from '../../../types/locationTables';
import {
  TABLE_NAME_MAX_LENGTH,
  TABLE_SEATS_MAX,
  TABLE_ZONE_MAX_LENGTH,
  bulkPreviewText,
  busyOrderNumber,
  checkBulk,
  locationTableErrorCopy,
  moveTable,
  parseWholeNumber,
  tableZones,
} from '../../../utils/locationTables';

/** Cooked food sold here? One row is enough (idx_business_inventory_location). */
const COOKED_FOOD_AT_LOCATION = `
  query LocationSellsCookedFood($locationId: uuid!) {
    business_inventory(
      where: { business_location_id: { _eq: $locationId }, item: { is_cooked_food: { _eq: true } } }
      limit: 1
    ) {
      id
    }
  }
`;

type Draft = { id: string | null; name: string; zone: string; seats: string };

function sortTables(tables: LocationTable[]): LocationTable[] {
  return [...tables].sort((a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name));
}

/** Location settings → Tables (cooked-food locations only). */
const TablesSection: React.FC<{ locationId: string }> = ({ locationId }) => {
  const [sellsFood, setSellsFood] = useState<boolean | null>(null);
  const { execute } = useGraphQLRequest<{ business_inventory: { id: string }[] }>(
    COOKED_FOOD_AT_LOCATION,
    { showLoading: false }
  );
  useEffect(() => {
    let alive = true;
    execute({ locationId })
      .then((data) => alive && setSellsFood((data?.business_inventory?.length ?? 0) > 0))
      .catch(() => alive && setSellsFood(false));
    return () => {
      alive = false;
    };
    // execute is stable per query.
  }, [locationId]);

  if (!sellsFood) return null;
  return <TablesSectionBody locationId={locationId} />;
};

export const TablesSectionBody: React.FC<{ locationId: string }> = ({ locationId }) => {
  const { t } = useTranslation();
  const { enqueueSnackbar } = useSnackbar();
  const { tables, loading, error, refresh } = useLocationTables(locationId, true);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [saving, setSaving] = useState(false);
  const [rowError, setRowError] = useState<string | null>(null);
  const [manyOpen, setManyOpen] = useState(false);
  const list = useMemo(() => sortTables(tables ?? []), [tables]);
  const zones = useMemo(() => tableZones(list), [list]);

  useEffect(() => {
    if (window.location.hash === '#tables') {
      document.getElementById('tables')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, []);

  const errText = (e: unknown) => {
    const copy = locationTableErrorCopy((e as { code?: string })?.code);
    return copy ? t(copy.key, copy.fallback) : t('business.tables.saveFailed', 'Could not save. Try again.');
  };

  const saveDraft = async () => {
    if (!draft) return;
    const seats = draft.seats.trim() ? parseWholeNumber(draft.seats) : null;
    const body = { name: draft.name.trim(), zone: draft.zone.trim() || null, seats };
    setSaving(true);
    setRowError(null);
    try {
      if (draft.id) {
        const updated = await locationTablesApi.update(locationId, draft.id, body);
        locationTablesCache.update(locationId, (rows) =>
          rows.map((r) => (r.id === updated.id ? { ...r, ...updated, active_orders: r.active_orders } : r))
        );
      } else {
        const created = await locationTablesApi.create(locationId, body);
        locationTablesCache.update(locationId, (rows) => [...rows, { ...created, active_orders: [] }]);
      }
      setDraft(null);
    } catch (e) {
      setRowError(errText(e));
    } finally {
      setSaving(false);
    }
  };

  const archive = async (table: LocationTable) => {
    setSaving(true);
    setRowError(null);
    try {
      await locationTablesApi.archive(locationId, table.id);
      locationTablesCache.update(locationId, (rows) => rows.filter((r) => r.id !== table.id));
      setDraft(null);
      enqueueSnackbar(t('business.tables.deleted', '{{name}} deleted.', { name: table.name }), { variant: 'success' });
    } catch (e) {
      setRowError(errText(e));
    } finally {
      setSaving(false);
    }
  };

  const move = async (table: LocationTable, delta: -1 | 1) => {
    const ids = moveTable(list, table.id, delta);
    setSaving(true);
    try {
      locationTablesCache.set(locationId, await locationTablesApi.reorder(locationId, ids));
    } catch (e) {
      enqueueSnackbar(errText(e), { variant: 'error' });
    } finally {
      setSaving(false);
    }
  };

  const bulk = async (values: { prefix: string; from: number; to: number; zone: string | null; seats: number | null }) => {
    setSaving(true);
    try {
      const res = await locationTablesApi.bulkCreate(locationId, values);
      await locationTablesCache.load(locationId);
      setManyOpen(false);
      enqueueSnackbar(
        res.skipped.length
          ? t('business.tables.addedSkipped', 'Added {{count}}. Already had: {{names}}.', {
              count: res.tables.length,
              names: res.skipped.join(', '),
            })
          : t('business.tables.added', 'Added {{count}} tables.', { count: res.tables.length }),
        { variant: 'success' }
      );
      return null;
    } catch (e) {
      return errText(e);
    } finally {
      setSaving(false);
    }
  };

  const nextNumber = useMemo(() => {
    const nums = list.map((tb) => Number(/(\d+)\s*$/.exec(tb.name)?.[1] ?? NaN)).filter(Number.isFinite);
    return nums.length ? Math.max(...nums) + 1 : 1;
  }, [list]);

  return (
    <Paper id="tables" variant="outlined" sx={{ p: { xs: 2, sm: 3 } }} data-testid="tables-section">
      <Stack direction="row" justifyContent="space-between" alignItems="flex-start" spacing={2} sx={{ mb: 1.5 }}>
        <Box>
          <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>
            {t('business.tables.title', 'Tables')}
          </Typography>
          {list.length ? (
            <Typography variant="body2" color="text.secondary">
              {t('business.tables.listHint', '{{count}} tables. They show up when you confirm an eat-in order.', {
                count: list.length,
              })}
            </Typography>
          ) : null}
        </Box>
        {list.length ? (
          <Stack direction="row" spacing={1}>
            <Button variant="outlined" onClick={() => setManyOpen(true)} disabled={saving}>
              {t('business.tables.addMany', 'Add many')}
            </Button>
            <Button
              variant="contained"
              startIcon={<AddIcon />}
              disabled={saving || !!draft}
              onClick={() => {
                setRowError(null);
                setDraft({ id: null, name: '', zone: '', seats: '' });
              }}
            >
              {t('business.tables.addOne', 'Add table')}
            </Button>
          </Stack>
        ) : null}
      </Stack>

      {loading && tables == null ? (
        <Stack alignItems="center" sx={{ py: 3 }}>
          <CircularProgress size={28} />
        </Stack>
      ) : error && tables == null ? (
        <Alert
          severity="warning"
          action={
            <Button color="inherit" size="small" onClick={() => void refresh()}>
              {t('common.retry', 'Retry')}
            </Button>
          }
        >
          {t('business.tables.loadFailed', 'Could not load your tables.')}
        </Alert>
      ) : list.length === 0 && !draft ? (
        <EmptyTables
          busy={saving}
          onBulk={async (from, to) => {
            const err = await bulk({ prefix: '', from, to, zone: null, seats: null });
            if (err) enqueueSnackbar(err, { variant: 'error' });
          }}
          onAddOne={() => setDraft({ id: null, name: '', zone: '', seats: '' })}
        />
      ) : (
        <Box sx={{ overflowX: 'auto' }}>
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell>{t('business.tables.name', 'Name')}</TableCell>
                <TableCell>{t('business.tables.zone', 'Zone')}</TableCell>
                <TableCell>{t('business.tables.seatsColumn', 'Seats')}</TableCell>
                <TableCell>{t('business.tables.status', 'Status')}</TableCell>
                <TableCell align="right" />
              </TableRow>
            </TableHead>
            <TableBody>
              {list.map((table, i) =>
                draft?.id === table.id ? (
                  <DraftRow
                    key={table.id}
                    draft={draft}
                    zones={zones}
                    saving={saving}
                    error={rowError}
                    onChange={setDraft}
                    onSave={() => void saveDraft()}
                    onCancel={() => setDraft(null)}
                    onDelete={() => void archive(table)}
                    inUse={!!busyOrderNumber(table)}
                  />
                ) : (
                  <TableRow key={table.id} hover data-testid={`table-row-${table.name}`}>
                    <TableCell sx={{ fontWeight: 700 }}>{table.name}</TableCell>
                    <TableCell>{table.zone ?? '—'}</TableCell>
                    <TableCell>{table.seats ?? '—'}</TableCell>
                    <TableCell>
                      {busyOrderNumber(table) ? (
                        <Chip
                          size="small"
                          label={t('business.tables.inUse', 'In use · #{{number}}', { number: busyOrderNumber(table) })}
                          sx={{ bgcolor: brandTokens.success.soft, color: brandTokens.success.dark, fontWeight: 700 }}
                        />
                      ) : (
                        <Typography variant="body2" color="text.secondary">
                          {t('business.tables.free', 'Free')}
                        </Typography>
                      )}
                    </TableCell>
                    <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>
                      <Tooltip title={t('business.tables.moveUp', 'Move up')}>
                        <span>
                          <IconButton size="small" disabled={saving || i === 0} onClick={() => void move(table, -1)} aria-label={t('business.tables.moveUp', 'Move up')}>
                            <ArrowUpward fontSize="small" />
                          </IconButton>
                        </span>
                      </Tooltip>
                      <Tooltip title={t('business.tables.moveDown', 'Move down')}>
                        <span>
                          <IconButton size="small" disabled={saving || i === list.length - 1} onClick={() => void move(table, 1)} aria-label={t('business.tables.moveDown', 'Move down')}>
                            <ArrowDownward fontSize="small" />
                          </IconButton>
                        </span>
                      </Tooltip>
                      <IconButton
                        size="small"
                        disabled={saving || !!draft}
                        aria-label={t('business.tables.editA11y', 'Edit {{name}}', { name: table.name })}
                        onClick={() => {
                          setRowError(null);
                          setDraft({ id: table.id, name: table.name, zone: table.zone ?? '', seats: table.seats ? String(table.seats) : '' });
                        }}
                      >
                        <EditOutlined fontSize="small" />
                      </IconButton>
                    </TableCell>
                  </TableRow>
                )
              )}
              {draft && !draft.id ? (
                <DraftRow
                  draft={draft}
                  zones={zones}
                  saving={saving}
                  error={rowError}
                  onChange={setDraft}
                  onSave={() => void saveDraft()}
                  onCancel={() => setDraft(null)}
                />
              ) : null}
            </TableBody>
          </Table>
          <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1 }}>
            {t('business.tables.deleteKeeps', 'Orders that already have this table keep it.')}
          </Typography>
        </Box>
      )}
      <AddManyDialog
        open={manyOpen}
        zones={zones}
        defaultFrom={nextNumber}
        busy={saving}
        onClose={() => setManyOpen(false)}
        onSubmit={bulk}
      />
    </Paper>
  );
};

function DraftRow({
  draft,
  zones,
  saving,
  error,
  onChange,
  onSave,
  onCancel,
  onDelete,
  inUse = false,
}: {
  draft: Draft;
  zones: string[];
  saving: boolean;
  error: string | null;
  onChange: (d: Draft) => void;
  onSave: () => void;
  onCancel: () => void;
  onDelete?: () => void;
  inUse?: boolean;
}) {
  const { t } = useTranslation();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const seatsBad = !!draft.seats.trim() && (() => {
    const n = parseWholeNumber(draft.seats);
    return n == null || n < 1 || n > TABLE_SEATS_MAX;
  })();
  return (
    <>
      <TableRow data-testid="table-draft-row" sx={{ bgcolor: 'action.hover' }}>
        <TableCell>
          <TextField
            size="small"
            autoFocus
            placeholder={t('business.tables.namePlaceholder', 'e.g. 5 or Terrace 2')}
            value={draft.name}
            onChange={(e) => onChange({ ...draft, name: e.target.value })}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && draft.name.trim()) onSave();
              if (e.key === 'Escape') onCancel();
            }}
            inputProps={{ maxLength: TABLE_NAME_MAX_LENGTH, 'aria-label': t('business.tables.name', 'Name') }}
            sx={{ minWidth: 120 }}
          />
        </TableCell>
        <TableCell>
          <Autocomplete
            freeSolo
            size="small"
            options={zones}
            inputValue={draft.zone}
            onInputChange={(_, v) => onChange({ ...draft, zone: v })}
            renderInput={(params) => (
              <TextField
                {...params}
                placeholder={t('business.tables.zonePlaceholder', 'e.g. Terrace')}
                inputProps={{ ...params.inputProps, maxLength: TABLE_ZONE_MAX_LENGTH, 'aria-label': t('business.tables.zone', 'Zone') }}
              />
            )}
            sx={{ minWidth: 140 }}
          />
        </TableCell>
        <TableCell>
          <TextField
            size="small"
            value={draft.seats}
            error={seatsBad}
            onChange={(e) => onChange({ ...draft, seats: e.target.value.replace(/\D/g, '') })}
            inputProps={{ inputMode: 'numeric', maxLength: 2, 'aria-label': t('business.tables.seatsColumn', 'Seats') }}
            sx={{ width: 72 }}
          />
        </TableCell>
        <TableCell colSpan={2} align="right" sx={{ whiteSpace: 'nowrap' }}>
          {onDelete ? (
            <Button
              color="error"
              size="small"
              disabled={saving}
              onClick={() => (confirmDelete ? onDelete() : setConfirmDelete(true))}
              title={inUse ? t('business.tables.deleteInUse', 'An order is at this table now. It keeps the table.') : undefined}
            >
              {confirmDelete
                ? t('business.tables.deleteConfirmShort', 'Delete?')
                : t('business.tables.delete', 'Delete table')}
            </Button>
          ) : null}
          <Button size="small" onClick={onCancel} disabled={saving}>
            {t('common.cancel', 'Cancel')}
          </Button>
          <Button size="small" variant="contained" onClick={onSave} disabled={saving || !draft.name.trim() || seatsBad}>
            {t('business.tables.save', 'Save')}
          </Button>
        </TableCell>
      </TableRow>
      {error ? (
        <TableRow>
          <TableCell colSpan={5}>
            <Typography variant="body2" color="error" role="alert">
              {error}
            </Typography>
          </TableCell>
        </TableRow>
      ) : null}
    </>
  );
}

function EmptyTables({
  busy,
  onBulk,
  onAddOne,
}: {
  busy: boolean;
  onBulk: (from: number, to: number) => Promise<void>;
  onAddOne: () => void;
}) {
  const { t } = useTranslation();
  const [from, setFrom] = useState('1');
  const [to, setTo] = useState('12');
  const check = checkBulk('', parseWholeNumber(from), parseWholeNumber(to));
  return (
    <Stack spacing={2} alignItems="flex-start" data-testid="tables-empty">
      <Stack direction="row" spacing={2} alignItems="center">
        <Box sx={{ width: 56, height: 56, borderRadius: 2, bgcolor: brandTokens.accent.tint, display: 'grid', placeItems: 'center' }}>
          <TableRestaurant sx={{ color: brandTokens.accent.text, fontSize: 30 }} />
        </Box>
        <Box>
          <Typography fontWeight={700}>{t('business.tables.emptyTitle', 'Add your tables')}</Typography>
          <Typography variant="body2" color="text.secondary">
            {t('business.tables.emptyBody', 'When an eat-in order comes in, you pick the table in one tap. The customer is told where to sit.')}
          </Typography>
        </Box>
      </Stack>
      <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
        <Typography variant="body2" fontWeight={600}>
          {t('business.tables.numbered', 'Add numbered tables')}
        </Typography>
        <TextField size="small" value={from} onChange={(e) => setFrom(e.target.value.replace(/\D/g, ''))} inputProps={{ inputMode: 'numeric', maxLength: 4, 'aria-label': t('business.tables.from', 'From') }} sx={{ width: 72 }} />
        <Typography color="text.secondary">–</Typography>
        <TextField size="small" value={to} onChange={(e) => setTo(e.target.value.replace(/\D/g, ''))} inputProps={{ inputMode: 'numeric', maxLength: 4, 'aria-label': t('business.tables.to', 'To') }} sx={{ width: 72 }} />
        <Button
          variant="contained"
          disabled={busy || !check.ok}
          onClick={() => check.ok && void onBulk(parseWholeNumber(from) as number, parseWholeNumber(to) as number)}
        >
          {check.ok ? t('business.tables.addCount', 'Add {{count}} tables', { count: check.count }) : t('business.tables.addManyCta', 'Add tables')}
        </Button>
        <Button variant="outlined" startIcon={<AddIcon />} disabled={busy} onClick={onAddOne}>
          {t('business.tables.addOneLong', 'Add one table')}
        </Button>
      </Stack>
      <Typography variant="caption" color="text.secondary">
        {t('business.tables.optional', 'Tables are optional. Without them you can still type a table when you confirm.')}
      </Typography>
    </Stack>
  );
}

function AddManyDialog({
  open,
  zones,
  defaultFrom,
  busy,
  onClose,
  onSubmit,
}: {
  open: boolean;
  zones: string[];
  defaultFrom: number;
  busy: boolean;
  onClose: () => void;
  onSubmit: (v: { prefix: string; from: number; to: number; zone: string | null; seats: number | null }) => Promise<string | null>;
}) {
  const { t } = useTranslation();
  const [prefix, setPrefix] = useState('T');
  const [from, setFrom] = useState(String(defaultFrom));
  const [to, setTo] = useState(String(defaultFrom + 3));
  const [zone, setZone] = useState('');
  const [seats, setSeats] = useState('');
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!open) return;
    setPrefix('T');
    setFrom(String(defaultFrom));
    setTo(String(defaultFrom + 3));
    setZone('');
    setSeats('');
    setError(null);
  }, [open, defaultFrom]);
  const check = checkBulk(prefix, parseWholeNumber(from), parseWholeNumber(to));
  const seatsN = seats.trim() ? parseWholeNumber(seats) : null;
  const seatsBad = !!seats.trim() && (seatsN == null || seatsN < 1 || seatsN > TABLE_SEATS_MAX);
  const problem = check.ok
    ? null
    : check.reason === 'tooMany'
      ? t('business.tables.errors.tooMany', 'Add up to 100 tables at a time.')
      : check.reason === 'tooLong'
        ? t('business.tables.errors.nameTooLong', 'Use 40 characters or fewer.')
        : t('business.tables.errors.range', 'Check the numbers: “From” can’t be bigger than “To”.');
  const details = [zone.trim() || null, seatsN ? t('business.tables.seats', '{{count}} seats', { count: seatsN }) : null].filter(Boolean);
  return (
    <Dialog open={open} onClose={busy ? undefined : onClose} maxWidth="xs" fullWidth>
      <DialogTitle>
        {t('business.tables.addManyTitle', 'Add many tables')}
        <Typography variant="body2" color="text.secondary">
          {t('business.tables.addManyHint', 'We number them for you. You can rename any table later.')}
        </Typography>
      </DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ pt: 1 }}>
          <Stack direction="row" spacing={1}>
            <TextField label={t('business.tables.prefixOptional', 'Prefix (optional)')} value={prefix} onChange={(e) => setPrefix(e.target.value)} inputProps={{ maxLength: 30 }} sx={{ flex: 1.4 }} />
            <TextField label={t('business.tables.from', 'From')} value={from} onChange={(e) => setFrom(e.target.value.replace(/\D/g, ''))} inputProps={{ inputMode: 'numeric', maxLength: 4 }} sx={{ flex: 1 }} />
            <TextField label={t('business.tables.to', 'To')} value={to} onChange={(e) => setTo(e.target.value.replace(/\D/g, ''))} inputProps={{ inputMode: 'numeric', maxLength: 4 }} sx={{ flex: 1 }} />
          </Stack>
          <Autocomplete
            freeSolo
            options={zones}
            inputValue={zone}
            onInputChange={(_, v) => setZone(v)}
            renderInput={(params) => (
              <TextField {...params} label={t('business.tables.zoneOptional', 'Zone (optional)')} inputProps={{ ...params.inputProps, maxLength: TABLE_ZONE_MAX_LENGTH }} />
            )}
          />
          <TextField
            label={t('business.tables.seatsPerTable', 'Seats per table (optional)')}
            value={seats}
            error={seatsBad}
            onChange={(e) => setSeats(e.target.value.replace(/\D/g, ''))}
            inputProps={{ inputMode: 'numeric', maxLength: 2 }}
          />
          <Box sx={{ p: 1.5, borderRadius: 1.5, bgcolor: 'grey.50' }} data-testid="bulk-preview">
            <Typography variant="body2" color="text.secondary">
              {check.ok ? [t('business.tables.preview', 'Preview'), bulkPreviewText(check.names), ...details].join(' · ') : problem}
            </Typography>
          </Box>
          {error ? <Alert severity="error">{error}</Alert> : null}
        </Stack>
      </DialogContent>
      <DialogActions sx={{ p: 2 }}>
        <Button onClick={onClose} disabled={busy}>
          {t('common.cancel', 'Cancel')}
        </Button>
        <Button
          variant="contained"
          disabled={busy || !check.ok || seatsBad}
          onClick={async () => {
            if (!check.ok) return;
            const err = await onSubmit({ prefix, from: parseWholeNumber(from) as number, to: parseWholeNumber(to) as number, zone: zone.trim() || null, seats: seatsN });
            setError(err);
          }}
        >
          {check.ok ? t('business.tables.addCount', 'Add {{count}} tables', { count: check.count }) : t('business.tables.addManyCta', 'Add tables')}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

export default TablesSection;
