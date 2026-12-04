import {
  Alert,
  Box,
  Button,
  Link,
  Paper,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  exportOrderManageErrorKey,
  exportOrderManageStep,
  exportOrderManagerMustAct,
} from '../../utils/exportOrders/exportOrderManageStep';

export type ExportOrderReviewDecision =
  | 'APPROVE'
  | 'CHANGES_REQUESTED'
  | 'REJECT';

export interface ExportOrderManageLine {
  id: string;
  product_name: string;
  quantity: number;
  unit?: string | null;
  unit_price?: number | null;
  manufacturer_unit_cost?: number | null;
}

export interface ExportOrderManageOrder {
  id: string;
  status: string;
  lines?: ExportOrderManageLine[];
}

export interface ExportOrderManageHandlers {
  review: (
    decision: ExportOrderReviewDecision,
    notes?: string
  ) => Promise<unknown>;
  quoteAndProforma: (input: {
    leadTimeDays?: number;
    lines: Array<{
      lineId: string;
      unitPrice: number;
      manufacturerUnitCost?: number;
    }>;
    withQuote: boolean;
  }) => Promise<unknown>;
  markReady: () => Promise<unknown>;
  ship: (input: {
    carrier?: string;
    trackingNumber?: string;
    notes?: string;
  }) => Promise<unknown>;
}

interface Props {
  order: ExportOrderManageOrder;
  /** Admins also see the manufacturer cost column. */
  showManufacturerCost?: boolean;
  handlers: ExportOrderManageHandlers;
  onChanged: () => Promise<unknown> | void;
}

const num = (v: string) => (v.trim() === '' ? undefined : Number(v));

/** Seller/admin next-step card: one clear action per status. */
export const ExportOrderManagePanel: React.FC<Props> = ({
  order,
  showManufacturerCost,
  handlers,
  onChanged,
}) => {
  const { t } = useTranslation();
  const step = exportOrderManageStep(order.status);
  const mustAct = exportOrderManagerMustAct(order.status);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notes, setNotes] = useState('');
  const [leadTime, setLeadTime] = useState('');
  const [prices, setPrices] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      (order.lines ?? []).map((l) => [
        l.id,
        l.unit_price != null ? String(l.unit_price) : '',
      ])
    )
  );
  const [costs, setCosts] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      (order.lines ?? []).map((l) => [
        l.id,
        l.manufacturer_unit_cost != null
          ? String(l.manufacturer_unit_cost)
          : '',
      ])
    )
  );
  const [carrier, setCarrier] = useState('');
  const [tracking, setTracking] = useState('');

  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
      await onChanged();
    } catch (err: any) {
      const key = exportOrderManageErrorKey(err?.response?.data?.message);
      setError(t(`exportOrders.manage.${key}`));
    } finally {
      setBusy(false);
    }
  };

  const lines = order.lines ?? [];
  const pricesValid =
    lines.length > 0 && lines.every((l) => Number(prices[l.id]) > 0);
  const tone = mustAct ? 'warning' : step === 'stopped' ? 'error' : 'primary';

  return (
    <Paper
      variant="outlined"
      data-testid="export-manage-panel"
      sx={{
        p: 2,
        mb: 3,
        borderLeft: 4,
        borderLeftColor: `${tone}.main`,
      }}
    >
      <Stack spacing={1.5}>
        <Typography
          variant="overline"
          color={`${tone}.main`}
          sx={{ fontWeight: 700, lineHeight: 1.2 }}
        >
          {t('exportOrders.manage.title')}
        </Typography>
        <Typography variant="h6">
          {t(`exportOrders.manage.steps.${step}.title`)}
        </Typography>
        <Typography color="text.secondary">
          {t(`exportOrders.manage.steps.${step}.body`)}
        </Typography>
        {error && <Alert severity="error">{error}</Alert>}

        {step === 'review' && (
          <>
            <TextField
              label={t('exportOrders.manage.note')}
              helperText={t('exportOrders.manage.noteHelp')}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              multiline
              minRows={2}
              fullWidth
            />
            <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
              <Button
                variant="contained"
                disabled={busy}
                onClick={() => run(() => handlers.review('APPROVE', notes))}
              >
                {t('exportOrders.manage.accept')}
              </Button>
              <Button
                variant="outlined"
                disabled={busy || !notes.trim()}
                onClick={() =>
                  run(() => handlers.review('CHANGES_REQUESTED', notes))
                }
              >
                {t('exportOrders.manage.askChanges')}
              </Button>
              <Button
                color="error"
                disabled={busy || !notes.trim()}
                onClick={() => run(() => handlers.review('REJECT', notes))}
              >
                {t('exportOrders.manage.decline')}
              </Button>
            </Stack>
          </>
        )}

        {(step === 'price' || step === 'reprice') && (
          <>
            {step === 'price' && (
              <TextField
                label={t('exportOrders.manage.leadTime')}
                type="number"
                inputProps={{ min: 1 }}
                value={leadTime}
                onChange={(e) => setLeadTime(e.target.value)}
                sx={{ maxWidth: 260 }}
              />
            )}
            {lines.map((line) => (
              <Box key={line.id}>
                <Typography fontWeight={600} sx={{ mb: 1 }}>
                  {line.quantity} × {line.product_name}
                </Typography>
                <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1}>
                  <TextField
                    label={t('exportOrders.manage.unitPrice')}
                    type="number"
                    inputProps={{ min: 0, step: '0.01' }}
                    value={prices[line.id] ?? ''}
                    onChange={(e) =>
                      setPrices({ ...prices, [line.id]: e.target.value })
                    }
                  />
                  {showManufacturerCost && (
                    <TextField
                      label={t('exportOrders.manage.unitCost')}
                      type="number"
                      inputProps={{ min: 0, step: '0.01' }}
                      value={costs[line.id] ?? ''}
                      onChange={(e) =>
                        setCosts({ ...costs, [line.id]: e.target.value })
                      }
                    />
                  )}
                </Stack>
              </Box>
            ))}
            <Box>
              <Button
                variant="contained"
                disabled={busy || !pricesValid}
                onClick={() =>
                  run(() =>
                    handlers.quoteAndProforma({
                      withQuote: step === 'price',
                      leadTimeDays: num(leadTime),
                      lines: lines.map((l) => ({
                        lineId: l.id,
                        unitPrice: Number(prices[l.id]),
                        manufacturerUnitCost: showManufacturerCost
                          ? num(costs[l.id] ?? '')
                          : undefined,
                      })),
                    })
                  )
                }
              >
                {step === 'price'
                  ? t('exportOrders.manage.sendProforma')
                  : t('exportOrders.manage.resendProforma')}
              </Button>
            </Box>
          </>
        )}

        {step === 'ready' && (
          <Box>
            <Button
              variant="contained"
              disabled={busy}
              onClick={() => run(() => handlers.markReady())}
            >
              {t('exportOrders.manage.markReady')}
            </Button>
          </Box>
        )}

        {step === 'ship' && (
          <>
            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1}>
              <TextField
                label={t('exportOrders.manage.carrier')}
                value={carrier}
                onChange={(e) => setCarrier(e.target.value)}
              />
              <TextField
                label={t('exportOrders.manage.tracking')}
                value={tracking}
                onChange={(e) => setTracking(e.target.value)}
              />
            </Stack>
            <Box>
              <Button
                variant="contained"
                disabled={busy || !carrier.trim() || !tracking.trim()}
                onClick={() =>
                  run(() =>
                    handlers.ship({
                      carrier: carrier.trim(),
                      trackingNumber: tracking.trim(),
                    })
                  )
                }
              >
                {t('exportOrders.manage.recordShipment')}
              </Button>
            </Box>
          </>
        )}
      </Stack>
    </Paper>
  );
};

