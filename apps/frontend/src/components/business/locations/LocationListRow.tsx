import ChevronRightIcon from '@mui/icons-material/ChevronRight';
import { Avatar, Box, Chip, Paper, Stack, Typography } from '@mui/material';
import React from 'react';
import { useTranslation } from 'react-i18next';
import { LocationTypeChip } from './BusinessLocationSelector';
import type { BusinessLocation } from '../../../hooks/useBusinessLocations';
import { locationInitials, shortLocationAddress } from '../../../utils/locationHub';

export default function LocationListRow({
  location,
  selected = false,
  onSelect,
}: {
  location: BusinessLocation;
  selected?: boolean;
  onSelect: () => void;
}) {
  const { t } = useTranslation();
  const address = shortLocationAddress(location.address);
  const visible = location.is_active;
  return (
    <Paper
      component="button"
      type="button"
      data-testid={`location-row-${location.id}`}
      onClick={onSelect}
      variant="outlined"
      sx={{
        width: '100%',
        textAlign: 'left',
        cursor: 'pointer',
        p: 1.5,
        borderColor: selected ? 'primary.main' : 'divider',
        bgcolor: selected ? 'action.selected' : 'background.paper',
      }}
    >
      <Stack direction="row" spacing={1.5} alignItems="center">
        <Avatar src={location.logo_url || undefined} alt="">
          {locationInitials(location.name)}
        </Avatar>
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <Stack direction="row" spacing={1} alignItems="center">
            <Typography variant="subtitle1" sx={{ fontWeight: 700 }} noWrap>
              {location.name}
            </Typography>
            {location.is_primary ? (
              <Chip size="small" label={t('business.locations.primary', 'Primary')} />
            ) : null}
          </Stack>
          <Box sx={{ mt: 0.5, mb: 0.25 }}>
            <LocationTypeChip isRestaurant={location.is_restaurant} />
          </Box>
          {address ? (
            <Typography variant="body2" color="text.secondary" noWrap>
              {address}
            </Typography>
          ) : null}
          <Typography variant="body2" color={visible ? 'success.main' : 'text.secondary'}>
            {visible
              ? t('business.locations.hub.visible', 'Visible')
              : t('business.locations.hub.hidden', 'Hidden')}
          </Typography>
        </Box>
        <ChevronRightIcon color="action" />
      </Stack>
    </Paper>
  );
}
