import AddIcon from '@mui/icons-material/Add';
import ArrowUpwardIcon from '@mui/icons-material/ArrowUpward';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import EditOutlinedIcon from '@mui/icons-material/EditOutlined';
import ExpandLessIcon from '@mui/icons-material/ExpandLess';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import MoreVertIcon from '@mui/icons-material/MoreVert';
import PlaceOutlinedIcon from '@mui/icons-material/PlaceOutlined';
import {
  Box,
  Button,
  ButtonBase,
  Chip,
  Collapse,
  Divider,
  FormControlLabel,
  IconButton,
  Radio,
  RadioGroup,
  InputAdornment,
  ListItemIcon,
  ListItemText,
  Menu,
  MenuItem,
  Paper,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useApiClient } from '../../../hooks/useApiClient';
import { useBusinessLocations } from '../../../hooks/useBusinessLocations';
import { useSellerCommissionRate } from '../../../hooks/useSellerCommissionRate';
import { BuyerPriceLine } from '../BuyerPriceHint';
import {
  COMMISSION_PRICING_MODE_ADDED,
  COMMISSION_PRICING_MODE_INCLUDED,
  type CommissionPricingMode,
  normalizeCommissionPricingMode,
  priceBreakdownForMode,
} from '../../../utils/buyerPrice';
import { useAppealWithdrawConfirm } from '../../../hooks/useAppealWithdrawConfirm';
import { useItemVariants } from '../../../hooks/useItemVariants';
import type { CreateItemData, Item } from '../../../hooks/useItems';
import type { ItemVariant } from '../../../types/itemVariant';
import { businessItemsApiParams } from '../../../utils/businessItemsApiParams';
import { patchItemWithAppealConfirm } from '../../../utils/itemEditSave';
import {
  effectivePrice,
  locationHasOwnPrices,
  parseAmount,
  planPriceSave,
  planVariants,
  priceDraftFrom,
  priceIssueFor,
  priceIssues,
  setBasePrice,
  setLocationBase,
  setLocationOverride,
  setOptionPrice,
  type LocationPriceDraft,
  type PlanItem,
  type PriceDraft,
  type PriceIssue,
} from '../../../utils/items/priceStockPlan';
import { formatCatalogMoney } from '../../../utils/rentalRequestDisplay';
import ConfirmationModal from '../../common/ConfirmationModal';
import VariantWizardDialog from '../variants/VariantWizardDialog';
import { ItemEditDrawer } from './ItemEditDrawer';

type ItemWithVariants = Item & { item_variants?: ItemVariant[] | null };

type Props = {
  open: boolean;
  item: Item;
  businessId?: string;
  note?: string | null;
  onClose: () => void;
  onSaved: () => void;
  /** Reload the item after an option was added, edited or deleted. */
  onReload: () => void;
  onMessage: (message: string, variant?: 'success' | 'error') => void;
  updateItem: (id: string, data: Partial<CreateItemData>) => Promise<unknown>;
};

function currencyLabel(currency?: string | null): string {
  const code = (currency || 'XAF').trim().toUpperCase();
  return code === 'XAF' || code === 'XOF' ? 'FCFA' : code;
}

function AmountField({
  label,
  value,
  currency,
  problem,
  emptyHint,
  buyerLine,
  buyerCurrency,
  pricingMode,
  onChange,
  testId,
}: {
  label: string;
  value: string;
  currency: string;
  problem: PriceIssue['problem'] | null;
  emptyHint?: string;
  /** Price whose buyer price is shown under the field (option and location prices). */
  buyerLine?: string | null;
  buyerCurrency?: string | null;
  pricingMode?: CommissionPricingMode | null;
  onChange: (value: string) => void;
  testId?: string;
}) {
  const { t } = useTranslation();
  const helper = problem
    ? problem === 'required'
      ? t('business.itemEdit.price.required', 'Enter a price')
      : t('business.itemEdit.price.invalid', 'Enter an amount above 0')
    : value.trim() === ''
      ? emptyHint
      : undefined;
  return (
    <Box>
    <TextField
      fullWidth
      size="small"
      label={label}
      value={value}
      error={problem != null}
      helperText={helper}
      onChange={(e) => onChange(e.target.value)}
      inputProps={{ inputMode: 'decimal', 'data-testid': testId }}
      InputProps={{ endAdornment: <InputAdornment position="end">{currency}</InputAdornment> }}
      InputLabelProps={{ shrink: true }}
      placeholder={emptyHint ? '—' : undefined}
    />
    {buyerLine !== undefined && !problem ? <BuyerPriceLine price={buyerLine} currency={buyerCurrency} pricingMode={pricingMode} /> : null}
    </Box>
  );
}

