import React, { useEffect, useLayoutEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Button, Snackbar } from 'react-native-paper';
import { useNavigation, useRoute } from '@react-navigation/native';
import type {
  NativeStackNavigationProp,
  NativeStackScreenProps,
} from '@react-navigation/native-stack';
import { useTheme } from '../../contexts/ThemeContext';
import { LocationsHub } from '../../components/business/locations/LocationsHub';
import { useBusinessLocationsList } from '../../hooks/business/useBusinessLocationsList';
import type { BusinessRootStackParamList } from '../../navigation/types';

type Nav = NativeStackNavigationProp<BusinessRootStackParamList>;
type Route = NativeStackScreenProps<
  BusinessRootStackParamList,
  'BusinessLocationsList'
>['route'];

/** Menu / dashboard Locations: the same list as the tab, plus transfer requests. */
export default function BusinessLocationsListScreen() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const navigation = useNavigation<Nav>();
  const route = useRoute<Route>();
  const { primaryAddressCountry } = useBusinessLocationsList();
  const [transferRequestId, setTransferRequestId] = useState<string | null>(
    route.params?.transferRequestId ?? null
  );
  const [snack, setSnack] = useState<string | null>(null);

  useEffect(() => {
    const id = route.params?.transferRequestId;
    if (!id) return;
    setTransferRequestId(id);
    navigation.setParams({ transferRequestId: undefined });
  }, [route.params?.transferRequestId, navigation]);

  useEffect(() => {
    if (!route.params?.hoursUpdated) return;
    setSnack(t('business.locations.operatingHours.saved', 'Operating hours updated'));
    navigation.setParams({ hoursUpdated: undefined });
  }, [route.params?.hoursUpdated, navigation, t]);

  useLayoutEffect(() => {
    navigation.setOptions({
      headerRight: () => (
        <Button
          compact
          disabled={!primaryAddressCountry}
          onPress={() => navigation.navigate('BusinessLocationForm', {})}
        >
          {t('business.locations.addLocation', 'Add location')}
        </Button>
      ),
    });
  }, [navigation, primaryAddressCountry, t]);

  return (
    <View style={[styles.container, { backgroundColor: colors.background.default }]}>
      <LocationsHub
        showTransfers
        transferRequestId={transferRequestId}
        onTransferHandled={() => setTransferRequestId(null)}
        bottomPadding={96}
      />
      <Snackbar visible={!!snack} onDismiss={() => setSnack(null)} duration={4000}>
        {snack}
      </Snackbar>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
});
