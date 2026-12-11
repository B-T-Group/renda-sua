import { CheckCircle, TableRestaurant } from '@mui/icons-material';
import {
  Alert,
  Box,
  Button,
  ButtonBase,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  InputAdornment,
  Link,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { isFoodCategoryName } from '../../../constants/food';
import {
  readyInMinutesToSend,
  readyInRequired,
} from '../../../utils/goodsReadyIn';
import {
  ConfirmOrderData,
  OrderStatusChangeResponse,
} from '../../../hooks/useBackendOrders';
import type { OrderData } from '../../../hooks/useOrderById';
import type { FoodConfirmationStockUpdate } from '../../../types/food';
import {
  isNonFoodAsapReadyInOrder,
  isStorePayAfterConfirmOrder,
} from '../../../utils/cookedFoodOrder';
import { PAY_AFTER_GOODS_UNPAID_CANCEL_MINUTES } from '../../../utils/payAfterConfirm';
import {
  ORDER_TABLE_MAX_LENGTH,
  orderTakesTable,
  tableCore,
  tableErrorCopy,
} from '../../../utils/orderTable';
import {
  locationTableErrorCopy,
  resolveTablePick,
  type TablePick,
} from '../../../utils/locationTables';
import {
  locationTablesApi,
  locationTablesCache,
  useLocationTables,
} from '../../../hooks/useLocationTables';
import type { LocationTable } from '../../../types/locationTables';
import { LocationTablePicker } from '../tables/LocationTablePicker';
import { brandTokens } from '../../../theme/brandTokens';
import { EatInIllustration } from '../../orders/EatInIllustration';
import { TakeOutIllustration } from '../../orders/TakeOutIllustration';
import { foodServiceStyle } from '../../../utils/cookedFoodOrder';
import { useOptionalUserProfileContext } from '../../../contexts/UserProfileContext';
import FoodOrderStockPrompt, { type FoodOrderLine } from './FoodOrderStockPrompt';
import { CookedFoodReadyClockIllustration } from './CookedFoodReadyClockIllustration';
import { CookedFoodWaitPaymentIllustration } from './CookedFoodWaitPaymentIllustration';

const PRESET_MINUTES = [15, 30, 45, 60] as const;
const MIN_CUSTOM = 5;
const MAX_CUSTOM = 180;

interface CookedFoodConfirmOrderModalProps {
  open: boolean;
  order: OrderData | null;
  onClose: () => void;
  onConfirm: (data: ConfirmOrderData) => Promise<OrderStatusChangeResponse>;
  loading?: boolean;
}

const CookedFoodConfirmOrderModal: React.FC<CookedFoodConfirmOrderModalProps> = ({
  open,
  order,
  onClose,
  onConfirm,
  loading = false,
}) => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  // Delegates can't open location settings, so they don't get the setup link.
  const isDelegate = useOptionalUserProfileContext()?.activeDelegation != null;
  const [step, setStep] = useState<1 | 2>(1);
  const [selectedMinutes, setSelectedMinutes] = useState<number | 'custom'>(30);
  // Goods only: the business chose to mark the order ready itself (no ready time sent).
  const [markMyself, setMarkMyself] = useState(false);
  const [customMinutes, setCustomMinutes] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [foodStockUpdates, setFoodStockUpdates] = useState<
    Record<string, FoodConfirmationStockUpdate>
  >({});
  const [noTable, setNoTable] = useState(false);
  const [table, setTable] = useState('');
  const [pick, setPick] = useState<TablePick>(null);
  const [adding, setAdding] = useState(false);
  const takesTable =
    !!order && orderTakesTable(order) && !isStorePayAfterConfirmOrder(order as any);
  // Loaded only when this modal opens for an eat-in order; cached per location.
  const { tables, loading: tablesLoading } = useLocationTables(
    order?.business_location_id,
    open && takesTable
  );
  const hasTables = (tables?.length ?? 0) > 0;
  const resolvedTable = resolveTablePick(hasTables ? pick : null, table, tables ?? []);

  const addToTables = useCallback(
    async (name: string) => {
      const locationId = order?.business_location_id;
      if (!locationId) return;
      setAdding(true);
      setError('');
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
    },
    [order?.business_location_id, t]
  );

  const foodLines: FoodOrderLine[] = useMemo(
    () =>
      (order?.order_items ?? [])
        .filter((line) => {
          if (line.item?.is_cooked_food === true) return true;
          if (line.item?.is_cooked_food === false) return false;
          return isFoodCategoryName(
            line.item?.item_sub_category?.item_category?.name
          );
        })
        .map((line) => ({
          order_item_id: line.id,
          name: line.item_name || line.item?.name || '',
          quantity: line.quantity,
        })),
    [order?.order_items]
  );

  // Non-food ASAP order: same ready-time step, no cooking or pay-after wording.
  const goodsReadyIn = order ? isNonFoodAsapReadyInOrder(order as any) : false;
  const goodsLines: FoodOrderLine[] = useMemo(
    () =>
      goodsReadyIn
        ? (order?.order_items ?? []).map((line) => ({
            order_item_id: line.id,
            name: line.item_name || line.item?.name || '',
            quantity: line.quantity,
          }))
        : [],
    [goodsReadyIn, order?.order_items]
  );

  useEffect(() => {
    if (!open) return;
    setStep(1);
    setSelectedMinutes(30);
    setMarkMyself(false);
    setCustomMinutes('');
    setError('');
    setFoodStockUpdates({});
    setNoTable(false);
    setTable('');
    setPick(null);
  }, [open, order?.id]);

  // Flagged-location goods: no ready-in prompt; explain pay-after + 45-min auto-cancel.
  const storePayAfter = order ? isStorePayAfterConfirmOrder(order as any) : false;

  const resolveReadyMinutes = useCallback((): number | null => {
    if (selectedMinutes !== 'custom') return selectedMinutes;
    const parsed = Number.parseInt(customMinutes, 10);
    if (!Number.isFinite(parsed)) return null;
    if (parsed < MIN_CUSTOM || parsed > MAX_CUSTOM) return null;
    return parsed;
  }, [customMinutes, selectedMinutes]);

  const handleConfirmReady = useCallback(async (eatInUnavailable = false, skipTable = false) => {
    setError('');
    const readyInInput = {
      storePayAfter,
      markMyself,
      goods: order ? isNonFoodAsapReadyInOrder(order as any) : false,
    };
    const readyInMinutes = readyInMinutesToSend({
      ...readyInInput,
      minutes: resolveReadyMinutes(),
    });
    if (readyInRequired(readyInInput) && readyInMinutes == null) {
      setError(
        t(
          'orders.cookedFood.invalidReadyMinutes',
          'Enter a ready time between {{min}} and {{max}} minutes.',
          { min: MIN_CUSTOM, max: MAX_CUSTOM }
        )
      );
      return;
    }
    if (!order) {
      setError(t('orders.confirmModal.noOrder', 'No order selected'));
      return;
    }
    const chosen =
      !eatInUnavailable && !skipTable && orderTakesTable(order) ? resolvedTable : null;
    const tableLabel = chosen?.label ?? null;
    const tableId = chosen?.tableId ?? null;
    setSubmitting(true);
    try {
      const payload: ConfirmOrderData = {
        orderId: order.id,
        ...(readyInMinutes != null ? { ready_in_minutes: readyInMinutes } : {}),
        ...(eatInUnavailable ? { eat_in_unavailable: true } : {}),
        ...(tableLabel ? { table_label: tableLabel } : {}),
        ...(tableId ? { table_id: tableId } : {}),
      };
      const stockUpdates = Object.values(foodStockUpdates);
      if (stockUpdates.length > 0) {
        payload.food_stock_updates = stockUpdates;
      }
      const result = await onConfirm(payload);
      if (eatInUnavailable) setNoTable(true);
      if (result?.pay_after_merchant_confirm) {
        setStep(2);
      } else {
        onClose();
      }
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code;
      if (code === 'TABLE_NOT_AT_LOCATION' && order.business_location_id) {
        void locationTablesCache.load(order.business_location_id).catch(() => undefined);
      }
      const tableCopy = tableErrorCopy(code) ?? locationTableErrorCopy(code);
      const message = tableCopy
        ? t(tableCopy.key, tableCopy.fallback)
        : (err as { message?: string })?.message ||
          t('orders.confirmModal.confirmError', 'Failed to confirm order');
      setError(message);
    } finally {
      setSubmitting(false);
    }
  }, [foodStockUpdates, onClose, onConfirm, order, resolveReadyMinutes, resolvedTable, storePayAfter, markMyself, t]);

  if (!order) return null;

  const busy = loading || submitting;
  const isPickup = order.fulfillment_method === 'pickup';
  const serviceStyle = foodServiceStyle(order);
  const manualReady = goodsReadyIn && markMyself;
  const readyMinutes = manualReady ? null : resolveReadyMinutes();
  // Eat-in: the table comes first, above the fold (Samuel, 2026-12-09).
  const tableFirst = step === 1 && !storePayAfter && orderTakesTable(order);
  const typedTable = resolvedTable?.label ?? null;
  const serviceLabel =
    serviceStyle === 'eat_in'
      ? t('orders.eatIn.eatIn', 'Eat in')
      : serviceStyle === 'take_out'
        ? t('orders.eatIn.takeOut', 'Take out')
        : isPickup
          ? t('orders.cookedFood.pickup', 'Pickup')
          : t('orders.cookedFood.delivery', 'Delivery');

  return (
    <Dialog open={open} onClose={busy ? undefined : onClose} maxWidth="sm" fullWidth>
      <DialogTitle sx={{ pb: 1 }}>
        <Typography variant="overline" color="text.secondary">
          {t('orders.cookedFood.orderLabel', 'Order #{{number}}', {
            number: order.order_number,
          })}
          {' · '}
          {serviceLabel}
        </Typography>
        <Typography variant="h6">
          {tableFirst
            ? t('orders.eatInTable.confirmTitle', 'Confirm eat-in order')
            : storePayAfter
            ? step === 1
              ? t('orders.payAfterConfirm.business.confirmTitle', 'Confirm this order')
              : t('orders.payAfterConfirm.business.waitPaymentTitle', 'Wait for payment before preparing')
            : step === 1
              ? t('orders.cookedFood.confirmTitle', 'When will it be ready?')
              : t('orders.cookedFood.waitPaymentTitle', 'Do not start cooking yet')}
        </Typography>
      </DialogTitle>

      <DialogContent>
        {tableFirst ? (
          <TableFirstCard
            value={table}
            onChange={setTable}
            disabled={busy}
            typedTable={typedTable}
            tables={hasTables ? tables : null}
            loadingTables={tablesLoading && tables == null}
            pick={pick}
            onPick={setPick}
            onAddToTables={addToTables}
            adding={adding}
            onSetupTables={
              order.business_location_id && !isDelegate
                ? () => {
                    onClose();
                    navigate(`/business/locations/${order.business_location_id}#tables`);
                  }
                : undefined
            }
          />
        ) : null}
        {serviceStyle && step === 1 && !tableFirst ? (
          <Stack alignItems="center" sx={{ mb: 1 }}>
            {serviceStyle === 'eat_in' ? <EatInIllustration /> : <TakeOutIllustration />}
          </Stack>
        ) : null}
        {storePayAfter ? (
          step === 1 ? (
            <StoreConfirmStep error={error} />
          ) : (
            <StoreWaitPaymentStep isPickup={isPickup} />
          )
        ) : step === 1 ? (
          <ReadyTimeStep
            compact={tableFirst}
            payAfter={order.pay_after_merchant_confirm === true}
            goods={goodsReadyIn}
            markMyself={markMyself}
            onMarkMyself={setMarkMyself}
            lines={goodsReadyIn ? goodsLines : foodLines}
            selectedMinutes={selectedMinutes}
            customMinutes={customMinutes}
            readyMinutes={readyMinutes}
            busy={busy}
            error={error}
            foodStockUpdates={foodStockUpdates}
            onSelect={setSelectedMinutes}
            onCustomChange={setCustomMinutes}
            onStockChange={setFoodStockUpdates}
          />
        ) : (
          <WaitPaymentStep isPickup={isPickup} noTable={noTable} />
        )}
      </DialogContent>

      <DialogActions sx={{ p: 2, flexDirection: 'column', alignItems: 'stretch' }}>
        {tableFirst ? (
          <TableFirstActions
            busy={busy}
            readyMinutes={readyMinutes}
            typedTable={typedTable}
            onClose={onClose}
            onConfirm={() => void handleConfirmReady(false)}
            onConfirmWithout={() => {
              setPick(null);
              void handleConfirmReady(false, true);
            }}
            onNoTable={() => void handleConfirmReady(true)}
          />
        ) : step === 1 ? (
          <ConfirmActions
            busy={busy}
            readyMinutes={storePayAfter || manualReady ? 0 : readyMinutes}
            plain={storePayAfter || manualReady}
            onClose={onClose}
            showNoTable={order.eat_in === true}
            onNoTable={() => void handleConfirmReady(true)}
            onConfirm={() => void handleConfirmReady(false)}
          />
        ) : (
          <WaitActions
            storePayAfter={storePayAfter}
            onDashboard={() => navigate('/dashboard')}
            onOrders={() => navigate('/orders?queue=prep')}
          />
        )}
      </DialogActions>
    </Dialog>
  );
};

