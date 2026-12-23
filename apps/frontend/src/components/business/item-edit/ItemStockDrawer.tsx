import AddIcon from '@mui/icons-material/Add';
import AddLocationAltOutlinedIcon from '@mui/icons-material/AddLocationAltOutlined';
import LocalOfferOutlinedIcon from '@mui/icons-material/LocalOfferOutlined';
import PlaceOutlinedIcon from '@mui/icons-material/PlaceOutlined';
import RemoveIcon from '@mui/icons-material/Remove';
import TuneIcon from '@mui/icons-material/Tune';
import WrongLocationOutlinedIcon from '@mui/icons-material/WrongLocationOutlined';
import {
  Box,
  Button,
  Chip,
  FormControlLabel,
  IconButton,
  Paper,
  Stack,
  Switch,
  TextField,
  Typography,
} from '@mui/material';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { isFoodCatalogItem } from '../../../constants/food';
import { useApiClient } from '../../../hooks/useApiClient';
import type { Item } from '../../../hooks/useItems';
import { businessItemsApiParams } from '../../../utils/businessItemsApiParams';
import {
  lineIsLow,
  lineIsOut,
  locationStockTotals,
  planStockSave,
  setLineQuantity,
  setLocationActive,
  stepQuantity,
  stockDraftFrom,
  stockIssues,
  type LocationStockDraft,
  type PlanItem,
  type StockLine,
} from '../../../utils/items/priceStockPlan';
import ConfirmationModal from '../../common/ConfirmationModal';
import FoodAvailabilitySection from '../food/FoodAvailabilitySection';
import { ItemEditDrawer } from './ItemEditDrawer';

type Props = {
  open: boolean;
  item: Item;
  businessId?: string;
  canSuperUserActions: boolean;
  onClose: () => void;
  onSaved: () => void;
  onReload: () => void;
  onMessage: (message: string, variant?: 'success' | 'error') => void;
  onAddLocation: () => void;
  /** Reorder point, cost and the rest of a location's settings (existing dialog). */
  onMoreSettings: (inventoryId: string) => void;
  onManageDeals: (inventoryId: string) => void;
};

