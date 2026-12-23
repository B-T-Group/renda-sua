import React, { useLayoutEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Button } from 'react-native-paper';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useTheme } from '../../contexts/ThemeContext';
import { LocationsHub } from '../../components/business/locations/LocationsHub';
import { useMainTabContentBottomPadding } from '../../hooks/useMainTabContentBottomPadding';
import { useBusinessLocationsList } from '../../hooks/business/useBusinessLocationsList';
import type { BusinessRootStackParamList } from '../../navigation/types';

type Nav = NativeStackNavigationProp<BusinessRootStackParamList>;

/** Locations tab: always the list, including when there is one location. */
export default function BusinessLocationsTabScreen() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const navigation = useNavigation<Nav>();
  const bottom = useMainTabContentBottomPadding(96);
  const { primaryAddressCountry } = useBusinessLocationsList();

  useLayoutEffect(() => {
    navigation.setOptions({
      headerRight: () => (
        <Button
          testID="locations-add"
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
    <View style={[styles.flex, { backgroundColor: colors.pageBackground }]}>
      <LocationsHub bottomPadding={bottom} showTransfers />
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
});
