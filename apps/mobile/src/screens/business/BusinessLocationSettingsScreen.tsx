import React, { useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Button, Switch, Text } from 'react-native-paper';
import { apiRequest } from '../../services/apiClient';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useTheme } from '../../contexts/ThemeContext';
import { useBusinessLocationsList } from '../../hooks/business/useBusinessLocationsList';
import type { BusinessRootStackParamList } from '../../navigation/types';
import { BusinessLocationSelector } from '../../components/business/locations/BusinessLocationSelector';
import { LocationEditorBack } from '../../components/business/locations/LocationEditorBack';
import { ItemHubRow } from '../../components/business/item-edit/ItemHubRow';
import { NoticeBanner } from '../../components/common/NoticeBanner';
import { FinishStoreSetupCard } from '../../components/business/FinishStoreSetupCard';
import {
  shortLocationAddress,
  type LocationSettingId,
} from '../../utils/locationHub';
import { formatOperatingHoursSummary } from '../../utils/operatingHours';
import { normalizeCommissionPricingMode } from '../../utils/buyerPrice';
import { getProfileMeCache } from '../../utils/dashboardDataCache';
import { readStoreSetupCache } from '../../utils/storeSetupEvents';

type Props = NativeStackScreenProps<
  BusinessRootStackParamList,
  'BusinessLocationSettings'
>;