function ReadyTimeStep({
  compact = false,
  payAfter = false,
  goods = false,
  markMyself = false,
  onMarkMyself,
  lines,
  selectedMinutes,
  customMinutes,
  readyMinutes,
  busy,
  error,
  foodStockUpdates,
  onSelect,
  onCustomChange,
  onStockChange,
}: {
  /** Eat-in with the table card above: no clock or long hint, a "Ready in" heading. */
  compact?: boolean;
  payAfter?: boolean;
  /** Non-food order: hint says the order marks itself ready; no stock prompt. */
  goods?: boolean;
  /** Goods only: "I'll mark it ready myself" is chosen. */
  markMyself?: boolean;
  onMarkMyself?: (value: boolean) => void;
  lines: FoodOrderLine[];
  selectedMinutes: number | 'custom';
  customMinutes: string;
  readyMinutes: number | null;
  busy: boolean;
  error: string;
  foodStockUpdates: Record<string, FoodConfirmationStockUpdate>;
  onSelect: (value: number | 'custom') => void;
  onCustomChange: (value: string) => void;
  onStockChange: (updates: Record<string, FoodConfirmationStockUpdate>) => void;
}) {
  const { t } = useTranslation();
  return (
    <Stack spacing={2} sx={compact ? { mt: 2 } : undefined}>
      {compact ? (
        <StepHeading step={2} title={t('orders.eatInTable.readyInTitle', 'Ready in')} />
      ) : (
        <>
          <CookedFoodReadyClockIllustration />
          <DishSummary lines={lines} />
          <Typography variant="body2" color="text.secondary" textAlign="center">
            {goods
              ? t(
                  'orders.goodsReadyIn.hint',
                  'Choose how long you need. We mark the order ready for you when the time is up. You can also mark it ready sooner.'
                )
              : t(
                  'orders.cookedFood.readyHint',
                  'Tell the client how long you need. They pay after you confirm. Start cooking only after that payment arrives.'
                )}
          </Typography>
        </>
      )}
      <ReadyMinuteGrid
        compact={compact}
        selected={markMyself ? null : selectedMinutes}
        disabled={busy}
        onSelect={(value) => {
          onMarkMyself?.(false);
          onSelect(value);
        }}
      />
      {goods ? (
        <ManualReadyOption
          selected={markMyself}
          disabled={busy}
          onPress={() => onMarkMyself?.(!markMyself)}
        />
      ) : null}
      {compact && payAfter ? (
        <Typography variant="body2" color="text.secondary">
          {t(
            'orders.eatInTable.readyInHint',
            'The customer pays after you confirm. Start cooking when the payment arrives.'
          )}
        </Typography>
      ) : null}
      {selectedMinutes === 'custom' && !markMyself ? (
        <TextField
          type="number"
          label={t('orders.cookedFood.customMinutes', 'Minutes until ready')}
          value={customMinutes}
          onChange={(e) => onCustomChange(e.target.value.replace(/\D/g, ''))}
          helperText={t('orders.cookedFood.customHelp', 'Whole number from {{min}} to {{max}}.', {
            min: MIN_CUSTOM,
            max: MAX_CUSTOM,
          })}
          inputProps={{ min: MIN_CUSTOM, max: MAX_CUSTOM }}
          disabled={busy}
          fullWidth
        />
      ) : null}
      {readyMinutes != null && !compact && !markMyself ? (
        <Typography variant="subtitle1" textAlign="center" fontWeight={700}>
          {t('orders.cookedFood.readyIn', 'Ready in {{m}} minutes', { m: readyMinutes })}
        </Typography>
      ) : null}
      <FoodOrderStockPrompt
        lines={goods ? [] : lines}
        updates={foodStockUpdates}
        onChange={onStockChange}
        disabled={busy}
      />
      {error ? <Alert severity="error">{error}</Alert> : null}
    </Stack>
  );
}