/** Stock by location: a Default line and one line per option, an on/off switch per location. */
export function ItemStockDrawer({
  open,
  item,
  businessId,
  canSuperUserActions,
  onClose,
  onSaved,
  onReload,
  onMessage,
  onAddLocation,
  onMoreSettings,
  onManageDeals,
}: Props) {
  const { t } = useTranslation();
  const apiClient = useApiClient();
  const plan = item as unknown as PlanItem;
  const [draft, setDraft] = useState<LocationStockDraft[]>(() => stockDraftFrom(plan));
  const dirtyRef = useRef(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [removing, setRemoving] = useState<LocationStockDraft | null>(null);
  const [removeBusy, setRemoveBusy] = useState(false);
  const isFood = isFoodCatalogItem(item);

  useEffect(() => {
    if (!open) return;
    const fresh = stockDraftFrom(plan);
    if (!dirtyRef.current) {
      setDraft(fresh);
      setError(null);
      return;
    }
    setDraft((old) =>
      fresh.map((loc) => {
        const prev = old.find((l) => l.locationId === loc.locationId);
        if (!prev) return loc;
        return { ...loc, active: prev.active, lines: loc.lines.map((l) => prev.lines.find((p) => p.rowId && p.rowId === l.rowId) ?? l) };
      })
    );
  }, [open, plan]);

  const edit = (next: LocationStockDraft[]) => {
    dirtyRef.current = true;
    setDraft(next);
  };
  const close = () => {
    dirtyRef.current = false;
    onClose();
  };

  const issues = stockIssues(draft);
  const ops = planStockSave(plan, draft);
  const hasOptions = draft.some((loc) => loc.lines.length > 1);
  const params = businessItemsApiParams(businessId);

  const save = async () => {
    if (issues.length) return;
    setSaving(true);
    setError(null);
    try {
      for (const op of ops) await apiClient.patch(`/business-items/inventory/${op.inventoryId}`, op.patch, params);
      dirtyRef.current = false;
      onSaved();
    } catch {
      setError(t('business.itemEdit.stock.saveFailed', 'Couldn’t save every change. Check the counts and try again.'));
      onReload();
    } finally {
      setSaving(false);
    }
  };

  const removeLocation = async () => {
    if (!removing) return;
    setRemoveBusy(true);
    try {
      await apiClient.post(
        '/business-items/inventory/remove-group',
        { inventory_ids: removing.rowIds },
        params
      );
      onMessage(t('business.itemEdit.stock.removed', { location: removing.locationName, defaultValue: 'Removed from {{location}}' }));
    } catch {
      onMessage(t('business.itemEdit.stock.removeFailed', 'Couldn’t remove it. To stop selling here, turn off “On sale here”.'), 'error');
    } finally {
      setRemoveBusy(false);
      setRemoving(null);
      onReload();
    }
  };

  const line = (loc: LocationStockDraft, l: StockLine) => {
    const name = l.variantId ? l.name : hasOptions ? t('business.itemEdit.price.defaultOption', 'Default') : t('business.itemEdit.stock.inStock', 'In stock');
    const issue = l.rowId ? issues.find((i) => i.rowId === l.rowId)?.problem ?? null : null;
    const low = !issue && lineIsLow(l);
    const out = !issue && lineIsOut(l);
    const set = (value: string) => edit(setLineQuantity(draft, loc.locationId, l.rowId as string, value));
    return (
      <Stack
        key={l.rowId ?? `missing-${l.variantId}`}
        direction="row"
        alignItems="center"
        spacing={1.5}
        sx={{ py: 1.25, borderTop: 1, borderColor: 'divider' }}
      >
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <Typography noWrap>{name}</Typography>
          {l.rowId ? (
            <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
              {out ? <Chip size="small" color="error" variant="outlined" label={t('business.itemEdit.stock.out', 'Sold out')} /> : null}
              {low ? <Chip size="small" color="warning" variant="outlined" label={t('business.itemEdit.stock.low', 'Low')} /> : null}
              {l.reserved > 0 ? (
                <Typography variant="body2" color="text.secondary">
                  {t('business.itemEdit.stock.reserved', { count: l.reserved, defaultValue: '{{count}} in open orders' })}
                </Typography>
              ) : null}
            </Stack>
          ) : (
            <Typography variant="body2" color="text.secondary">
              {t('business.itemEdit.stock.notSetUp', 'Not set up here yet')}
            </Typography>
          )}
          {issue ? (
            <Typography variant="body2" color="error">
              {issue === 'invalid'
                ? t('business.itemEdit.stock.invalid', 'Enter a whole number')
                : t('business.itemEdit.stock.belowReserved', { count: l.reserved, defaultValue: 'Can’t be less than the {{count}} in open orders' })}
            </Typography>
          ) : null}
        </Box>
        {l.rowId ? (
          <Stack direction="row" alignItems="center" spacing={0.5}>
            <IconButton
              size="small"
              disabled={!loc.active}
              onClick={() => set(stepQuantity(l.quantity, -1))}
              aria-label={t('business.itemEdit.stock.removeOne', 'Remove one')}
              sx={{ border: 1, borderColor: 'divider' }}
            >
              <RemoveIcon fontSize="small" />
            </IconButton>
            <TextField
              size="small"
              value={l.quantity}
              error={issue != null}
              disabled={!loc.active}
              onChange={(e) => set(e.target.value)}
              inputProps={{
                inputMode: 'numeric',
                'aria-label': t('business.itemEdit.stock.countFor', { name, defaultValue: 'Stock for {{name}}' }),
                'data-testid': `stock-qty-${l.rowId}`,
                style: { textAlign: 'center' },
              }}
              sx={{ width: 76 }}
            />
            <IconButton
              size="small"
              disabled={!loc.active}
              onClick={() => set(stepQuantity(l.quantity, 1))}
              aria-label={t('business.itemEdit.stock.addOne', 'Add one')}
              sx={{ border: 1, borderColor: 'divider' }}
            >
              <AddIcon fontSize="small" />
            </IconButton>
          </Stack>
        ) : null}
      </Stack>
    );
  };

  return (
    <ItemEditDrawer
      open={open}
      title={t('business.itemEdit.sections.stock', 'Stock by location')}
      onClose={close}
      onSave={() => void save()}
      saving={saving}
      saveDisabled={ops.length === 0 || issues.length > 0}
      error={error}
      testId="item-stock-drawer"
    >
      <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
        {t('business.itemEdit.stock.hint', 'Count everything you have, including items set aside for open orders.')}
      </Typography>
      {draft.length === 0 ? (
        <Typography color="text.secondary" sx={{ mb: 2 }}>
          {t('business.itemEdit.stock.noLocations', 'Not on sale at any location yet.')}
        </Typography>
      ) : null}
      <Stack spacing={2}>
        {draft.map((loc) => {
          const totals = locationStockTotals(loc);
          return (
            <Paper key={loc.locationId} variant="outlined" sx={{ px: 2, pt: 1.5, pb: 1 }} data-testid={`stock-location-${loc.locationId}`}>
              <Stack direction="row" alignItems="center" spacing={1.5}>
                <PlaceOutlinedIcon color="action" />
                <Box sx={{ flex: 1, minWidth: 0 }}>
                  <Typography variant="subtitle1" sx={{ fontWeight: 700 }} noWrap>
                    {loc.locationName}
                  </Typography>
                  <Typography variant="body2" color="text.secondary">
                    {loc.active
                      ? t('business.itemEdit.stock.available', { count: totals.available, defaultValue: '{{count}} available' })
                      : t('business.itemEdit.stock.offHint', 'Customers can’t order it here.')}
                  </Typography>
                </Box>
                <FormControlLabel
                  labelPlacement="start"
                  label={t('business.itemEdit.stock.onSale', 'On sale here')}
                  control={
                    <Switch
                      checked={loc.active}
                      onChange={(e) => edit(setLocationActive(draft, loc.locationId, e.target.checked))}
                      inputProps={{ 'aria-label': `${t('business.itemEdit.stock.onSale', 'On sale here')} · ${loc.locationName}` }}
                      data-testid={`stock-active-${loc.locationId}`}
                    />
                  }
                  sx={{ mr: 0, '& .MuiFormControlLabel-label': { typography: 'body2' } }}
                />
              </Stack>
              <Box sx={{ mt: 1 }}>{loc.lines.map((l) => line(loc, l))}</Box>
              {(isFood ||
                plan.business_inventories?.some(
                  (row) =>
                    (row.business_location_id ?? row.business_location?.id) === loc.locationId &&
                    row.business_location?.is_restaurant === true
                )) &&
              loc.parentId ? (
                <Box sx={{ py: 1, borderTop: 1, borderColor: 'divider' }}>
                  <FoodAvailabilitySection itemId={item.id} businessLocationId={loc.locationId} />
                </Box>
              ) : null}
              <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap sx={{ borderTop: 1, borderColor: 'divider', pt: 1 }}>
                {loc.parentId ? (
                  <Button size="small" startIcon={<TuneIcon />} onClick={() => onMoreSettings(loc.parentId as string)}>
                    {t('business.itemEdit.stock.moreSettings', 'Reorder point and cost')}
                  </Button>
                ) : null}
                {canSuperUserActions && loc.parentId ? (
                  <Button size="small" startIcon={<LocalOfferOutlinedIcon />} onClick={() => onManageDeals(loc.parentId as string)}>
                    {t('business.items.deals.manage', 'Manage deals')}
                  </Button>
                ) : null}
                <Button
                  size="small"
                  color="error"
                  startIcon={<WrongLocationOutlinedIcon />}
                  onClick={() => setRemoving(loc)}
                  data-testid={`stock-remove-${loc.locationId}`}
                >
                  {t('business.itemEdit.stock.removeLocation', 'Remove from this location')}
                </Button>
              </Stack>
            </Paper>
          );
        })}
        <Button variant="outlined" startIcon={<AddLocationAltOutlinedIcon />} onClick={onAddLocation} data-testid="stock-add-location" sx={{ alignSelf: 'flex-start' }}>
          {t('business.itemEdit.stock.addLocation', 'Add a location')}
        </Button>
      </Stack>
      <ConfirmationModal
        open={removing != null}
        title={t('business.itemEdit.stock.removeTitle', { location: removing?.locationName ?? '', defaultValue: 'Remove from {{location}}?' })}
        message={t('business.itemEdit.stock.removeBody', 'Its stock here is removed. To only pause sales, turn off “On sale here”.')}
        confirmText={t('business.itemEdit.stock.removeConfirm', 'Remove')}
        cancelText={t('business.itemEdit.cancel', 'Cancel')}
        confirmColor="error"
        loading={removeBusy}
        onConfirm={() => void removeLocation()}
        onCancel={() => {
          if (!removeBusy) setRemoving(null);
        }}
      />
    </ItemEditDrawer>
  );
}
