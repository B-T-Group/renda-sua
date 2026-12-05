import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import CheckIcon from '@mui/icons-material/Check';
import Inventory2OutlinedIcon from '@mui/icons-material/Inventory2Outlined';
import LocalShippingOutlinedIcon from '@mui/icons-material/LocalShippingOutlined';
import PaymentsOutlinedIcon from '@mui/icons-material/PaymentsOutlined';
import PercentOutlinedIcon from '@mui/icons-material/PercentOutlined';
import RestaurantOutlinedIcon from '@mui/icons-material/RestaurantOutlined';
import StorefrontOutlinedIcon from '@mui/icons-material/StorefrontOutlined';
import { Box, Chip, InputAdornment, Paper, Stack, Switch, TextField, Typography } from '@mui/material';
import React, { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useAppealWithdrawConfirm } from '../../../hooks/useAppealWithdrawConfirm';
import { useIsStripeRail } from '../../../hooks/useIsStripeRail';
import type { CreateItemData, Item } from '../../../hooks/useItems';
import { patchItemWithAppealConfirm } from '../../../utils/itemEditSave';
import {
  buildDeliveryPayload,
  deliveryContext,
  deliveryErrors,
  deliveryValuesFromItem,
  isFood,
  type DeliveryError,
  type DeliveryItemLike,
  type DeliveryValues,
} from '../../../utils/items/itemDeliveryForm';
import ExportMarketsField from '../ExportMarketsField';
import ProductTaxCategorySelect from '../ProductTaxCategorySelect';
import { ItemEditDrawer } from './ItemEditDrawer';

type Props = {
  open: boolean;
  item: Item;
  note?: string | null;
  /** Home country (ISO-2), left out of the export markets. */
  homeCountry?: string | null;
  onClose: () => void;
  onSaved: () => void;
  updateItem: (id: string, data: Partial<CreateItemData>) => Promise<unknown>;
};

function currencyLabel(currency?: string | null): string {
  const code = (currency || 'XAF').toUpperCase();
  return code === 'XAF' || code === 'XOF' ? 'FCFA' : code;
}

function GroupTitle({ children }: { children: React.ReactNode }) {
  return (
    <Typography variant="subtitle2" color="text.secondary" sx={{ fontWeight: 700, mt: 1 }}>
      {children}
    </Typography>
  );
}

type RowProps = {
  icon: React.ReactNode;
  title: string;
  hint?: string;
  checked?: boolean;
  onChange?: (next: boolean) => void;
  testId: string;
  info?: boolean;
  children?: React.ReactNode;
};

/** One option: icon, title, one-line hint and a switch; extra fields open underneath when it is on. */
function OptionRow({ icon, title, hint, checked, onChange, testId, info, children }: RowProps) {
  return (
    <Paper
      variant="outlined"
      data-testid={testId}
      sx={{ px: 2, py: 1.5, borderRadius: 2, bgcolor: info ? 'action.hover' : 'background.paper' }}
    >
      <Stack direction="row" spacing={1.5} alignItems="center">
        <Box sx={{ color: 'primary.main', display: 'flex' }}>{icon}</Box>
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <Typography variant="body2" sx={{ fontWeight: 700 }}>
            {title}
          </Typography>
          {hint ? (
            <Typography variant="caption" color="text.secondary" display="block">
              {hint}
            </Typography>
          ) : null}
        </Box>
        {info ? (
          <CheckCircleIcon color="success" fontSize="small" />
        ) : (
          <Switch
            checked={checked === true}
            onChange={(e) => onChange?.(e.target.checked)}
            inputProps={{ 'aria-label': title, 'data-testid': `${testId}-switch` } as React.InputHTMLAttributes<HTMLInputElement>}
          />
        )}
      </Stack>
      {children ? <Box sx={{ mt: 1.5, pl: { xs: 0, sm: 4.5 } }}>{children}</Box> : null}
    </Paper>
  );
}

