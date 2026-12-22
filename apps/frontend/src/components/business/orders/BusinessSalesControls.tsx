import { Box, Paper, Stack, ToggleButton, ToggleButtonGroup } from '@mui/material';
import React from 'react';
import { useTranslation } from 'react-i18next';
import {
  periodsForView,
  type OrdersPeriodChoice,
  type SalesStatus,
  type SalesView,
} from '../../../utils/businessOrderSales';

export const PERIOD_LABELS: Record<OrdersPeriodChoice, [string, string]> = {
  today: ['business.sales.period.today', 'Today'],
  yesterday: ['business.sales.period.yesterday', 'Yesterday'],
  '7d': ['business.sales.period.7d', '7 days'],
  '30d': ['business.sales.period.30d', '30 days'],
  all: ['business.sales.period.all', 'All'],
};

const STATUS_LABELS: Record<SalesStatus, [string, string]> = {
  all: ['business.sales.status.all', 'All'],
  active: ['business.sales.status.active', 'Active'],
  completed: ['business.sales.status.completed', 'Completed'],
};

const groupSx = {
  flexWrap: 'wrap',
  '& .MuiToggleButton-root': { textTransform: 'none', px: 1.5, fontWeight: 600 },
} as const;

/** Period selector, Orders | By item toggle and (bounded Orders view) status filter. */
export const BusinessSalesControls: React.FC<{
  view: SalesView;
  period: OrdersPeriodChoice;
  status: SalesStatus;
  bounded: boolean;
  onPeriodChange: (period: OrdersPeriodChoice) => void;
  onViewChange: (view: SalesView) => void;
  onStatusChange: (status: SalesStatus) => void;
}> = ({ view, period, status, bounded, onPeriodChange, onViewChange, onStatusChange }) => {
  const { t } = useTranslation();
  return (
    <Paper
      elevation={0}
      data-testid="business-sales-controls"
      sx={{ p: 1.5, mb: 2, borderRadius: 2, border: 1, borderColor: 'divider' }}
    >
      <Stack
        direction={{ xs: 'column', md: 'row' }}
        spacing={1.5}
        alignItems={{ xs: 'stretch', md: 'center' }}
        justifyContent="space-between"
      >
        <ToggleButtonGroup
          exclusive
          size="small"
          value={period}
          aria-label={t('business.sales.period.label', 'Period')}
          onChange={(_e, value: OrdersPeriodChoice | null) => {
            if (value) onPeriodChange(value);
          }}
          sx={groupSx}
          data-testid="business-sales-period"
        >
          {periodsForView(view, period).map((p) => (
            <ToggleButton key={p} value={p} data-testid={'business-sales-period-' + p}>
              {t(PERIOD_LABELS[p][0], PERIOD_LABELS[p][1])}
            </ToggleButton>
          ))}
        </ToggleButtonGroup>
        <ToggleButtonGroup
          exclusive
          size="small"
          value={view}
          aria-label={t('business.sales.view.label', 'View')}
          onChange={(_e, value: SalesView | null) => {
            if (value) onViewChange(value);
          }}
          sx={groupSx}
          data-testid="business-sales-view"
        >
          <ToggleButton value="orders" data-testid="business-sales-view-orders">
            {t('business.sales.view.orders', 'Orders')}
          </ToggleButton>
          <ToggleButton value="items" data-testid="business-sales-view-items">
            {t('business.sales.view.items', 'By item')}
          </ToggleButton>
        </ToggleButtonGroup>
      </Stack>
      {bounded && view === 'orders' ? (
        <Box sx={{ mt: 1.5 }}>
          <ToggleButtonGroup
            exclusive
            size="small"
            value={status}
            aria-label={t('business.sales.status.label', 'Status')}
            onChange={(_e, value: SalesStatus | null) => {
              if (value) onStatusChange(value);
            }}
            sx={groupSx}
            data-testid="business-sales-status"
          >
            {(Object.keys(STATUS_LABELS) as SalesStatus[]).map((s) => (
              <ToggleButton key={s} value={s} data-testid={'business-sales-status-' + s}>
                {t(STATUS_LABELS[s][0], STATUS_LABELS[s][1])}
              </ToggleButton>
            ))}
          </ToggleButtonGroup>
        </Box>
      ) : null}
    </Paper>
  );
};

export default BusinessSalesControls;