function DishSummary({ lines }: { lines: FoodOrderLine[] }) {
  if (lines.length === 0) return null;
  return (
    <Stack spacing={0.5}>
      {lines.map((line) => (
        <Typography key={line.order_item_id} variant="body1" textAlign="center" fontWeight={600}>
          {line.quantity}× {line.name}
        </Typography>
      ))}
    </Stack>
  );
}

/** Goods only: confirm without a ready time; the business marks the order ready itself. */
function ManualReadyOption({
  selected,
  disabled,
  onPress,
}: {
  selected: boolean;
  disabled: boolean;
  onPress: () => void;
}) {
  const { t } = useTranslation();
  return (
    <ButtonBase
      data-testid="ready-in-mark-myself"
      role="checkbox"
      aria-checked={selected}
      disabled={disabled}
      onClick={onPress}
      sx={{
        py: 1.5,
        px: 2,
        borderRadius: 2,
        border: 2,
        borderColor: selected ? 'primary.main' : 'divider',
        bgcolor: selected ? brandTokens.selected : 'background.paper',
        color: selected ? 'primary.main' : 'text.primary',
      }}
    >
      <Typography variant="subtitle1" fontWeight={700} color="inherit">
        {selected ? '✓ ' : ''}
        {t('orders.goodsReadyIn.markMyself', 'I’ll mark it ready myself')}
      </Typography>
    </ButtonBase>
  );
}