/** Delivery & payment: how customers get the item, how they pay, order limits, handling, cooked dish and export. */
export function ItemDeliveryDrawer({ open, item, note, homeCountry, onClose, onSaved, updateItem }: Props) {
  const { t } = useTranslation();
  const { isStripeRail } = useIsStripeRail();
  const { confirmWithdraw, dialog: withdrawDialog } = useAppealWithdrawConfirm();
  const source = item as unknown as DeliveryItemLike;
  const ctx = useMemo(() => deliveryContext(source, isStripeRail), [source, isStripeRail]);
  const [values, setValues] = useState<DeliveryValues>(() => deliveryValuesFromItem(source));
  const [showErrors, setShowErrors] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setValues(deliveryValuesFromItem(source));
    setShowErrors(false);
    setError(null);
  }, [open, source]);

  const patch = (next: Partial<DeliveryValues>) => {
    setError(null);
    setValues((v) => ({ ...v, ...next }));
  };
  const problems = deliveryErrors(values, ctx);
  const has = (key: DeliveryError) => showErrors && problems.includes(key);
  const food = isFood(values, ctx);
  const currency = currencyLabel(ctx.currency);
  const d = (key: string, fallback: string) => t(`business.itemEdit.delivery.${key}`, fallback);
  const errorText = (key: DeliveryError, fallback: string) => t(`business.itemEdit.delivery.errors.${key}`, fallback);

  const save = async () => {
    if (problems.length > 0) {
      setShowErrors(true);
      setError(d('errors.fix', 'Check the highlighted field.'));
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const saved = await patchItemWithAppealConfirm(
        updateItem,
        item.id,
        buildDeliveryPayload(values, ctx) as Partial<CreateItemData>,
        confirmWithdraw
      );
      if (!saved.ok) return;
      onSaved();
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : d('saveFailed', 'Couldn’t save. Try again.'));
    } finally {
      setSaving(false);
    }
  };

  const handling: Array<{ key: 'fragile' | 'perishable' | 'specialHandling'; label: string }> = [
    { key: 'fragile', label: d('fragile', 'Fragile') },
    { key: 'perishable', label: d('perishable', 'Perishable') },
    { key: 'specialHandling', label: d('specialHandling', 'Handle with care') },
  ];

  return (
    <ItemEditDrawer
      open={open}
      title={t('business.itemEdit.sections.delivery', 'Delivery & payment')}
      onClose={onClose}
      onSave={() => void save()}
      saving={saving}
      note={note}
      error={error}
      testId="item-delivery-drawer"
    >
      <Stack spacing={1.5}>
        <GroupTitle>{d('howTitle', 'How customers get it')}</GroupTitle>
        <OptionRow
          info
          icon={<LocalShippingOutlinedIcon />}
          title={d('rendasua', 'Delivery by Rendasua')}
          hint={d('rendasuaHint', 'Always on where we deliver. Nothing to set up.')}
          testId="delivery-rendasua"
        />
        <OptionRow
          icon={<StorefrontOutlinedIcon />}
          title={d('pickup', 'Store pickup')}
          hint={d('pickupHint', 'Customers collect it at your store and pay there.')}
          checked={values.pickup}
          onChange={(pickup) => patch({ pickup })}
          testId="delivery-pickup"
        />
        <OptionRow
          icon={<Inventory2OutlinedIcon />}
          title={d('shipping', 'Shipping')}
          hint={d('shippingHint', 'Send it by courier for a fixed price.')}
          checked={values.shipping}
          onChange={(shipping) => patch({ shipping })}
          testId="delivery-shipping"
        >
          {values.shipping ? (
            <TextField
              size="small"
              fullWidth
              label={d('shippingPrice', 'Shipping price')}
              value={values.shippingPrice}
              onChange={(e) => patch({ shippingPrice: e.target.value.replace(/[^0-9.,]/g, '') })}
              error={has('shippingPrice')}
              helperText={
                has('shippingPrice')
                  ? errorText('shippingPrice', 'Enter a shipping price. Use 0 for free shipping.')
                  : d('shippingFree', 'Use 0 for free shipping.')
              }
              inputProps={{ inputMode: 'decimal', 'data-testid': 'delivery-shipping-price' }}
              InputProps={{ endAdornment: <InputAdornment position="end">{currency}</InputAdornment> }}
            />
          ) : null}
        </OptionRow>

        <GroupTitle>{d('payTitle', 'Payment')}</GroupTitle>
        {!ctx.isStripeRail ? (
          <OptionRow
            icon={<PaymentsOutlinedIcon />}
            title={d('payAtDelivery', 'Pay at delivery')}
            hint={d('payAtDeliveryHint', 'Customers can pay when the item reaches them.')}
            checked={values.payAtDelivery}
            onChange={(payAtDelivery) => patch({ payAtDelivery })}
            testId="delivery-pay-at-delivery"
          />
        ) : null}
        {!food ? (
          <OptionRow
            icon={<PercentOutlinedIcon />}
            title={d('deposit', 'Ask for a deposit')}
            hint={d('depositHint', 'Customers who pay at delivery or pickup pay part of the price first.')}
            checked={values.deposit}
            onChange={(deposit) => patch({ deposit })}
            testId="delivery-deposit"
          >
            {values.deposit ? (
              <TextField
                size="small"
                label={d('depositPercent', 'Deposit')}
                value={values.depositPercent}
                onChange={(e) => patch({ depositPercent: e.target.value.replace(/[^0-9]/g, '') })}
                error={has('depositPercent')}
                helperText={
                  has('depositPercent')
                    ? errorText('depositPercent', 'Enter a whole number from 1 to 25.')
                    : d('depositRange', 'From 1 to 25%.')
                }
                sx={{ maxWidth: 220 }}
                inputProps={{ inputMode: 'numeric', 'data-testid': 'delivery-deposit-percent' }}
                InputProps={{ endAdornment: <InputAdornment position="end">%</InputAdornment> }}
              />
            ) : null}
          </OptionRow>
        ) : null}
        {ctx.isStripeRail ? (
          <ProductTaxCategorySelect value={values.taxCodeId ?? ''} onChange={(taxCodeId) => patch({ taxCodeId })} />
        ) : null}

        <GroupTitle>{d('limitsTitle', 'Quantity per order')}</GroupTitle>
        <Stack direction="row" spacing={2} alignItems="flex-start">
          {!food ? (
            <TextField
              size="small"
              fullWidth
              label={d('minQty', 'Minimum')}
              value={values.minQty}
              onChange={(e) => patch({ minQty: e.target.value.replace(/[^0-9]/g, '') })}
              error={has('minQty')}
              helperText={has('minQty') ? errorText('minQty', 'Enter 1 or more.') : ' '}
              inputProps={{ inputMode: 'numeric', 'data-testid': 'delivery-min' }}
            />
          ) : null}
          <TextField
            size="small"
            fullWidth
            label={d('maxQty', 'Maximum')}
            placeholder={d('noLimit', 'No limit')}
            value={values.maxQty}
            onChange={(e) => patch({ maxQty: e.target.value.replace(/[^0-9]/g, '') })}
            error={has('maxQty')}
            helperText={
              has('maxQty')
                ? errorText('maxQty', 'Enter a number at least as big as the minimum, or leave it empty.')
                : d('maxHint', 'Leave empty for no limit.')
            }
            InputLabelProps={{ shrink: true }}
            inputProps={{ inputMode: 'numeric', 'data-testid': 'delivery-max' }}
          />
        </Stack>

        <GroupTitle>{d('handlingTitle', 'Tell the delivery agent')}</GroupTitle>
        <Stack direction="row" flexWrap="wrap" useFlexGap spacing={1}>
          {handling.map(({ key, label }) => {
            const on = values[key];
            return (
              <Chip
                key={key}
                label={label}
                icon={on ? <CheckIcon /> : undefined}
                color={on ? 'primary' : 'default'}
                variant={on ? 'filled' : 'outlined'}
                onClick={() => patch({ [key]: !on } as Partial<DeliveryValues>)}
                aria-pressed={on}
                data-testid={`delivery-${key}`}
              />
            );
          })}
        </Stack>

        <GroupTitle>{d('dishTitle', 'Cooked dish')}</GroupTitle>
        <OptionRow
          icon={<RestaurantOutlinedIcon />}
          title={d('cookedFood', 'This is a cooked dish')}
          hint={d('cookedFoodHint', 'It gets serving hours per location, and you can mark it sold out for the day.')}
          checked={values.cookedFood}
          onChange={(cookedFood) => patch({ cookedFood })}
          testId="delivery-cooked"
        >
          {food ? (
            <TextField
              size="small"
              label={d('prepMinutes', 'Preparation time')}
              value={values.prepMinutes}
              onChange={(e) => patch({ prepMinutes: e.target.value.replace(/[^0-9]/g, '') })}
              error={has('prepMinutes')}
              helperText={
                has('prepMinutes')
                  ? errorText('prepMinutes', 'Enter a number of minutes from 0 to 1440.')
                  : d('prepHint', 'Roughly how long it takes to cook.')
              }
              sx={{ maxWidth: 260 }}
              inputProps={{ inputMode: 'numeric', 'data-testid': 'delivery-prep' }}
              InputProps={{ endAdornment: <InputAdornment position="end">{d('minutes', 'min')}</InputAdornment> }}
            />
          ) : null}
        </OptionRow>

        <GroupTitle>{d('exportTitle', 'Selling abroad')}</GroupTitle>
        <Paper variant="outlined" sx={{ px: 2, py: 1, borderRadius: 2 }} data-testid="delivery-export">
          <ExportMarketsField
            exportAvailable={values.exportAvailable}
            selectedCountryCodes={values.exportMarkets}
            excludeCountryCodes={homeCountry ? [homeCountry] : []}
            disabled={saving}
            onExportAvailableChange={(exportAvailable) => patch({ exportAvailable })}
            onMarketsChange={(exportMarkets) => patch({ exportMarkets })}
          />
        </Paper>
      </Stack>
      {withdrawDialog}
    </ItemEditDrawer>
  );
}
