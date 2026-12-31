import React from 'react';
import { RefreshControl, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Text } from 'react-native-paper';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../../contexts/ThemeContext';
import { useBusinessFocus } from '../../hooks/business/useBusinessFocus';
import { useBusinessLocationOverviews } from '../../hooks/business/useBusinessLocationOverviews';
import { useLocationDetailActions } from '../../hooks/business/useLocationDetailActions';
import { useUserCurrency, resolveDisplayCurrency } from '../../hooks/useUserCurrency';
import { LocationDetailView } from '../../components/business/locations/LocationDetailView';
import { LocationEditorBack } from '../../components/business/locations/LocationEditorBack';
import { BusinessLocationSelector } from '../../components/business/locations/BusinessLocationSelector';
import type { BusinessRootStackParamList } from '../../navigation/types';
import type { LocationOverview } from '../../utils/businessLocationStats';
import { spacing } from '../../theme/spacing';

type Route = RouteProp<BusinessRootStackParamList, 'BusinessLocationDetail'>;

function Detail({
  overview,
  focus,
  statsFailed,
  refreshing,
  onRefresh,
}: {
  overview: LocationOverview;
  focus: unknown;
  statsFailed: boolean;
  refreshing: boolean;
  onRefresh: () => void;
}) {
  const insets = useSafeAreaInsets();
  const { currency: meCurrency } = useUserCurrency();
  const actions = useLocationDetailActions(overview.location, focus);
  return (
    <LocationDetailView
      overview={overview}
      focus={focus}
      currency={resolveDisplayCurrency(overview.account?.currency, meCurrency)}
      actions={{ ...actions, onRetryStats: onRefresh }}
      statsFailed={statsFailed}
      bottomPadding={24 + insets.bottom}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
    />
  );
}

/** One location from the list: its numbers and shortcuts. */
export default function BusinessLocationDetailScreen() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const route = useRoute<Route>();
  const navigation = useNavigation();
  const { focus } = useBusinessFocus();
  const { overviews, loading, loaded, statsFailed, refresh } = useBusinessLocationOverviews();
  const overview = overviews.find((row) => row.location.id === route.params.locationId);

  React.useEffect(() => {
    if (overview) navigation.setOptions({ title: overview.location.name });
  }, [navigation, overview]);

  if (!overview) {
    return (
      <View style={[styles.center, { backgroundColor: colors.pageBackground }]}>
        <LocationEditorBack onPress={() => navigation.goBack()} />
        {loaded ? (
          <Text style={{ color: colors.text.secondary }}>
            {t('business.locations.overview.notFound', 'This location is no longer available.')}
          </Text>
        ) : (
          <ActivityIndicator />
        )}
      </View>
    );
  }
  return (
    <View style={[styles.flex, { backgroundColor: colors.pageBackground }]}>
      <LocationEditorBack onPress={() => navigation.goBack()} />
      {overviews.length > 1 ? (
        <View style={{ paddingHorizontal: spacing.md, paddingTop: spacing.xs }}>
          <BusinessLocationSelector
            testID="location-detail-selector"
            locations={overviews.map((row) => row.location)}
            selectedId={overview.location.id}
            onSelect={(locationId) =>
              navigation.setParams({ locationId } as never)
            }
          />
        </View>
      ) : null}
      <Detail
        key={overview.location.id}
        overview={overview}
        focus={focus ?? 'sell_items'}
        statsFailed={statsFailed}
        refreshing={loading}
        onRefresh={() => void refresh()}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.md },
});