function ReadyMinuteGrid({
  compact = false,
  selected,
  disabled,
  onSelect,
}: {
  compact?: boolean;
  selected: number | 'custom' | null;
  disabled: boolean;
  onSelect: (value: number | 'custom') => void;
}) {
  const { t } = useTranslation();
  const options: Array<number | 'custom'> = [...PRESET_MINUTES, 'custom'];
  return (
    <Box display="grid" gridTemplateColumns={compact ? 'repeat(5, 1fr)' : '1fr 1fr'} gap={1}>
      {options.map((option) => (
        <MinuteTile
          key={String(option)}
          selected={selected === option}
          disabled={disabled}
          label={
            option === 'custom'
              ? compact
                ? t('orders.cookedFood.otherChip', 'Other')
                : t('orders.cookedFood.customChip', 'Custom')
              : compact
                ? String(option)
                : t('orders.cookedFood.minutesChip', '{{m}} min', { m: option })
          }
          onPress={() => onSelect(option)}
        />
      ))}
    </Box>
  );
}

function MinuteTile({
  selected,
  disabled,
  label,
  onPress,
}: {
  selected: boolean;
  disabled: boolean;
  label: string;
  onPress: () => void;
}) {
  return (
    <ButtonBase
      disabled={disabled}
      onClick={onPress}
      sx={{
        py: 1.75,
        borderRadius: 2,
        border: 2,
        borderColor: selected ? 'primary.main' : 'divider',
        bgcolor: selected ? 'primary.main' : 'background.paper',
        color: selected ? 'primary.contrastText' : 'text.primary',
      }}
    >
      <Typography variant="subtitle1" fontWeight={700} color="inherit">
        {label}
      </Typography>
    </ButtonBase>
  );
}

