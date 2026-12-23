import { Search as SearchIcon } from '@mui/icons-material';
import { InputAdornment, Stack, TextField } from '@mui/material';
import React, { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { BusinessLocation } from '../../../hooks/useBusinessLocations';
import { matchesLocationSearch, sortLocations } from '../../../utils/locationHub';
import LocationListRow from './LocationListRow';

export default function LocationsList({
  locations,
  selectedId,
  onSelect,
}: {
  locations: BusinessLocation[];
  selectedId?: string;
  onSelect: (location: BusinessLocation) => void;
}) {
  const { t } = useTranslation();
  const [query, setQuery] = useState('');
  const sorted = useMemo(() => sortLocations(locations), [locations]);
  const filtered = useMemo(
    () => sorted.filter((location) => matchesLocationSearch(location, query)),
    [sorted, query]
  );
  return (
    <Stack spacing={1.5}>
      {locations.length > 5 ? (
        <TextField
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={t('business.locations.hub.search', 'Search by name or city')}
          size="small"
          fullWidth
          InputProps={{
            startAdornment: (
              <InputAdornment position="start">
                <SearchIcon fontSize="small" />
              </InputAdornment>
            ),
          }}
        />
      ) : null}
      {filtered.map((location) => (
        <LocationListRow
          key={location.id}
          location={location}
          selected={location.id === selectedId}
          onSelect={() => onSelect(location)}
        />
      ))}
    </Stack>
  );
}
