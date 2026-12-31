import React, { useCallback, useMemo, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Button, Text } from 'react-native-paper';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useTheme } from '../../../contexts/ThemeContext';
import { useBusinessLocationsList } from '../../../hooks/business/useBusinessLocationsList';
import { useHomeLayout } from '../../../hooks/useHomeLayout';
import { useBusinessFocus } from '../../../hooks/business/useBusinessFocus';
import { useBusinessLocationOverviews } from '../../../hooks/business/useBusinessLocationOverviews';
import { useLocationDetailActions } from '../../../hooks/business/useLocationDetailActions';
import { useUserCurrency, resolveDisplayCurrency } from '../../../hooks/useUserCurrency';
import { useProfileMe } from '../../../hooks/useProfileMe';
import { LocationDetailView } from './LocationDetailView';
import { LocationsList } from './LocationsList';
import { LocationOptionArt } from '../location-edit/LocationOptionArt';
import { NoticeBanner } from '../../common/NoticeBanner';
import { LocationTransferInbox } from '../LocationTransferInbox';
import { TransferRequestDetailSheet } from '../TransferRequestDetailSheet';
import BusinessLocationHoursScreen from '../../../screens/business/BusinessLocationHoursScreen';
import BusinessLocationTablesScreen from '../../../screens/business/BusinessLocationTablesScreen';
import BusinessLocationDedicatedAgentsScreen from '../../../screens/business/BusinessLocationDedicatedAgentsScreen';
import BusinessLocationSectionScreen from '../../../screens/business/BusinessLocationSectionScreen';
import type { BusinessRootStackParamList } from '../../../navigation/types';
import type { LocationSettingId } from '../../../utils/locationHub';
import { readLocationsHubUi, writeLocationsHubUi } from '../../../utils/locationsHubUi';
import {
  confirmUnsavedLeave,
  setUnsavedEditorDirty,
} from '../../../utils/unsavedLeaveGuard';
import { spacing } from '../../../theme/spacing';

type Nav = NativeStackNavigationProp<BusinessRootStackParamList>;