function WaitPaymentStep({ isPickup, noTable = false }: { isPickup: boolean; noTable?: boolean }) {
  const { t } = useTranslation();
  const steps = [
    t('orders.cookedFood.waitStepSent', 'A Mobile Money request is on the client’s phone.'),
    t('orders.cookedFood.waitStepWait', 'Wait for the payment notification.'),
    t('orders.cookedFood.waitStepCook', 'Start cooking only after you see that payment.'),
  ];
  return (
    <Stack spacing={2}>
      {noTable ? <TakeOutIllustration /> : <CookedFoodWaitPaymentIllustration />}
      {noTable ? (
        <Alert severity="info">
          {t(
            'orders.eatIn.noTableKitchen',
            'There is no table. The customer was told. If they approve the payment, prepare this as take out.'
          )}
        </Alert>
      ) : null}
      {steps.map((label, index) => (
        <WaitRow key={label} index={index + 1} label={label} />
      ))}
      <Alert severity="warning">
        {isPickup
          ? t(
              'orders.cookedFood.waitPickup',
              'When it is ready, the client picks it up and completes the order in the app.'
            )
          : t(
              'orders.cookedFood.waitDelivery',
              'When it is ready, a courier picks it up for delivery.'
            )}
      </Alert>
    </Stack>
  );
}

