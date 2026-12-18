import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import { ActivityIndicator, Text } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../../contexts/ThemeContext';
import { fontFamily } from '../../../theme/fonts';
import {
  BOOST_RADIUS_OPTIONS,
  normalizeCitySearch,
  type BoostTargetMode,
} from '../../../utils/businessBoosts';
import { BoostRadiusCircle } from './BoostParts';

export interface BoostAreaSelectorProps {
  mode: BoostTargetMode;
  onModeChange: (mode: BoostTargetMode) => void;
  locationName: string;
  locationCity?: string | null;
  radius: number;
  onRadiusChange: (km: number) => void;
  canBoostLocation: boolean;
  countryCode: string | null;
  cities: string[];
  citiesLoading: boolean;
  selectedCity: string | null;
  onCityChange: (city: string | null) => void;
}

const MAX_VISIBLE_CITIES = 24;

export function BoostAreaSelector({
  mode,
  onModeChange,
  locationName,
  locationCity,
  radius,
  onRadiusChange,
  canBoostLocation,
  countryCode,
  cities,
  citiesLoading,
  selectedCity,
  onCityChange,
}: BoostAreaSelectorProps) {
  const { t } = useTranslation();
  const { colors, borderRadius } = useTheme();
  const [query, setQuery] = useState('');

  const filteredCities = useMemo(() => {
    const q = normalizeCitySearch(query);
    const matches = q ? cities.filter((c) => normalizeCitySearch(c).includes(q)) : cities;
    return matches.slice(0, MAX_VISIBLE_CITIES);
  }, [cities, query]);

  const aroundName = locationCity ? locationName + ', ' + locationCity : locationName;

  return (
    <View style={styles.root}>
      <View style={[styles.segmented, { borderColor: colors.divider, backgroundColor: colors.surface, borderRadius: borderRadius.md }]}>
        {(['area', 'city'] as const).map((m) => {
          const active = mode === m;
          const label =
            m === 'area'
              ? t('business.boosts.create.area.modeArea', 'Around your store')
              : t('business.boosts.create.area.modeCity', 'Whole city');
          return (
            <Pressable
              key={m}
              testID={m === 'area' ? 'boost-mode-area' : 'boost-mode-city'}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              onPress={() => onModeChange(m)}
              style={[
                styles.segment,
                {
                  backgroundColor: active ? colors.primary.main : 'transparent',
                  borderRadius: borderRadius.sm,
                },
              ]}
            >
              <Text
                style={{
                  color: active ? colors.primary.contrastText : colors.text.primary,
                  fontFamily: active ? fontFamily.semibold : fontFamily.regular,
                  fontSize: 13,
                }}
              >
                {label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {mode === 'area' ? (
        <>
          <BoostRadiusCircle km={radius} label={locationName} />
          <Text style={{ color: colors.text.primary }}>
            {t('business.boosts.create.area.around', 'Around {{name}}', { name: aroundName })}
          </Text>
          <View style={styles.chips}>
            {BOOST_RADIUS_OPTIONS.map((km) => {
              const selected = km === radius;
              return (
                <Pressable
                  key={km}
                  testID={'boost-radius-' + km}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  onPress={() => onRadiusChange(km)}
                  style={[
                    styles.chip,
                    {
                      borderColor: selected ? colors.primary.main : colors.divider,
                      backgroundColor: selected ? colors.primaryTint : colors.surface,
                      borderWidth: selected ? 2 : 1,
                    },
                  ]}
                >
                  <Text
                    style={{
                      color: selected ? colors.primary.main : colors.text.primary,
                      fontFamily: selected ? fontFamily.semibold : fontFamily.regular,
                    }}
                  >
                    {km} km
                  </Text>
                </Pressable>
              );
            })}
          </View>
          <Text style={[styles.small, { color: colors.text.secondary }]}>
            {t('business.boosts.create.area.hint', 'People within this distance of your store can see your ad.')}
          </Text>
          {!canBoostLocation ? (
            <Text style={{ color: colors.error.main }}>
              {t('business.boosts.create.area.noAddress', 'Add your store address before boosting it.')}
            </Text>
          ) : null}
        </>
      ) : (
        <>
          <View
            testID="boost-city-summary"
            style={[
              styles.cityCard,
              {
                borderColor: colors.divider,
                backgroundColor: colors.primaryTint,
                borderRadius: borderRadius.lg,
              },
            ]}
          >
            <Text style={{ color: colors.primary.main, fontFamily: fontFamily.semibold, fontSize: 16 }}>
              {selectedCity
                ? t('business.boosts.create.area.wholeCitySelected', 'Whole city · {{city}}', { city: selectedCity })
                : t('business.boosts.create.area.modeCity', 'Whole city')}
            </Text>
            <Text style={[styles.small, { color: colors.text.secondary, marginTop: 4 }]}>
              {selectedCity
                ? t('business.boosts.create.area.cityHintSelected', 'People across {{city}} can see your ad.', { city: selectedCity })
                : t('business.boosts.create.area.cityHint', 'Pick any city in your country to show your ad across the whole city.')}
            </Text>
          </View>

          {!countryCode ? (
            <Text testID="boost-city-no-country" style={{ color: colors.error.main }}>
              {t('business.boosts.create.area.noCountry', 'Add your store country before choosing a city.')}
            </Text>
          ) : citiesLoading ? (
            <View style={styles.inline}>
              <ActivityIndicator size="small" />
              <Text style={{ color: colors.text.secondary }}>
                {t('business.boosts.create.area.loadingCities', 'Loading cities…')}
              </Text>
            </View>
          ) : (
            <View style={styles.pickerWrap}>
              <TextInput
                testID="boost-city-search"
                value={query}
                onChangeText={setQuery}
                placeholder={t('business.boosts.create.area.cityPlaceholder', 'Search a city')}
                placeholderTextColor={colors.text.secondary}
                style={[
                  styles.searchInput,
                  {
                    color: colors.text.primary,
                    borderColor: colors.divider,
                    backgroundColor: colors.surface,
                    borderRadius: borderRadius.md,
                  },
                ]}
              />
              {filteredCities.length === 0 ? (
                <Text style={[styles.small, { color: colors.text.secondary }]}>
                  {t('business.boosts.create.area.noCityMatch', 'No matching city found')}
                </Text>
              ) : (
                <View style={styles.chips}>
                  {filteredCities.map((city) => {
                    const selected = city === selectedCity;
                    return (
                      <Pressable
                        key={city}
                        testID={'boost-city-option-' + city}
                        accessibilityRole="button"
                        accessibilityState={{ selected }}
                        onPress={() => onCityChange(city)}
                        style={[
                          styles.chip,
                          {
                            borderColor: selected ? colors.primary.main : colors.divider,
                            backgroundColor: selected ? colors.primaryTint : colors.surface,
                            borderWidth: selected ? 2 : 1,
                          },
                        ]}
                      >
                        <Text
                          style={{
                            color: selected ? colors.primary.main : colors.text.primary,
                            fontFamily: selected ? fontFamily.semibold : fontFamily.regular,
                          }}
                        >
                          {city}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              )}
            </View>
          )}
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: 14 },
  segmented: { flexDirection: 'row', borderWidth: 1, padding: 4, gap: 4 },
  segment: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 10, paddingHorizontal: 8 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999 },
  small: { fontSize: 12 },
  inline: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  cityCard: { borderWidth: 1, padding: 14 },
  pickerWrap: { gap: 10 },
  searchInput: { borderWidth: 1, paddingHorizontal: 12, paddingVertical: 10, fontSize: 15 },
});
