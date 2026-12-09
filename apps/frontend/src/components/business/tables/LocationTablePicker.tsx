import { Box, ButtonBase, Chip, Link, Stack, TextField, Typography } from '@mui/material';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { LocationTable } from '../../../types/locationTables';
import {
  findTableByName,
  groupTablesByZone,
  showZoneFilter,
  tableZones,
  type TablePick,
} from '../../../utils/locationTables';
import { ORDER_TABLE_MAX_LENGTH } from '../../../utils/orderTable';

interface Props {
  tables: LocationTable[];
  value: TablePick;
  onChange: (next: TablePick) => void;
  disabled?: boolean;
  /** Busy marks ignore this order (it may already sit at its table). */
  currentOrderId?: string | null;
  onAddToTables?: (name: string) => Promise<void>;
  addingToTables?: boolean;
}

/**
 * The location's tables as chips grouped by zone. Busy tables are marked but
 * still pickable (parties share). "Other…" opens free text.
 */
export function LocationTablePicker({
  tables,
  value,
  onChange,
  disabled = false,
  currentOrderId,
  onAddToTables,
  addingToTables = false,
}: Props) {
  const { t } = useTranslation();
  const [zone, setZone] = useState<string | null>(null);
  const filter = showZoneFilter(tables);
  const zones = useMemo(() => tableZones(tables), [tables]);
  const groups = useMemo(() => {
    const all = groupTablesByZone(tables);
    if (!filter || !zone) return all;
    return all.filter((g) => g.zone?.toLowerCase() === zone.toLowerCase());
  }, [tables, filter, zone]);
  const otherText = value?.kind === 'other' ? value.text : '';
  const typedMatch = value?.kind === 'other' ? findTableByName(tables, value.text) : null;
  const canAdd = !!onAddToTables && value?.kind === 'other' && !!value.text.trim() && !typedMatch;

  return (
    <Stack spacing={1.5} data-testid="table-picker">
      {filter ? (
        <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
          <Chip
            label={t('business.tables.allZones', 'All')}
            color={!zone ? 'primary' : 'default'}
            variant={!zone ? 'filled' : 'outlined'}
            onClick={() => setZone(null)}
          />
          {zones.map((z) => (
            <Chip
              key={z}
              label={z}
              color={zone === z ? 'primary' : 'default'}
              variant={zone === z ? 'filled' : 'outlined'}
              onClick={() => setZone(z)}
            />
          ))}
        </Stack>
      ) : null}
      {groups.map((group, gi) => (
        <Box key={group.zone ?? `none-${gi}`}>
          {group.zone ? (
            <Typography variant="caption" color="text.secondary" fontWeight={700} sx={{ display: 'block', mb: 0.5 }}>
              {group.zone}
            </Typography>
          ) : null}
          <Box display="grid" gridTemplateColumns="repeat(auto-fill, minmax(84px, 1fr))" gap={1}>
            {group.tables.map((table) => (
              <TableChip
                key={table.id}
                table={table}
                selected={value?.kind === 'table' && value.table.id === table.id}
                disabled={disabled}
                currentOrderId={currentOrderId}
                onPress={() => onChange({ kind: 'table', table })}
              />
            ))}
          </Box>
        </Box>
      ))}
      <Box display="grid" gridTemplateColumns="repeat(auto-fill, minmax(84px, 1fr))" gap={1}>
        <ButtonBase
          data-testid="table-chip-other"
          disabled={disabled}
          onClick={() => onChange({ kind: 'other', text: otherText })}
          sx={(theme) => chipSx(theme, value?.kind === 'other', false)}
        >
          <Typography fontWeight={700} color={value?.kind === 'other' ? 'primary.contrastText' : 'primary.main'}>
            {t('business.tables.other', 'Other…')}
          </Typography>
        </ButtonBase>
      </Box>
      {value?.kind === 'other' ? (
        <Box>
          <TextField
            autoFocus
            fullWidth
            size="small"
            label={t('orders.eatInTable.inputLabel', 'Table')}
            placeholder={t('orders.eatInTable.placeholder', 'e.g. 4 or Terrace')}
            value={otherText}
            onChange={(e) => onChange({ kind: 'other', text: e.target.value })}
            disabled={disabled}
            inputProps={{ maxLength: ORDER_TABLE_MAX_LENGTH, 'data-testid': 'table-other-input' }}
            helperText={`${otherText.length}/${ORDER_TABLE_MAX_LENGTH}`}
          />
          {typedMatch ? (
            <Link component="button" type="button" variant="body2" onClick={() => onChange({ kind: 'table', table: typedMatch })}>
              {t('business.tables.useExisting', 'You already have {{name}}. Use it', { name: typedMatch.name })}
            </Link>
          ) : canAdd ? (
            <Typography variant="body2" color="text.secondary">
              {t('business.tables.notSaved', 'Not saved to your table list.')}{' '}
              <Link
                component="button"
                type="button"
                variant="body2"
                fontWeight={700}
                disabled={disabled || addingToTables}
                onClick={() => void onAddToTables?.(value.text)}
                data-testid="table-add-to-list"
              >
                {addingToTables ? t('business.tables.adding', 'Adding…') : t('business.tables.addToTables', 'Add to tables')}
              </Link>
            </Typography>
          ) : null}
        </Box>
      ) : null}
    </Stack>
  );
}

function chipSx(theme: any, selected: boolean, busy: boolean) {
  return {
    minHeight: 56,
    px: 1,
    py: 1,
    borderRadius: 1.5,
    border: `2px ${busy && !selected ? 'dashed' : 'solid'} ${
      selected ? theme.palette.primary.main : busy ? theme.palette.grey[400] : theme.palette.divider
    }`,
    bgcolor: selected ? 'primary.main' : busy ? 'grey.50' : 'background.paper',
    flexDirection: 'column' as const,
    '&:hover': { borderColor: 'primary.main' },
  };
}

function TableChip({
  table,
  selected,
  disabled,
  currentOrderId,
  onPress,
}: {
  table: LocationTable;
  selected: boolean;
  disabled: boolean;
  currentOrderId?: string | null;
  onPress: () => void;
}) {
  const { t } = useTranslation();
  const others = (table.active_orders ?? []).filter((o) => o.id !== currentOrderId);
  const busy = others[0]?.order_number ?? null;
  const sub = busy
    ? t('business.tables.busyShort', '#{{number}} · busy', { number: busy })
    : table.seats
      ? t('business.tables.seats', '{{count}} seats', { count: table.seats })
      : null;
  return (
    <ButtonBase
      data-testid={`table-chip-${table.name}`}
      aria-pressed={selected}
      aria-label={
        busy
          ? t('business.tables.busyA11y', '{{name}}, in use by order {{number}}', { name: table.name, number: busy })
          : table.name
      }
      disabled={disabled}
      onClick={onPress}
      sx={(theme) => chipSx(theme, selected, !!busy)}
    >
      <Typography fontWeight={700} noWrap color={selected ? 'primary.contrastText' : busy ? 'text.secondary' : 'text.primary'}>
        {table.name}
      </Typography>
      {sub ? (
        <Typography variant="caption" noWrap color={selected ? 'primary.contrastText' : 'text.secondary'}>
          {sub}
        </Typography>
      ) : null}
    </ButtonBase>
  );
}

export default LocationTablePicker;