function WaitRow({ index, label }: { index: number; label: string }) {
  return (
    <Stack direction="row" spacing={1.5} alignItems="flex-start">
      <Typography variant="subtitle2" color="warning.dark" fontWeight={700} width={20}>
        {index}
      </Typography>
      <Typography variant="body2">{label}</Typography>
    </Stack>
  );
}

function StoreConfirmStep({ error }: { error: string }) {
  const { t } = useTranslation();
  return (
    <Stack spacing={2}>
      <Alert severity="info">
        {t(
          'orders.payAfterConfirm.business.confirmBody',
          'After you confirm, the client is asked to pay by Mobile Money. They have {{m}} minutes; unpaid orders are cancelled automatically and the stock is released.',
          { m: PAY_AFTER_GOODS_UNPAID_CANCEL_MINUTES }
        )}
      </Alert>
      <Typography variant="body2" color="text.secondary">
        {t(
          'orders.payAfterConfirm.business.confirmHint',
          'Do not prepare the order until you see the payment. Once it is paid, mark it ready when prepared. If you cannot fulfil a paid order, you can cancel it and the client is refunded.'
        )}
      </Typography>
      {error ? <Alert severity="error">{error}</Alert> : null}
    </Stack>
  );
}

function StoreWaitPaymentStep({ isPickup }: { isPickup: boolean }) {
  const { t } = useTranslation();
  const steps = [
    t('orders.payAfterConfirm.business.waitStepSent', 'A Mobile Money request is on the client’s phone.'),
    t('orders.payAfterConfirm.business.waitStepWait', 'Wait for the payment notification ({{m}} minutes).', {
      m: PAY_AFTER_GOODS_UNPAID_CANCEL_MINUTES,
    }),
    t('orders.payAfterConfirm.business.waitStepPrepare', 'Prepare the order only after you see that payment, then mark it ready.'),
  ];
  return (
    <Stack spacing={2}>
      {steps.map((label, index) => (
        <WaitRow key={label} index={index + 1} label={label} />
      ))}
      <Alert severity="warning">
        {isPickup
          ? t(
              'orders.payAfterConfirm.business.waitPickup',
              'When it is ready, the client picks it up and completes the order in the app.'
            )
          : t(
              'orders.payAfterConfirm.business.waitDelivery',
              'When it is ready, a courier picks it up for delivery.'
            )}
      </Alert>
    </Stack>
  );
}

