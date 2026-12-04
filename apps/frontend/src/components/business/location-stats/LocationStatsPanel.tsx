import { Alert, Box, Button, Paper, Stack, Typography } from '@mui/material';
import React from 'react';
import { useTranslation } from 'react-i18next';
import { earnMoney } from '../../../utils/agentHomeMode';
import { rentsItems, sellsItems } from '../../../utils/businessFocus';
import {
  emptyLocationAggregate,
  type LocationAggregate,
} from '../../../utils/businessLocationStats';
import { Stat } from './LocationStatsRow';

export interface LocationStatsPanelProps {
  locationId: string;
  stats: LocationAggregate | null | undefined;
  focus: unknown;
  currency: string;
  /** Available balance of this location's account, when it has one. */
  balance?: { amount: number; currency: string } | null;
  failed?: boolean;
  onOrders: () => void;
  onItems: () => void;
  onPreview: () => void;
  onListings: () => void;
  onRequests: () => void;
}

/** Location detail: today, last 30 days, what needs the owner, balance, shortcuts. */
const LocationStatsPanel: React.FC<LocationStatsPanelProps> = ({
  locationId,
  stats: rawStats,
  focus,
  currency,
  balance,
  failed = false,
  onOrders,
  onItems,
  onPreview,
  onListings,
  onRequests,
}) => {
  const { t, i18n } = useTranslation();
  const stats = rawStats ?? emptyLocationAggregate(locationId);
  const sells = sellsItems(focus);
  const rents = rentsItems(focus);
  const money = (n: number) => earnMoney(n, currency, i18n.language);
  const card = { p: 2 } as const;
  return (
    <Stack spacing={2} data-testid="location-stats-panel">
      {failed ? (
        <Alert severity="warning">
          {t(
            'business.locations.overview.statsFailed',
            'Numbers are unavailable right now. Reload the page to try again.'
          )}
        </Alert>
      ) : null}
      {sells ? (
        <Stack direction={{ xs: 'column', md: 'row' }} spacing={2}>
          <Paper variant="outlined" sx={{ ...card, flex: 1 }}>
            <Typography
              variant="subtitle2"
              color="text.secondary"
              sx={{ mb: 1 }}
            >
              {t('business.locations.overview.today', 'Today')}
            </Typography>
            <Stack direction="row" spacing={2}>
              <Stat
                testId="detail-sales-today"
                label={t('business.locations.overview.sales', 'Sales')}
                value={money(stats.salesTodayAmount)}
                color="success.dark"
              />
              <Stat
                label={t('business.locations.overview.orders', 'Orders')}
                value={String(stats.salesTodayCount)}
              />
              <Stat
                label={t(
                  'business.locations.overview.views7d',
                  'Views, 7 days'
                )}
                value={String(stats.views7d)}
              />
            </Stack>
          </Paper>
          <Paper variant="outlined" sx={{ ...card, flex: 1 }}>
            <Typography
              variant="subtitle2"
              color="text.secondary"
              sx={{ mb: 1 }}
            >
              {t('business.locations.overview.last30', 'Last 30 days')}
            </Typography>
            <Stack direction="row" spacing={2}>
              <Stat
                testId="detail-sales-30d"
                label={t('business.locations.overview.sales', 'Sales')}
                value={money(stats.sales30dAmount)}
                color="success.dark"
              />
              <Stat
                label={t('business.locations.overview.orders', 'Orders')}
                value={String(stats.sales30dCount)}
              />
              <Stat
                label={t('business.locations.overview.items', 'Items')}
                value={String(stats.itemCount)}
              />
            </Stack>
          </Paper>
        </Stack>
      ) : null}
      <Stack direction="row" spacing={2} flexWrap="wrap" useFlexGap>
        {sells ? (
          <>
            <Tile
              testId="detail-open-orders"
              label={t('business.locations.overview.openOrders', 'Open orders')}
              value={String(stats.openOrderCount)}
              color={stats.openOrderCount > 0 ? 'primary.main' : undefined}
            />
            <Tile
              testId="detail-low-stock"
              label={t('business.locations.overview.lowStock', 'Low stock')}
              value={String(stats.lowStockCount)}
              color={stats.lowStockCount > 0 ? 'error.main' : undefined}
            />
          </>
        ) : null}
        {rents ? (
          <>
            <Tile
              testId="detail-rental-listings"
              label={t('business.locations.overview.rentals', 'Rentals')}
              value={String(stats.rentalListingCount)}
            />
            <Tile
              testId="detail-pending-requests"
              label={t(
                'business.locations.overview.pendingRequests',
                'Requests'
              )}
              value={String(stats.pendingRentalRequestCount)}
              color={
                stats.pendingRentalRequestCount > 0 ? 'warning.dark' : undefined
              }
            />
            <Tile
              testId="detail-active-rentals"
              label={t(
                'business.locations.overview.activeRentals',
                'Active rentals'
              )}
              value={String(stats.activeRentalCount)}
            />
          </>
        ) : null}
        {balance ? (
          <Tile
            testId="detail-balance"
            label={t('business.locations.overview.balance', 'Location balance')}
            value={earnMoney(balance.amount, balance.currency, i18n.language)}
          />
        ) : null}
      </Stack>
      <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
        {sells ? (
          <Button
            variant="contained"
            onClick={onOrders}
            data-testid="location-action-orders"
          >
            {stats.openOrderCount > 0
              ? t(
                  'business.locations.overview.handleOrders',
                  'Handle orders ({{count}})',
                  {
                    count: stats.openOrderCount,
                  }
                )
              : t('business.locations.overview.viewOrders', 'View orders')}
          </Button>
        ) : null}
        {rents ? (
          <Button
            variant={sells ? 'outlined' : 'contained'}
            onClick={onRequests}
            data-testid="location-action-requests"
          >
            {stats.pendingRentalRequestCount > 0
              ? t(
                  'business.locations.overview.reviewRequests',
                  'Review requests ({{count}})',
                  {
                    count: stats.pendingRentalRequestCount,
                  }
                )
              : t('business.locations.overview.viewRequests', 'View requests')}
          </Button>
        ) : null}
        {sells ? (
          <Button
            variant="outlined"
            onClick={onItems}
            data-testid="location-action-items"
          >
            {t('business.locations.overview.viewItems', 'View items')}
          </Button>
        ) : null}
        {rents ? (
          <Button
            variant="outlined"
            onClick={onListings}
            data-testid="location-action-listings"
          >
            {t('business.locations.overview.viewListings', 'View listings')}
          </Button>
        ) : null}
        {sells ? (
          <Button
            variant="outlined"
            onClick={onPreview}
            data-testid="location-action-preview"
          >
            {t('stores.previewCtaButton', 'Preview store')}
          </Button>
        ) : null}
      </Stack>
    </Stack>
  );
};

function Tile({
  label,
  value,
  color,
  testId,
}: {
  label: string;
  value: string;
  color?: string;
  testId?: string;
}) {
  return (
    <Paper variant="outlined" sx={{ p: 2, minWidth: 150, flex: '1 1 150px' }}>
      <Box>
        <Stat label={label} value={value} color={color} testId={testId} />
      </Box>
    </Paper>
  );
}

export default LocationStatsPanel;