export function LocationsHub({
  showTransfers = false,
  transferRequestId,
  onTransferHandled,
  bottomPadding,
}: {
  showTransfers?: boolean;
  transferRequestId?: string | null;
  onTransferHandled?: () => void;
  bottomPadding: number;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const navigation = useNavigation<Nav>();
  const tablet = useHomeLayout() !== 'phone';
  const saved = readLocationsHubUi();
  const { locations, primaryAddressCountry, loading, loaded, error, refresh } =
    useBusinessLocationsList();
  const [selectedId, setSelectedId] = useState(saved.selectedId);
  const [section, setSection] = useState<LocationSettingId | undefined>(saved.section);
  const [transferRefresh, setTransferRefresh] = useState(0);
  const [detailRequestId, setDetailRequestId] = useState<string | null>(
    transferRequestId ?? null
  );
  const { focus } = useBusinessFocus();
  const { currency: meCurrency } = useUserCurrency();
  const { me } = useProfileMe();
  const overviews = useBusinessLocationOverviews(tablet && Boolean(selectedId));
  const selectedOverview = overviews.overviews.find((row) => row.location.id === selectedId);
  const selectedLocation = locations.find((row) => row.id === selectedId);
  const baseActions = useLocationDetailActions(
    selectedLocation ?? locations[0] ?? ({ id: '', name: '' } as never),
    focus ?? 'sell_items'
  );

  const leaveEditor = useCallback(
    (onLeave: () => void) => {
      void confirmUnsavedLeave(
        t('business.locations.hub.discardChanges', 'You have unsaved changes. Leave without saving?'),
        t('common.cancel', 'Cancel'),
        t('common.leave', 'Leave')
      ).then((leave) => {
        if (!leave) return;
        setUnsavedEditorDirty(false);
        onLeave();
      });
    },
    [t]
  );

  const openSection = useCallback((next: LocationSettingId) => {
    leaveEditor(() => {
      setSection(next);
      writeLocationsHubUi({ section: next });
    });
  }, [leaveEditor]);

  const actions = useMemo(
    () =>
      tablet
        ? {
            ...baseActions,
            onSection: openSection,
            onHours: () => openSection('hours'),
            onTables: () => openSection('tables'),
            onLogo: () => openSection('identity'),
          }
        : baseActions,
    [baseActions, openSection, tablet]
  );

  const selectLocation = (locationId: string) => {
    void confirmUnsavedLeave(
      t('business.locations.hub.discardChanges', 'You have unsaved changes. Leave without saving?'),
      t('common.cancel', 'Cancel'),
      t('common.leave', 'Leave')
    ).then((leave) => {
      if (!leave) return;
      setUnsavedEditorDirty(false);
      writeLocationsHubUi({ selectedId: locationId, section: undefined });
      if (tablet) {
        setSelectedId(locationId);
        setSection(undefined);
        return;
      }
      navigation.navigate('BusinessLocationDetail', { locationId });
    });
  };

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

  const listBody = (
    <>
      {showTransfers ? (
        <LocationTransferInbox
          businessId={me?.business?.id}
          refreshToken={transferRefresh}
          highlightRequestId={transferRequestId}
          onViewRequest={(id) => setDetailRequestId(id)}
        />
      ) : null}
      {!primaryAddressCountry ? (
        <NoticeBanner
          tone="info"
          message={t(
            'business.locations.addAddressFirst',
            'Add a business address first before adding locations.'
          )}
        />
      ) : null}
      {loaded && locations.length === 0 ? (
        <View style={[styles.empty, { backgroundColor: colors.primary.hover }]}>
          <LocationOptionArt kind="store" size={88} />
          <Text variant="titleMedium" style={styles.emptyText}>
            {t('business.locations.empty', 'No locations yet')}
          </Text>
          <Text variant="bodyMedium" style={[styles.emptyText, { color: colors.text.secondary }]}>
            {t('business.locations.hub.emptyLine', 'Add a place customers can order from.')}
          </Text>
          <Button
            testID="locations-add-first"
            mode="contained"
            disabled={!primaryAddressCountry}
            onPress={() => navigation.navigate('BusinessLocationForm', {})}
          >
            {t('business.locations.addFirstLocation', 'Add first location')}
          </Button>
        </View>
      ) : (
        <LocationsList
          locations={locations}
          selectedId={tablet ? selectedId : undefined}
          onSelect={(location) => selectLocation(location.id)}
        />
      )}
      <Button mode="text" onPress={() => navigation.navigate('BusinessInsights')}>
        {t('business.locations.allLocations.link', 'For all your locations')}
      </Button>
    </>
  );

  const list = (
    <ScrollView
      testID="locations-list"
      style={tablet ? styles.splitList : undefined}
      contentContainerStyle={[styles.list, { paddingBottom: bottomPadding }]}
      contentOffset={{ x: 0, y: saved.listOffset }}
      onScroll={(event) =>
        writeLocationsHubUi({ listOffset: event.nativeEvent.contentOffset.y })
      }
      scrollEventThrottle={16}
      refreshControl={<RefreshControl refreshing={loading} onRefresh={() => void refresh()} />}
    >
      {listBody}
    </ScrollView>
  );

  return (
    <View style={[styles.flex, tablet ? styles.split : null, { backgroundColor: colors.pageBackground }]}>
      {list}
      {tablet ? (
        <View style={styles.splitDetail}>
          <TabletPane
            section={section}
            selectedId={selectedId}
            overview={selectedOverview}
            locationName={selectedLocation?.name}
            focus={focus ?? 'sell_items'}
            currency={resolveDisplayCurrency(selectedOverview?.account?.currency, meCurrency)}
            actions={actions}
            statsFailed={overviews.statsFailed}
            onRetryStats={() => void overviews.refresh()}
            bottomPadding={bottomPadding}
            onBackToOverview={() => {
              leaveEditor(() => {
                setSection(undefined);
                writeLocationsHubUi({ section: undefined });
                void overviews.refresh();
                void refresh();
              });
            }}
          />
        </View>
      ) : null}
      {showTransfers ? (
        <TransferRequestDetailSheet
          visible={!!detailRequestId}
          requestId={detailRequestId}
          businessId={me?.business?.id}
          viewerBusinessId={me?.business?.id}
          onDismiss={() => {
            setDetailRequestId(null);
            onTransferHandled?.();
          }}
          onChanged={() => {
            setTransferRefresh((n) => n + 1);
            void refresh();
          }}
        />
      ) : null}
    </View>
  );
}

function TabletPane({
  section,
  selectedId,
  overview,
  locationName,
  focus,
  currency,
  actions,
  statsFailed,
  onRetryStats,
  bottomPadding,
  onBackToOverview,
}: {
  section?: LocationSettingId;
  selectedId?: string;
  overview: ReturnType<typeof useBusinessLocationOverviews>['overviews'][number] | undefined;
  locationName?: string;
  focus: unknown;
  currency: string;
  actions: ReturnType<typeof useLocationDetailActions>;
  statsFailed: boolean;
  onRetryStats: () => void;
  bottomPadding: number;
  onBackToOverview: () => void;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const navigation = useNavigation<Nav>();
  if (!selectedId) {
    return (
      <Text style={{ padding: 24, color: colors.text.secondary }}>
        {t('business.locations.hub.selectLocation', 'Select a location to see its numbers and settings.')}
      </Text>
    );
  }
  if (section && selectedId) {
    return (
      <View style={styles.flex}>
        <PaneEditor
          key={selectedId + ':' + section}
          locationId={selectedId}
          locationName={locationName}
          section={section}
          navigation={navigation}
          onDone={onBackToOverview}
        />
      </View>
    );
  }
  if (!overview) return <ActivityIndicator style={{ marginTop: 24 }} />;
  return (
    <LocationDetailView
      overview={overview}
      focus={focus}
      currency={currency}
      actions={{ ...actions, onRetryStats }}
      statsFailed={statsFailed}
      bottomPadding={bottomPadding}
    />
  );
}

function PaneEditor({
  locationId,
  locationName,
  section,
  navigation,
  onDone,
}: {
  locationId: string;
  locationName?: string;
  section: LocationSettingId;
  navigation: Nav;
  onDone: () => void;
}) {
  const [overrideId, setOverrideId] = useState<string | null>(null);
  const currentId = overrideId ?? locationId;
  const paneNav = {
    ...navigation,
    goBack: onDone,
    setOptions: () => undefined,
    setParams: (params: { locationId?: string }) => {
      if (params.locationId) setOverrideId(params.locationId);
    },
  } as unknown as Nav;
  if (section === 'hours') {
    return (
      <BusinessLocationHoursScreen
        route={
          {
            key: 'hours',
            name: 'BusinessLocationHours',
            params: { locationId: currentId },
          } as never
        }
        navigation={paneNav as never}
      />
    );
  }
  if (section === 'tables') {
    return (
      <BusinessLocationTablesScreen
        route={
          {
            key: 'tables',
            name: 'BusinessLocationTables',
            params: { locationId: currentId, locationName },
          } as never
        }
        navigation={paneNav as never}
      />
    );
  }
  if (section === 'dedicated-agents') {
    return (
      <BusinessLocationDedicatedAgentsScreen
        route={
          {
            key: 'agents',
            name: 'BusinessLocationDedicatedAgents',
            params: { locationId: currentId },
          } as never
        }
        navigation={paneNav as never}
      />
    );
  }
  return (
    <BusinessLocationSectionScreen
      route={
        {
          key: 'section',
          name: 'BusinessLocationSection',
          params: { locationId: currentId, section },
        } as never
      }
      navigation={paneNav as never}
    />
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  center: { flex: 1, padding: spacing.md, justifyContent: 'center', gap: spacing.sm },
  list: { padding: spacing.md },
  empty: { borderRadius: 24, padding: spacing.lg, alignItems: 'center', gap: spacing.sm },
  emptyText: { textAlign: 'center' },
  split: { flexDirection: 'row' },
  splitList: { width: 320, borderRightWidth: 1, borderRightColor: '#00000014' },
  splitDetail: { flex: 1 },
});
