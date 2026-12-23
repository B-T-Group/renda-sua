import React, { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Searchbar } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import type { BusinessLocation } from '../../../types/business/locations';
import { sortLocations } from '../../../utils/businessLocationStats';
import { matchesLocationSearch } from '../../../utils/locationHub';
import { spacing } from '../../../theme/spacing';
import { LocationListRow } from './LocationListRow';

export function LocationsList({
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
    <View>
      {locations.length > 5 ? (
        <Searchbar
          value={query}
          onChangeText={setQuery}
          placeholder={t('business.locations.hub.search', 'Search by name or city')}
          style={styles.search}
        />
      ) : null}
      {filtered.map((location) => (
        <LocationListRow
          key={location.id}
          location={location}
          selected={location.id === selectedId}
          onPress={() => onSelect(location)}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  search: { marginBottom: spacing.sm },
});