function StepHeading({ step, title, gold = false }: { step: number; title: string; gold?: boolean }) {
  return (
    <Stack direction="row" spacing={1} alignItems="center">
      <Box
        sx={{
          width: 24,
          height: 24,
          borderRadius: '50%',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          bgcolor: gold ? brandTokens.accent.main : 'action.selected',
          color: gold ? brandTokens.accent.contrastText : 'primary.main',
          fontWeight: 800,
          fontSize: 13,
        }}
      >
        {step}
      </Box>
      <Typography variant="subtitle1" fontWeight={700}>
        {title}
      </Typography>
    </Stack>
  );
}

/** Eat-in confirm, step 1: which table. Required-looking, skippable below. */
function TableFirstCard({
  value,
  onChange,
  disabled,
  typedTable,
  tables,
  loadingTables,
  pick,
  onPick,
  onAddToTables,
  adding,
  onSetupTables,
}: {
  value: string;
  onChange: (value: string) => void;
  disabled: boolean;
  typedTable: string | null;
  /** The location's tables, or null for the free-text field. */
  tables: LocationTable[] | null;
  loadingTables: boolean;
  pick: TablePick;
  onPick: (next: TablePick) => void;
  onAddToTables: (name: string) => Promise<void>;
  adding: boolean;
  onSetupTables?: () => void;
}) {
  const { t } = useTranslation();
  const hint = typedTable
    ? t('orders.eatInTable.customerGets', 'The customer gets: “Table {{table}} is reserved for you.”', {
        table: tableCore(typedTable),
      })
    : t(
        'orders.eatInTable.confirmHintTop',
        'The customer chose to eat in. Tell them where to sit. You can also add it later.'
      );
  return (
    <Box
      data-testid="confirm-table-card"
      sx={{ p: 2, borderRadius: 2, border: `1.5px solid ${brandTokens.accent.main}`, mt: 0.5 }}
    >
      <Stack direction="row" alignItems="center" justifyContent="space-between">
        <StepHeading step={1} gold title={t('orders.eatInTable.sheetTitle', 'Which table?')} />
        <Typography variant="caption" fontWeight={700} sx={{ color: brandTokens.accent.text }}>
          {t('business.tables.recommended', 'Recommended')}
        </Typography>
      </Stack>
      {loadingTables ? (
        <Stack alignItems="center" sx={{ py: 2 }}>
          <CircularProgress size={24} aria-label={t('business.tables.loading', 'Loading tables')} />
        </Stack>
      ) : tables ? (
        <Box sx={{ mt: 1.5 }}>
          <LocationTablePicker
            tables={tables}
            value={pick}
            onChange={onPick}
            disabled={disabled}
            onAddToTables={onAddToTables}
            addingToTables={adding}
          />
          <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1 }}>
            {hint}
          </Typography>
        </Box>
      ) : (
      <>
      <TextField
        autoFocus
        fullWidth
        sx={{ mt: 1.5 }}
        label={t('orders.eatInTable.inputLabel', 'Table')}
        placeholder={t('orders.eatInTable.placeholder', 'e.g. 4 or Terrace')}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        disabled={disabled}
        inputProps={{
          maxLength: ORDER_TABLE_MAX_LENGTH,
          'data-testid': 'confirm-table-input',
        }}
        InputProps={{
          startAdornment: (
            <InputAdornment position="start">
              <TableRestaurant color="action" />
            </InputAdornment>
          ),
        }}
        helperText={hint}
      />
      {onSetupTables ? (
        <Link component="button" type="button" variant="body2" fontWeight={700} onClick={onSetupTables} sx={{ mt: 0.5 }}>
          {t('business.tables.setUp', 'Set up your tables')}
        </Link>
      ) : null}
      </>
      )}
    </Box>
  );
}