/** Item, quantity, buyer market and how to reach the buyer. */
export const ExportOrderManageSummary: React.FC<{
  order: ExportOrderManageOrder & {
    country_code?: string | null;
    client_user?: {
      first_name?: string | null;
      last_name?: string | null;
      email?: string | null;
      phone_number?: string | null;
    } | null;
  };
}> = ({ order }) => {
  const { t } = useTranslation();
  const buyer = [order.client_user?.first_name, order.client_user?.last_name]
    .filter(Boolean)
    .join(' ');
  const email = order.client_user?.email?.trim();
  const phone = order.client_user?.phone_number?.trim();
  const rows: Array<[string, React.ReactNode]> = [
    ...(order.lines ?? []).map(
      (l) =>
        [
          t('exportOrders.manage.item'),
          `${l.quantity} ${l.unit && l.unit !== 'ea' ? l.unit : '×'} ${
            l.product_name
          }`,
        ] as [string, React.ReactNode]
    ),
    [t('exportOrders.manage.buyerMarket'), order.country_code || '—'],
    ...(buyer
      ? [[t('exportOrders.manage.buyer'), buyer] as [string, React.ReactNode]]
      : []),
    ...(email
      ? [
          [
            t('exportOrders.manage.buyerEmail'),
            <Link href={`mailto:${email}`} underline="hover">
              {email}
            </Link>,
          ] as [string, React.ReactNode],
        ]
      : []),
    ...(phone
      ? [
          [
            t('exportOrders.manage.buyerPhone'),
            <Link href={`tel:${phone.replace(/\s+/g, '')}`} underline="hover">
              {phone}
            </Link>,
          ] as [string, React.ReactNode],
        ]
      : []),
  ];
  return (
    <Paper variant="outlined" sx={{ p: 2, mb: 3 }}>
      <Stack spacing={1}>
        {rows.map(([label, value], i) => (
          <Stack
            key={i}
            direction="row"
            justifyContent="space-between"
            spacing={2}
          >
            <Typography color="text.secondary">{label}</Typography>
            <Typography fontWeight={600} textAlign="right">
              {value}
            </Typography>
          </Stack>
        ))}
      </Stack>
    </Paper>
  );
};