/** Price & options: Default price (every location follows it), option prices, prices by location. */
export function ItemPriceDrawer({ open, item, businessId, note, onClose, onSaved, onReload, onMessage, updateItem }: Props) {
  const { t, i18n } = useTranslation();
  const withVariants = item as ItemWithVariants;
  const plan = item as unknown as PlanItem;
  const currency = currencyLabel(item.currency);
  const money = (n: number | null) =>
    n == null || Number.isNaN(n) ? '—' : formatCatalogMoney(n, item.currency || 'XAF', i18n.language);
  const variants = useMemo(() => planVariants(plan) as ItemVariant[], [plan]);
  const commissionPercent = useSellerCommissionRate();
  const { locations: businessLocations } = useBusinessLocations(open ? businessId : undefined);
  const { updateVariant, deleteVariant, setDefaultVariant, setVariantPriceOverrides } = useItemVariants(item.id);
  const { confirmWithdraw, dialog: withdrawDialog } = useAppealWithdrawConfirm();
  const apiClient = useApiClient();
  const [draft, setDraft] = useState<PriceDraft>(() => priceDraftFrom(plan));
  const dirtyRef = useRef(false);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [showErrors, setShowErrors] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [menu, setMenu] = useState<{ anchor: HTMLElement; variant: ItemVariant } | null>(null);
  const [wizard, setWizard] = useState<{ variant: ItemVariant | null } | null>(null);
  const [deleting, setDeleting] = useState<ItemVariant | null>(null);
  const negItem = item as Item & { negotiation_enabled?: boolean | null; min_negotiable_price?: number | null; is_cooked_food?: boolean };
  const [negotiationChoice, setNegotiationChoice] = useState<'default' | 'allow' | 'disallow'>(
    negItem.negotiation_enabled === true ? 'allow' : negItem.negotiation_enabled === false ? 'disallow' : 'default'
  );
  const [minOfferInput, setMinOfferInput] = useState<string>(
    negItem.min_negotiable_price != null ? String(negItem.min_negotiable_price) : ''
  );
  const [negChoiceDirty, setNegChoiceDirty] = useState(false);
  const [negMinDirty, setNegMinDirty] = useState(false);
  const negDirty = negChoiceDirty || negMinDirty;
  const clearNegDirty = () => {
    setNegChoiceDirty(false);
    setNegMinDirty(false);
  };
  // The drawer stays mounted: refresh offer settings when reopened or when the
  // full item arrives after the list preview.
  const savedNegotiationEnabled = negItem.negotiation_enabled;
  const savedMinNegotiablePrice = negItem.min_negotiable_price;
  const negotiationItemId = negItem.id;
  useEffect(() => {
    setNegotiationChoice(
      savedNegotiationEnabled === true ? 'allow' : savedNegotiationEnabled === false ? 'disallow' : 'default'
    );
    setMinOfferInput(savedMinNegotiablePrice != null ? String(savedMinNegotiablePrice) : '');
    setNegChoiceDirty(false);
    setNegMinDirty(false);
  }, [open, negotiationItemId, savedNegotiationEnabled, savedMinNegotiablePrice]);

  // Fresh draft each time the drawer opens; keep typed values when options reload.
  useEffect(() => {
    if (!open) return;
    const fresh = priceDraftFrom(plan);
    if (!dirtyRef.current) {
      setDraft(fresh);
      setExpanded(new Set(fresh.locations.filter((l) => locationHasOwnPrices(fresh, l)).map((l) => l.locationId)));
      setShowErrors(false);
      setError(null);
      return;
    }
    setDraft((old) => ({
      base: old.base,
      options: Object.fromEntries(Object.entries(fresh.options).map(([id, v]) => [id, old.options[id] ?? v])),
      locations: fresh.locations.map((loc) => {
        const prev = old.locations.find((l) => l.locationId === loc.locationId);
        return prev
          ? { ...loc, base: prev.base, overrides: Object.fromEntries(Object.entries(loc.overrides).map(([id, v]) => [id, prev.overrides[id] ?? v])) }
          : loc;
      }),
    }));
  }, [open, plan]);

  const edit = (next: PriceDraft) => {
    dirtyRef.current = true;
    setDraft(next);
  };
  const close = () => {
    dirtyRef.current = false;
    onClose();
  };

  const issues = priceIssues(draft);
  const visible = showErrors ? issues : issues.filter((i) => i.problem === 'invalid');
  const ops = planPriceSave(plan, draft);
  const hasOptions = variants.length > 0;
  const locationModeById = useMemo(() => {
    const map = new Map<string, CommissionPricingMode>();
    for (const loc of businessLocations) {
      map.set(loc.id, normalizeCommissionPricingMode(loc.commission_pricing_mode));
    }
    return map;
  }, [businessLocations]);
  const modeForLocation = (loc: LocationPriceDraft): CommissionPricingMode =>
    normalizeCommissionPricingMode(
      loc.commissionPricingMode ?? locationModeById.get(loc.locationId)
    );
  const basePricingMode: CommissionPricingMode = useMemo(() => {
    const modes = draft.locations.length
      ? draft.locations.map((loc) =>
          normalizeCommissionPricingMode(
            loc.commissionPricingMode ?? locationModeById.get(loc.locationId)
          )
        )
      : businessLocations.map((loc) =>
          normalizeCommissionPricingMode(loc.commission_pricing_mode)
        );
    if (modes.length > 0 && modes.every((m) => m === COMMISSION_PRICING_MODE_INCLUDED)) {
      return COMMISSION_PRICING_MODE_INCLUDED;
    }
    return COMMISSION_PRICING_MODE_ADDED;
  }, [draft.locations, businessLocations, locationModeById]);
  const baseBreakdown = priceBreakdownForMode(
    parseAmount(draft.base),
    commissionPercent,
    item.currency,
    basePricingMode
  );
  const defaultLabel = t('business.itemEdit.price.defaultOption', 'Default');

  const save = async () => {
    if (issues.length) {
      setShowErrors(true);
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const itemOp = ops.find((op) => op.kind === 'item');
      const parsedMin = minOfferInput.trim() ? Number(minOfferInput.replace(/[\s,]/g, '')) : null;
      if (negMinDirty && parsedMin != null && (!Number.isFinite(parsedMin) || parsedMin <= 0)) {
        setError(t('priceNegotiation.itemSettings.invalidMinPrice', 'Minimum price must be a positive number.'));
        return;
      }
      const negPayload = negDirty && !negItem.is_cooked_food
        ? {
            ...(negChoiceDirty
              ? { negotiation_enabled: negotiationChoice === 'allow' ? true : negotiationChoice === 'disallow' ? false : null }
              : {}),
            ...(negMinDirty ? { min_negotiable_price: parsedMin } : {}),
          }
        : {};
      if ((itemOp && itemOp.kind === 'item') || (negDirty && !negItem.is_cooked_food)) {
        const saved = await patchItemWithAppealConfirm(
          updateItem,
          item.id,
          { ...(itemOp && itemOp.kind === 'item' ? { price: itemOp.price } : {}), ...negPayload } as Partial<CreateItemData>,
          confirmWithdraw
        );
        if (!saved.ok) return;
        clearNegDirty();
      }
      for (const op of ops) {
        if (op.kind === 'option') await updateVariant(op.variantId, { price: op.price });
        // A location's price lives on its Default row. Never sends unit_cost.
        else if (op.kind === 'location')
          await apiClient.patch(`/business-items/inventory/${op.inventoryId}`, { selling_price: op.sellingPrice }, businessItemsApiParams(businessId));
        else if (op.kind === 'overrides') {
          const ok = await setVariantPriceOverrides(op.inventoryId, op.overrides, businessId);
          if (!ok) throw new Error('overrides');
        }
      }
      dirtyRef.current = false;
      onSaved();
    } catch {
      setError(t('business.itemEdit.price.saveFailed', 'Couldn’t save every price. Check them and try again.'));
      onReload();
    } finally {
      setSaving(false);
    }
  };

  const toggle = (id: string) =>
    setExpanded((cur) => {
      const next = new Set(cur);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const inherited = (loc: LocationPriceDraft, variantId: string) =>
    effectivePrice(draft, { ...loc, overrides: { ...loc.overrides, [variantId]: '' } }, variantId);

  return (
    <ItemEditDrawer
      open={open}
      title={t('business.itemEdit.sections.price', 'Price & options')}
      onClose={close}
      onSave={() => void save()}
      saving={saving}
      saveDisabled={ops.length === 0 && !negDirty && issues.length === 0}
      note={note}
      error={error}
      testId="item-price-drawer"
    >
      <Stack spacing={2.5}>
        <Box>
          <AmountField
            label={hasOptions ? t('business.itemEdit.price.defaultPrice', 'Default price') : t('business.itemEdit.price.price', 'Price')}
            value={draft.base}
            currency={currency}
            problem={priceIssueFor(visible, { kind: 'base' })}
            onChange={(v) => edit(setBasePrice(draft, v))}
            testId="price-base"
          />
          <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
            {basePricingMode === COMMISSION_PRICING_MODE_INCLUDED
              ? commissionPercent != null
                ? t(
                    'business.itemEdit.price.includedPriceHintWithPct',
                    "Price buyers will see (includes Rendasua's {{pct}}% commission).",
                    { pct: commissionPercent }
                  )
                : t(
                    'business.itemEdit.price.includedPriceHint',
                    "Enter the price buyers will see. Rendasua's commission will be deducted from this price."
                  )
              : t(
                  'business.itemEdit.price.priceHint',
                  "Enter your price, without Rendasua's commission. We add our commission at checkout."
                )}
            {hasOptions
              ? ' ' + t('business.itemEdit.price.defaultHint', 'For the Default option, and for options without their own price. Changing it updates every location.')
              : ''}
          </Typography>
          {baseBreakdown != null ? (
            basePricingMode === COMMISSION_PRICING_MODE_INCLUDED && commissionPercent != null ? (
              <Box
                data-testid="price-included-breakdown"
                sx={{
                  mt: 1.5,
                  p: 2,
                  borderRadius: 2,
                  bgcolor: 'rgba(10, 79, 181, 0.06)',
                  border: 1,
                  borderColor: 'divider',
                }}
              >
                <Stack spacing={0.75}>
                  <Stack direction="row" justifyContent="space-between" spacing={2}>
                    <Typography variant="body2" color="text.secondary">
                      {t('business.itemEdit.price.priceShownToBuyer', 'Price buyers see')}
                    </Typography>
                    <Typography variant="body2" sx={{ fontWeight: 600 }}>
                      {money(baseBreakdown.buyerPrice)}
                    </Typography>
                  </Stack>
                  <Stack direction="row" justifyContent="space-between" spacing={2}>
                    <Typography variant="body2" color="text.secondary">
                      {t('business.itemEdit.price.rendasuaCommission', 'Rendasua commission ({{pct}}%)', {
                        pct: commissionPercent,
                      })}
                    </Typography>
                    <Typography variant="body2" sx={{ fontWeight: 600 }}>
                      {baseBreakdown.commissionAmount > 0 ? `−${money(baseBreakdown.commissionAmount)}` : money(0)}
                    </Typography>
                  </Stack>
                  <Stack
                    direction="row"
                    justifyContent="space-between"
                    alignItems="center"
                    spacing={2}
                    sx={{ pt: 0.75, borderTop: 1, borderColor: 'divider' }}
                  >
                    <Typography variant="subtitle2" sx={{ fontWeight: 700 }}>
                      {t('business.itemEdit.price.youReceive', 'You receive')}
                    </Typography>
                    <Typography variant="h6" sx={{ color: 'success.dark', fontWeight: 800, whiteSpace: 'nowrap' }}>
                      {money(baseBreakdown.merchantNet)}
                    </Typography>
                  </Stack>
                </Stack>
              </Box>
            ) : (
              <Box
                data-testid="price-buyers-will-see"
                sx={{ mt: 1.5, p: 2, borderRadius: 2, bgcolor: 'rgba(10, 79, 181, 0.08)', display: 'flex', alignItems: 'center', gap: 2 }}
              >
                <Box sx={{ flex: 1, minWidth: 0 }}>
                  <Typography variant="subtitle2" sx={{ color: 'primary.main', fontWeight: 700 }}>
                    {t('business.itemEdit.price.buyersWillSee', 'Buyers will see')}
                  </Typography>
                  <Typography variant="body2" sx={{ color: 'primary.main' }}>
                    {t('business.itemEdit.price.buyersWillSeeSub', 'Your price + Rendasua commission')}
                  </Typography>
                </Box>
                <Typography variant="h6" sx={{ color: 'primary.main', fontWeight: 800, whiteSpace: 'nowrap' }}>
                  {money(baseBreakdown.buyerPrice)}
                </Typography>
              </Box>
            )
          ) : null}
        </Box>

        <Divider />

        <Box>
          <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>
            {t('business.itemEdit.price.optionsTitle', 'Options')}
          </Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
            {hasOptions
              ? t('business.itemEdit.price.optionsHint', 'Sizes, colours or packs. Leave a price empty to use the Default price.')
              : t('business.itemEdit.price.optionsEmpty', 'Sell it in sizes, colours or packs? Add an option. Each has its own price and stock.')}
          </Typography>
          {hasOptions ? (
            <Stack direction="row" alignItems="center" sx={{ py: 1, borderBottom: 1, borderColor: 'divider' }}>
              <Typography sx={{ flex: 1 }}>{defaultLabel}</Typography>
              <Typography color="text.secondary">{money(parseAmount(draft.base))}</Typography>
            </Stack>
          ) : null}
          {variants.map((v) => (
            <Stack key={v.id} direction="row" spacing={1} alignItems="flex-start" sx={{ py: 1.5, borderBottom: 1, borderColor: 'divider' }}>
              <Box sx={{ flex: 1, minWidth: 0 }}>
                <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 1 }}>
                  <Typography noWrap>{v.name}</Typography>
                  {v.is_default ? (
                    <Chip size="small" color="primary" variant="outlined" label={t('business.itemEdit.price.shownFirst', 'Shown first')} />
                  ) : null}
                </Stack>
                <AmountField
                  label={t('business.itemEdit.price.optionPrice', 'Price')}
                  value={draft.options[v.id] ?? ''}
                  currency={currency}
                  problem={priceIssueFor(visible, { kind: 'option', variantId: v.id })}
                  emptyHint={t('business.itemEdit.price.sameAsDefault', { price: money(parseAmount(draft.base)), defaultValue: 'Same as Default · {{price}}' })}
                  onChange={(value) => edit(setOptionPrice(draft, v.id, value))}
                  testId={`price-option-${v.id}`}
                  buyerLine={draft.options[v.id] ?? ''}
                  buyerCurrency={item.currency}
                  pricingMode={basePricingMode}
                />
              </Box>
              <IconButton
                aria-label={t('business.itemEdit.price.optionActions', 'Option actions')}
                onClick={(e) => setMenu({ anchor: e.currentTarget, variant: v })}
                data-testid={`price-option-menu-${v.id}`}
                sx={{ mt: 3.5 }}
              >
                <MoreVertIcon />
              </IconButton>
            </Stack>
          ))}
          <Button variant="outlined" startIcon={<AddIcon />} sx={{ mt: 1.5 }} onClick={() => setWizard({ variant: null })} data-testid="price-add-option">
            {t('business.itemEdit.price.addOption', 'Add an option')}
          </Button>
        </Box>

        <Divider />

        {draft.locations.length ? (
          <Box>
            <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>
              {t('business.itemEdit.price.byLocationTitle', 'Price by location')}
            </Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
              {t('business.itemEdit.price.byLocationHint', 'Charge a different price at one location. Open it to change it.')}
            </Typography>
            {draft.locations.map((loc) => {
              const own = locationHasOwnPrices(draft, loc);
              const isOpen = expanded.has(loc.locationId);
              return (
                <Paper key={loc.locationId} variant="outlined" sx={{ mb: 1, overflow: 'hidden' }}>
                  <ButtonBase
                    onClick={() => toggle(loc.locationId)}
                    aria-expanded={isOpen}
                    data-testid={`price-location-${loc.locationId}`}
                    sx={{ width: '100%', justifyContent: 'flex-start', textAlign: 'left', px: 2, py: 1.25, gap: 1.5 }}
                  >
                    <PlaceOutlinedIcon fontSize="small" color="action" />
                    <Box sx={{ flex: 1, minWidth: 0 }}>
                      <Typography noWrap>{loc.locationName}</Typography>
                      <Typography variant="body2" color={own ? 'primary' : 'text.secondary'}>
                        {own ? t('business.itemEdit.price.ownPrices', 'Own prices here') : t('business.itemEdit.price.usualPrices', 'Usual prices')}
                        {' · '}
                        {money(effectivePrice(draft, loc, null))}
                      </Typography>
                    </Box>
                    {isOpen ? <ExpandLessIcon color="action" /> : <ExpandMoreIcon color="action" />}
                  </ButtonBase>
                  <Collapse in={isOpen} unmountOnExit>
                    <Stack spacing={2} sx={{ px: 2, pb: 2, pt: 1 }}>
                      <AmountField
                        label={hasOptions ? defaultLabel : t('business.itemEdit.price.priceHere', 'Price here')}
                        value={loc.base}
                        currency={currency}
                        problem={priceIssueFor(visible, { kind: 'location', locationId: loc.locationId })}
                        onChange={(v) => edit(setLocationBase(draft, loc.locationId, v))}
                        testId={`price-location-base-${loc.locationId}`}
                        buyerLine={loc.base}
                        buyerCurrency={item.currency}
                        pricingMode={modeForLocation(loc)}
                      />
                      {variants.map((v) => (
                        <AmountField
                          key={v.id}
                          label={v.name}
                          value={loc.overrides[v.id] ?? ''}
                          currency={currency}
                          problem={priceIssueFor(visible, { kind: 'override', locationId: loc.locationId, variantId: v.id })}
                          emptyHint={t('business.itemEdit.price.usualPrice', { price: money(inherited(loc, v.id)), defaultValue: 'Usual price · {{price}}' })}
                          onChange={(value) => edit(setLocationOverride(draft, loc.locationId, v.id, value))}
                          buyerLine={loc.overrides[v.id] ?? ''}
                          buyerCurrency={item.currency}
                          pricingMode={modeForLocation(loc)}
                        />
                      ))}
                      {own ? (
                        <Button
                          size="small"
                          sx={{ alignSelf: 'flex-start' }}
                          onClick={() => {
                            let next = setLocationBase(draft, loc.locationId, draft.base);
                            for (const v of variants) next = setLocationOverride(next, loc.locationId, v.id, '');
                            edit(next);
                          }}
                        >
                          {t('business.itemEdit.price.useUsual', 'Use the usual prices here')}
                        </Button>
                      ) : null}
                    </Stack>
                  </Collapse>
                </Paper>
              );
            })}
          </Box>
        ) : (
          <Typography variant="body2" color="text.secondary">
            {t('business.itemEdit.price.noLocations', 'Add the item to a location in Stock by location to sell it.')}
          </Typography>
        )}
      </Stack>

      <Menu anchorEl={menu?.anchor} open={menu != null} onClose={() => setMenu(null)}>
        <MenuItem
          onClick={() => {
            setWizard({ variant: menu?.variant ?? null });
            setMenu(null);
          }}
        >
          <ListItemIcon>
            <EditOutlinedIcon fontSize="small" />
          </ListItemIcon>
          <ListItemText>{t('business.itemEdit.price.editOption', 'Edit name and photos')}</ListItemText>
        </MenuItem>
        {menu && !menu.variant.is_default ? (
          <MenuItem
            onClick={() => {
              const id = menu.variant.id;
              setMenu(null);
              void setDefaultVariant(id)
                .then(onReload)
                .catch(() => onMessage(t('common.error', 'Something went wrong'), 'error'));
            }}
          >
            <ListItemIcon>
              <ArrowUpwardIcon fontSize="small" />
            </ListItemIcon>
            <ListItemText>{t('business.itemEdit.price.showFirst', 'Show first to customers')}</ListItemText>
          </MenuItem>
        ) : null}
        <MenuItem
          onClick={() => {
            setDeleting(menu?.variant ?? null);
            setMenu(null);
          }}
        >
          <ListItemIcon>
            <DeleteOutlineIcon fontSize="small" color="error" />
          </ListItemIcon>
          <ListItemText>{t('business.itemEdit.price.deleteOption', 'Delete option')}</ListItemText>
        </MenuItem>
      </Menu>

      {wizard ? (
        <VariantWizardDialog
          open
          pricingMode={basePricingMode}
          itemId={item.id}
          parentItem={{
            name: item.name,
            price: item.price,
            currency: item.currency,
            weight: item.weight,
            weight_unit: item.weight_unit,
            dimensions: item.dimensions,
            color: item.color,
          }}
          initial={wizard.variant}
          siblingSkus={(withVariants.item_variants ?? [])
            .filter((v) => v.id !== wizard.variant?.id)
            .map((v) => v.sku)
            .filter((sku): sku is string => Boolean(sku))}
          onClose={() => setWizard(null)}
          onSaved={() => {
            setWizard(null);
            onReload();
          }}
        />
      ) : null}

      <ConfirmationModal
        open={deleting != null}
        title={t('business.itemEdit.price.deleteOptionTitle', 'Delete this option?')}
        message={t('business.itemEdit.price.deleteOptionBody', {
          name: deleting?.name ?? '',
          defaultValue: '{{name}}, its photos and its stock will be removed.',
        })}
        confirmText={t('business.itemEdit.price.deleteOption', 'Delete option')}
        cancelText={t('business.itemEdit.cancel', 'Cancel')}
        confirmColor="error"
        onConfirm={() => {
          const target = deleting;
          setDeleting(null);
          if (!target) return;
          void deleteVariant(target.id)
            .then((ok) => {
              onMessage(
                ok ? t('business.itemEdit.price.optionDeleted', 'Option deleted') : t('common.error', 'Something went wrong'),
                ok ? 'success' : 'error'
              );
              onReload();
            })
            .catch(() => onMessage(t('common.error', 'Something went wrong'), 'error'));
        }}
        onCancel={() => setDeleting(null)}
      />

      <Paper variant="outlined" sx={{ p: 2, mt: 2, borderRadius: 2 }} data-testid="web-item-offer-settings">
        <Typography variant="subtitle1" fontWeight={700} gutterBottom>
          {t('priceNegotiation.itemSettings.title', 'Receive offers on this item')}
        </Typography>
        {negItem.is_cooked_food ? (
          <Typography variant="body2" color="text.secondary">
            {t('priceNegotiation.locationSettings.restaurantExcluded', 'Restaurant items never accept offers.')}
          </Typography>
        ) : (
          <Stack spacing={1.5}>
            <RadioGroup
              value={negotiationChoice}
              onChange={(e) => {
                setNegotiationChoice(e.target.value as 'default' | 'allow' | 'disallow');
                setNegChoiceDirty(true);
              }}
            >
              <FormControlLabel
                value="default"
                control={<Radio size="small" />}
                label={
                  <Box>
                    <Typography variant="body2" fontWeight={600}>
                      {t('priceNegotiation.itemSettings.useLocationDefault', 'Use location default')}
                    </Typography>
                    <Typography variant="caption" color="text.secondary">
                      {t('priceNegotiation.itemSettings.useLocationDefaultSub', 'Follows the location’s offer setting.')}
                    </Typography>
                  </Box>
                }
              />
              <FormControlLabel
                value="allow"
                control={<Radio size="small" />}
                label={
                  <Box>
                    <Typography variant="body2" fontWeight={600}>
                      {t('priceNegotiation.itemSettings.allow', 'Allow offers on this item')}
                    </Typography>
                    <Typography variant="caption" color="text.secondary">
                      {t('priceNegotiation.itemSettings.allowSub', 'Works even if the location default is off.')}
                    </Typography>
                  </Box>
                }
              />
              <FormControlLabel
                value="disallow"
                control={<Radio size="small" />}
                label={
                  <Box>
                    <Typography variant="body2" fontWeight={600}>
                      {t('priceNegotiation.itemSettings.disallow', 'Don’t allow offers on this item')}
                    </Typography>
                    <Typography variant="caption" color="text.secondary">
                      {t('priceNegotiation.itemSettings.disallowSub', 'Buyers can only order at your listed price.')}
                    </Typography>
                  </Box>
                }
              />
            </RadioGroup>

            {negotiationChoice !== 'disallow' ? (
              <TextField
                size="small"
                fullWidth
                label={t('priceNegotiation.itemSettings.minPriceLabel', 'Minimum price (optional)')}
                value={minOfferInput}
                onChange={(e) => {
                  setMinOfferInput(e.target.value);
                  setNegMinDirty(true);
                }}
                helperText={t(
                  'priceNegotiation.itemSettings.minPriceHint',
                  'Only you can see this. Lower offers are declined politely. Leave blank for no minimum.'
                )}
                InputProps={{
                  endAdornment: <InputAdornment position="end">{currency}</InputAdornment>,
                }}
                inputProps={{ inputMode: 'decimal', 'data-testid': 'web-item-min-negotiable-price' }}
              />
            ) : null}
          </Stack>
        )}
      </Paper>
      {withdrawDialog}
    </ItemEditDrawer>
  );
}
