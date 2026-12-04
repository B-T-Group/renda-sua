import React from 'react';
import { FlatList, RefreshControl, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Button, Text } from 'react-native-paper';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useTheme } from '../../contexts/ThemeContext';
import { useBusinessFocus } from '../../hooks/business/useBusinessFocus';
import { useBusinessLocationOverviews } from '../../hooks/business/useBusinessLocationOverviews';
import { useLocationDetailActions } from '../../hooks/business/useLocationDetailActions';
import { useUserCurrency, resolveDisplayCurrency } from '../../hooks/useUserCurrency';
import { useMainTabContentBottomPadding, useTabBarOverlayHeight } from '../../hooks/useMainTabContentBottomPadding';
import { SubtleExtendedFab } from '../../components/common/SubtleExtendedFab';
import { NoticeBanner } from '../../components/common/NoticeBanner';
import { LocationOptionArt } from '../../components/business/location-edit/LocationOptionArt';
import { LocationStatCard } from '../../components/business/locations/LocationStatCard';
import { LocationDetailView } from '../../components/business/locations/LocationDetailView';
import type { BusinessRootStackParamList } from '../../navigation/types';
import {
  shouldOpenDetailDirectly,
  type LocationOverview,
} from '../../utils/businessLocationStats';
import { spacing } from '../../theme/spacing';

type Nav = NativeStackNavigationProp<BusinessRootStackParamList>;

function currencyFor(overview: LocationOverview | undefined, meCurrency: string | null): string {
  return resolveDisplayCurrency(overview?.account?.currency, meCurrency);
}

function SingleLocation({
  overview,
  focus,
  currency,
  statsFailed,
  refreshing,
  onRefresh,
}: {
  overview: LocationOverview;
  focus: unknown;
  currency: string;
  statsFailed: boolean;
  refreshing: boolean;
  onRefresh: () => void;
}) {
  const bottom = useMainTabContentBottomPadding(24);
  const actions = useLocationDetailActions(overview.location, focus, true);
  return (
    <LocationDetailView
      overview={overview}
      focus={focus}
      currency={currency}
      actions={actions}
      statsFailed={statsFailed}
      single
      bottomPadding={bottom}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
    />
  );
}

function ListItem({
  overview,
  focus,
  currency,
}: {
  overview: LocationOverview;
  focus: unknown;
  currency: string;
}) {
  const navigation = useNavigation<Nav>();
  return (
    <LocationStatCard
      overview={overview}
      focus={focus}
      currency={currency}
      onPress={() =>
        navigation.navigate('BusinessLocationDetail', { locationId: overview.location.id })
      }
    />
  );
}

/** Locations tab: one card per location, or the detail when there is only one. */
export default function BusinessLocationsTabScreen() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const navigation = useNavigation<Nav>();
  const { focus } = useBusinessFocus();
  const { currency: meCurrency } = useUserCurrency();
  const { overviews, loading, loaded, error, statsFailed, refresh } =
    useBusinessLocationOverviews();
  const bottom = useMainTabContentBottomPadding(96);
  const tabBarHeight = useTabBarOverlayHeight();
  const effectiveFocus = focus ?? 'sell_items';

  if (!loaded && !error) {
    return (
      <View style={[styles.center, { backgroundColor: colors.pageBackground }]}>
        <ActivityIndicator testID="locations-loading" />
      </View>
    );
  }
  if (!loaded && error) {
    return (
      <View style={[styles.center, { backgroundColor: colors.pageBackground }]}>
        <NoticeBanner tone="error" message={error} />
        <Button mode="outlined" onPress={() => void refresh()}>
          {t('common.retry', 'Retry')}
        </Button>
      </View>
    );
  }

  if (overviews.length === 0) {
    return (
      <View style={[styles.center, { backgroundColor: colors.pageBackground }]}>
        <View style={[styles.empty, { backgroundColor: colors.primary.hover }]}>
          <LocationOptionArt kind="store" size={88} />
          <Text variant="titleMedium" style={styles.emptyText}>
            {t('business.locations.empty', 'No locations yet')}
          </Text>
          <Text variant="bodyMedium" style={[styles.emptyText, { color: colors.text.secondary }]}>
            {t('business.locations.emptyLine', 'Add a place customers can order from.')}
          </Text>
          <Button
            testID="locations-add-first"
            mode="contained"
            buttonColor={colors.primary.main}
            onPress={() => navigation.navigate('BusinessLocationForm', {})}
          >
            {t('business.locations.overview.addLocation', 'Add a location')}
          </Button>
        </View>
      </View>
    );
  }

  if (shouldOpenDetailDirectly(overviews.length)) {
    const only = overviews[0];
    return (
      <View style={[styles.flex, { backgroundColor: colors.pageBackground }]}>
        <SingleLocation
          overview={only}
          focus={effectiveFocus}
          currency={currencyFor(only, meCurrency)}
          statsFailed={statsFailed}
          refreshing={loading}
          onRefresh={() => void refresh()}
        />
      </View>
    );
  }

  return (
    <View style={[styles.flex, { backgroundColor: colors.pageBackground }]}>
      <FlatList
        testID="locations-list"
        data={overviews}
        keyExtractor={(row) => row.location.id}
        contentContainerStyle={[styles.list, { paddingBottom: bottom }]}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={() => void refresh()} />}
        ListHeaderComponent={
          statsFailed ? (
            <NoticeBanner
              tone="warning"
              style={styles.banner}
              message={t(
                'business.locations.overview.statsFailed',
                'Numbers are unavailable right now. Pull down to try again.'
              )}
            />
          ) : null
        }
        renderItem={({ item }) => (
          <ListItem
            overview={item}
            focus={effectiveFocus}
            currency={currencyFor(item, meCurrency)}
          />
        )}
      />
      <SubtleExtendedFab
        icon="plus"
        style={{ position: 'absolute', right: 16, bottom: tabBarHeight + 16 }}
        onPress={() => navigation.navigate('BusinessLocationForm', {})}
        label={t('business.locations.add', 'Add')}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  center: { flex: 1, padding: spacing.md, justifyContent: 'center', gap: spacing.sm },
  list: { padding: spacing.md },
  banner: { marginBottom: spacing.sm },
  empty: { borderRadius: 24, padding: spacing.lg, alignItems: 'center', gap: spacing.sm },
  emptyText: { textAlign: 'center' },
});
