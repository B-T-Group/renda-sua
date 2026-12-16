import { Box, Chip, Stack, Typography } from '@mui/material';
import React from 'react';
import { useTranslation } from 'react-i18next';
import { earnMoney } from '../../../utils/agentHomeMode';
import { rentsItems, sellsItems } from '../../../utils/businessFocus';
import {
  locationChips,
  type LocationAggregate,
  type LocationChip,
} from '../../../utils/businessLocationStats';

export function Stat({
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
    <Box sx={{ minWidth: 0, flex: '1 1 auto' }} data-testid={testId}>
      <Typography
        variant="caption"
        color="text.secondary"
        noWrap
        component="div"
      >
        {label}
      </Typography>
      <Typography
        variant="h6"
        sx={{ fontWeight: 700, color, lineHeight: 1.25, whiteSpace: 'nowrap' }}
      >
        {value}
      </Typography>
    </Box>
  );
}

export function useChipLabel() {
  const { t } = useTranslation();
  return (chip: LocationChip): string => {
    const key = `business.locations.overview.chip.${chip.kind}`;
    const fallback: Record<LocationChip['kind'], string> = {
      openOrders: '{{count}} open orders',
      lowStock: '{{count}} low stock',
      pendingRequests: '{{count}} rental requests',
      handovers: '{{count}} hand-overs today',
    };
    return t(key, fallback[chip.kind], { count: chip.count });
  };
}

/** Last-30-day numbers and attention chips on a location card. */
const LocationStatsRow: React.FC<{
  stats: LocationAggregate | null | undefined;
  focus: unknown;
  currency: string;
  locationId: string;
}> = ({ stats, focus, currency, locationId }) => {
  const { t, i18n } = useTranslation();
  const chipLabel = useChipLabel();
  const sells = sellsItems(focus);
  const rents = rentsItems(focus);
  const dash = (n: number | undefined) => (stats ? String(n ?? 0) : '–');
  const money = (n: number) => earnMoney(n, currency, i18n.language);
  const chips = locationChips(stats, focus);
  return (
    <Stack spacing={1} data-testid={`location-stats-${locationId}`}>
      <Typography variant="caption" color="text.secondary">
        {t('business.locations.overview.last30', 'Last 30 days')}
      </Typography>
      <Stack direction="row" spacing={2}>
        {sells ? (
          <>
            <Stat
              testId={`location-sales-${locationId}`}
              label={t('business.locations.overview.sales', 'Sales')}
              value={stats ? money(stats.sales30dAmount) : '–'}
              color="success.dark"
            />
            <Stat
              label={t('business.locations.overview.orders', 'Orders')}
              value={dash(stats?.sales30dCount)}
            />
            <Stat
              label={t('business.locations.overview.items', 'Items')}
              value={dash(stats?.itemCount)}
            />
          </>
        ) : null}
        {rents ? (
          <Stat
            label={t('business.locations.overview.rentals', 'Rentals')}
            value={dash(stats?.rentalListingCount)}
          />
        ) : null}
      </Stack>
      {chips.length > 0 ? (
        <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
          {chips.map((chip) => (
            <Chip
              key={chip.kind}
              size="small"
              label={chipLabel(chip)}
              color={chip.tone === 'info' ? 'primary' : chip.tone}
              variant="outlined"
            />
          ))}
        </Stack>
      ) : null}
    </Stack>
  );
};

export default LocationStatsRow;