/** Settings for one location, without loading sales or wallet statistics. */
export default function BusinessLocationSettingsScreen({
  route,
  navigation,
}: Props) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const { locations, loading, loaded, error, refresh } =
    useBusinessLocationsList();
  const [setupId, setSetupId] = useState<string | null>(null);
  const [, rerender] = useState(0);
  const [savingNegotiation, setSavingNegotiation] = useState(false);
  const [negotiationOverride, setNegotiationOverride] = useState<Record<string, boolean>>({});
  const requested = route.params?.locationId;
  const location =
    locations.find((l) => l.id === requested) ??
    locations.find((l) => l.is_primary) ??
    locations[0];
  const profile = getProfileMeCache()?.value.me;
  // Without a cached profile, let the restaurant settings screen enforce ownership.
  const owner = profile ? Boolean(profile.business?.id) : true;
  const setup = location
    ? readStoreSetupCache()?.find((l) => l.locationId === location.id)
    : undefined;

  if (setupId) {
    return (
      <FinishStoreSetupCard
        standalone={{
          locationId: setupId,
          onClose: () => {
            setSetupId(null);
            rerender((n) => n + 1);
            void refresh();
          },
        }}
      />
    );
  }

  const open = (section: LocationSettingId) => {
    if (!location) return;
    const locationId = location.id;
    if (section === 'hours')
      navigation.navigate('BusinessLocationHours', { locationId });
    else if (section === 'tables')
      navigation.navigate('BusinessLocationTables', {
        locationId,
        locationName: location.name,
      });
    else
      navigation.navigate('BusinessLocationSection', { locationId, section });
  };

  return (
    <View style={[styles.flex, { backgroundColor: colors.pageBackground }]}>
      <LocationEditorBack onPress={() => navigation.goBack()} />
      {!loaded && !error ? (
        <View style={styles.center}>
          <ActivityIndicator />
        </View>
      ) : (
        <ScrollView
          testID="business-location-settings"
          contentContainerStyle={styles.content}
          refreshControl={
            <RefreshControl
              refreshing={loading}
              onRefresh={() => void refresh()}
            />
          }
        >
          {error ? (
            <>
              <NoticeBanner
                tone="error"
                message={t(
                  'locationPicker.loadError',
                  'Could not load locations.'
                )}
              />
              <Button mode="outlined" onPress={() => void refresh()}>
                {t('common.retry', 'Retry')}
              </Button>
            </>
          ) : null}
          {!location && !error ? (
            <>
              <NoticeBanner
                tone="info"
                message={t(
                  'business.locations.hub.emptyLine',
                  'Add a place customers can order from.'
                )}
              />
              <Button
                mode="contained"
                onPress={() => navigation.navigate('BusinessLocationsList')}
                style={{ marginTop: 12 }}
              >
                {t('business.menu.locations', 'Locations')}
              </Button>
            </>
          ) : null}
          {location ? (
            <>
              <BusinessLocationSelector
                testID="settings-location-selector"
                locations={locations}
                selectedId={location.id}
                onSelect={(locationId) => navigation.setParams({ locationId })}
              />
              {setup && !setup.completed ? (
                <View style={{ marginBottom: 4 }}>
                  <NoticeBanner
                    tone="info"
                    message={t(
                      'locationPicker.finishSetupHelp',
                      'Choose pricing and confirm working hours before publishing items.'
                    )}
                    actionLabel={t(
                      'locationPicker.finishSetup',
                      'Finish setting up this location'
                    )}
                    onAction={() => setSetupId(location.id)}
                  />
                </View>
              ) : null}
              <ItemHubRow
                testID="location-settings-hours"
                icon="clock-outline"
                title={t(
                  'business.locations.openClosed.hoursTitle',
                  'Opening hours'
                )}
                summary={
                  location.is_restaurant && location.hours_confirmed === false
                    ? [
                        t('business.locations.hub.hoursUnconfirmed', 'Hours not confirmed yet'),
                        location.operating_hours
                          ? formatOperatingHoursSummary(location.operating_hours, (k, d) => t(k, d))
                          : '',
                      ]
                        .filter(Boolean)
                        .join(' · ')
                    : location.operating_hours
                      ? formatOperatingHoursSummary(location.operating_hours, (k, d) => t(k, d))
                      : t('business.locations.hub.hoursUnconfirmed', 'Hours not confirmed yet')
                }
                onPress={() => open('hours')}
              />
              <ItemHubRow
                testID="location-settings-commission"
                icon="tag-outline"
                title={t(
                  'business.locations.commissionMode.title',
                  'Commission pricing model'
                )}
                summary={
                  normalizeCommissionPricingMode(
                    location.commission_pricing_mode
                  ) === 'included_in_price'
                    ? t(
                        'business.locations.commissionMode.includedTitle',
                        'Included in your price'
                      )
                    : t(
                        'business.locations.commissionMode.addedTitle',
                        'Added to buyer price'
                      )
                }
                onPress={() => open('commission-pricing')}
              />
              {owner ? (
                <ItemHubRow
                  testID="location-settings-restaurant"
                  icon="silverware-fork-knife"
                  title={t(
                    'business.locations.hub.restaurant',
                    'Restaurant & cuisine'
                  )}
                  summary={
                    location.is_restaurant
                      ? location.cuisine_label ||
                        t(
                          'business.locations.hub.restaurantOn',
                          'Listed as a restaurant'
                        )
                      : t(
                          'business.locations.hub.restaurantOff',
                          'Not a restaurant'
                        )
                  }
                  onPress={() => open('restaurant')}
                />
              ) : null}
              <ItemHubRow
                testID="location-settings-address"
                icon="map-marker-outline"
                title={t('business.locations.address', 'Address')}
                summary={
                  shortLocationAddress(location.address) ||
                  t('business.locations.hub.noAddress', 'No address yet')
                }
                onPress={() => open('address')}
              />
              <ItemHubRow
                icon="storefront-outline"
                title={t('business.locations.hub.identity', 'Name & logo')}
                summary={location.name}
                onPress={() => open('identity')}
              />
              {location.is_restaurant ? (
                <ItemHubRow
                  icon="table-furniture"
                  title={t('business.locations.hub.tables', 'Tables')}
                  summary={t(
                    'business.locations.hub.tablesHelp',
                    'Eat-in tables for this location'
                  )}
                  onPress={() => open('tables')}
                />
              ) : null}
              <ItemHubRow
                icon="eye-outline"
                title={t(
                  'business.locations.hub.visibility',
                  'Store visibility'
                )}
                summary={
                  location.is_active
                    ? t('business.locations.hub.visible', 'Visible')
                    : t('business.locations.hub.hidden', 'Hidden')
                }
                onPress={() => open('visibility')}
              />
              <ItemHubRow
                icon="bell-outline"
                title={t('business.locations.hub.alerts', 'Order alerts')}
                summary={
                  location.order_alert_phone ||
                  t(
                    'business.locations.alerts.empty',
                    'Not set — alerts go to you only.'
                  )
                }
                onPress={() => open('alerts')}
              />
              <ItemHubRow
                icon="wallet-outline"
                title={t(
                  'business.locations.gettingPaid.title',
                  'Getting paid'
                )}
                summary={
                  location.mobile_payment_phone?.phone_e164 ||
                  t('business.locations.gettingPaid.title', 'Getting paid')
                }
                onPress={() => open('payments')}
              />
              <ItemHubRow
                icon="cash"
                title={t(
                  'business.locations.payAfter.section',
                  'How customers pay'
                )}
                summary={
                  location.pay_at_confirm
                    ? t(
                        'business.locations.hub.payAfterOn',
                        'Customers pay after you confirm'
                      )
                    : t(
                        'business.locations.hub.payAtOrder',
                        'Customers pay when they order'
                      )
                }
                onPress={() => open('customer-pay')}
              />

              {/* Price negotiation setting for this location */}
              <View
                testID="location-settings-negotiation"
                style={{
                  backgroundColor: colors.surface,
                  borderRadius: 12,
                  borderWidth: 1,
                  borderColor: colors.divider,
                  padding: 14,
                  marginVertical: 4,
                  gap: 6,
                }}
              >
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
                  <View style={{ flex: 1 }}>
                    <Text variant="titleSmall" style={{ color: colors.text.primary, fontWeight: '700' }}>
                      {t('priceNegotiation.locationSettings.allowOffersTitle', 'Allow offers on all items')}
                    </Text>
                    <Text variant="bodySmall" style={{ color: colors.text.secondary, marginTop: 2 }}>
                      {location.is_restaurant
                        ? t('priceNegotiation.locationSettings.restaurantExcluded', 'Restaurant items never accept offers.')
                        : t(
                            'priceNegotiation.locationSettings.allowOffersSub',
                            'Sets the default for every non-restaurant item at this location. Items can override this individually.'
                          )}
                    </Text>
                  </View>
                  <Switch
                    value={
                      location.is_restaurant
                        ? false
                        : (negotiationOverride[location.id] ??
                          Boolean((location as { negotiation_enabled?: boolean }).negotiation_enabled))
                    }
                    disabled={Boolean(location.is_restaurant) || savingNegotiation}
                    onValueChange={async (next) => {
                      setNegotiationOverride((prev) => ({ ...prev, [location.id]: next }));
                      setSavingNegotiation(true);
                      try {
                        await apiRequest(`/business-items/locations/${location.id}`, {
                          method: 'PATCH',
                          body: JSON.stringify({ negotiation_enabled: next }),
                        });
                        await refresh();
                      } catch {
                        setNegotiationOverride((prev) => ({ ...prev, [location.id]: !next }));
                      } finally {
                        setSavingNegotiation(false);
                      }
                    }}
                  />
                </View>
              </View>

              <ItemHubRow
                icon="cog-outline"
                title={t('business.locations.hub.manage', 'Manage location')}
                summary={
                  location.is_primary
                    ? t(
                        'business.locations.more.mainCurrent',
                        "This is your main location. It can't be deleted."
                      )
                    : t(
                        'business.locations.hub.manageHelp',
                        'Main location, transfer, or delete'
                      )
                }
                onPress={() => open('manage')}
              />
            </>
          ) : null}
          <Button
            mode="text"
            onPress={() => navigation.navigate('BusinessLocationsList')}
          >
            {t('locationPicker.allLocations', 'All locations and transfers')}
          </Button>
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  content: { padding: 16, paddingBottom: 40, gap: 8 },
});