function TableFirstActions({
  busy,
  readyMinutes,
  typedTable,
  onClose,
  onConfirm,
  onConfirmWithout,
  onNoTable,
}: {
  busy: boolean;
  readyMinutes: number | null;
  typedTable: string | null;
  onClose: () => void;
  onConfirm: () => void;
  onConfirmWithout: () => void;
  onNoTable: () => void;
}) {
  const { t } = useTranslation();
  const label =
    readyMinutes == null
      ? t('orders.cookedFood.confirmReady', 'Confirm ready time')
      : typedTable
        ? t('orders.eatInTable.confirmWithTable', 'Confirm · Table {{table}} · {{m}} min', {
            table: tableCore(typedTable),
            m: readyMinutes,
          })
        : t('orders.eatInTable.confirmPickTable', 'Add a table to confirm');
  return (
    <Stack spacing={1} width="100%">
      <Button
        data-testid="confirm-with-table"
        variant="contained"
        size="large"
        onClick={onConfirm}
        disabled={busy || readyMinutes == null || !typedTable}
        startIcon={<CheckCircle />}
      >
        {busy ? t('orders.confirmModal.confirming', 'Confirming...') : label}
      </Button>
      <Box display="flex" justifyContent="space-between" flexWrap="wrap" gap={1}>
        <Button onClick={onClose} disabled={busy}>
          {t('common.back', 'Back')}
        </Button>
        <Box display="flex" gap={1}>
          <Button
            data-testid="confirm-without-table"
            onClick={onConfirmWithout}
            disabled={busy || readyMinutes == null}
          >
            {t('orders.eatInTable.confirmWithout', 'Confirm without a table')}
          </Button>
          <Button
            data-testid="confirm-no-table-free"
            color="inherit"
            onClick={onNoTable}
            disabled={busy || readyMinutes == null}
          >
            {t('orders.eatIn.noTable', 'No table free')}
          </Button>
        </Box>
      </Box>
    </Stack>
  );
}

function ConfirmActions({
  busy,
  readyMinutes,
  plain,
  showNoTable,
  onClose,
  onConfirm,
  onNoTable,
}: {
  busy: boolean;
  readyMinutes: number | null;
  plain?: boolean;
  showNoTable?: boolean;
  onClose: () => void;
  onConfirm: () => void;
  onNoTable?: () => void;
}) {
  const { t } = useTranslation();
  const label = plain
    ? t('orders.payAfterConfirm.business.confirmCta', 'Confirm order')
    : readyMinutes == null
      ? t('orders.cookedFood.confirmReady', 'Confirm ready time')
      : t('orders.cookedFood.confirmReadyMinutes', 'Confirm · {{m}} min', { m: readyMinutes });
  return (
    <Box display="flex" gap={2} justifyContent="flex-end" width="100%">
      <Button onClick={onClose} disabled={busy}>
        {t('common.back', 'Back')}
      </Button>
      {showNoTable ? (
        <Button onClick={onNoTable} disabled={busy || readyMinutes == null}>
          {t('orders.eatIn.noTable', 'No table')}
        </Button>
      ) : null}
      <Button
        variant="contained"
        onClick={onConfirm}
        disabled={busy || readyMinutes == null}
        startIcon={<CheckCircle />}
      >
        {busy ? t('orders.confirmModal.confirming', 'Confirming...') : label}
      </Button>
    </Box>
  );
}

function WaitActions({
  storePayAfter,
  onDashboard,
  onOrders,
}: {
  storePayAfter: boolean;
  onDashboard: () => void;
  onOrders: () => void;
}) {
  const { t } = useTranslation();
  return (
    <Stack spacing={1.5} width="100%">
      <Button variant="contained" onClick={onDashboard}>
        {t('orders.cookedFood.returnDashboard', 'Return to dashboard')}
      </Button>
      <Button variant="outlined" onClick={onOrders}>
        {storePayAfter
          ? t('orders.payAfterConfirm.business.viewOrders', 'View orders')
          : t('orders.cookedFood.viewOrdersToCook', 'View orders to cook')}
      </Button>
    </Stack>
  );
}

export default CookedFoodConfirmOrderModal;
