import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Button, Checkbox, HelperText, Text, TextInput } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../../contexts/ThemeContext';
import { fontFamily } from '../../../theme/fonts';
import { useLocationRestaurant } from '../../../hooks/business/useLocationRestaurant';
import { CUISINE_LABEL_MAX_LENGTH, normalizeCuisineLabel } from '../../../utils/restaurants';

/**
 * Location settings: "This location is a restaurant" + optional cuisine (owner only).
 * Hidden for delegates (they cannot read or change it).
 */
export function RestaurantOption({ locationId }: { locationId: string }) {
  const { t } = useTranslation();
  const { colors, shadows, swiftRadius, spacing } = useTheme();
  const { settings, loading, saving, error, save } = useLocationRestaurant(locationId);
  const [cuisine, setCuisine] = useState('');

  useEffect(() => {
    setCuisine(settings?.cuisine_label ?? '');
  }, [settings?.cuisine_label]);

  if (loading || !settings) return null;
  const on = settings.is_restaurant;
  const cuisineChanged = normalizeCuisineLabel(cuisine) !== (settings.cuisine_label ?? null);

  return (
    <View
      style={[
        styles.card,
        shadows.sm,
        swiftRadius.card,
        {
          backgroundColor: colors.surface,
          padding: spacing.lg,
          borderColor: on ? colors.primary.main : 'transparent',
        },
      ]}
      testID="location-restaurant-option"
    >
      <Pressable
        onPress={() => void save({ is_restaurant: !on })}
        disabled={saving}
        accessibilityRole="checkbox"
        accessibilityState={{ checked: on, disabled: saving }}
        style={styles.checkRow}
        testID="location-restaurant-toggle"
      >
        <View pointerEvents="none">
          <Checkbox.Android status={on ? 'checked' : 'unchecked'} color={colors.primary.main} />
        </View>
        <View style={styles.checkText}>
          <Text style={[styles.title, { color: colors.text.primary }]}>
            {t('business.locations.restaurant.label', 'This location is a restaurant')}
          </Text>
          <Text style={[styles.help, { color: colors.text.secondary }]}>
            {t(
              'business.locations.restaurant.help',
              'Turn this on if you serve cooked meals. Your menu appears in Food, grouped under your restaurant, and customers see a menu-style page.'
            )}
          </Text>
        </View>
      </Pressable>

      {on ? (
        <View style={{ gap: spacing.sm, marginTop: spacing.sm }}>
          <View style={[styles.badge, { backgroundColor: colors.accent.tint }]}>
            <Text style={[styles.badgeText, { color: colors.accent.text }]}>
              {t('business.locations.restaurant.shown', '✓ Shown in Food as a restaurant')}
            </Text>
          </View>
          <TextInput
            mode="outlined"
            label={t('business.locations.restaurant.cuisineLabel', 'Cuisine or style (optional)')}
            placeholder={t('business.locations.restaurant.cuisinePlaceholder', 'e.g. Cameroonian · Grill')}
            value={cuisine}
            onChangeText={(v) => setCuisine(v.slice(0, CUISINE_LABEL_MAX_LENGTH))}
            maxLength={CUISINE_LABEL_MAX_LENGTH}
            testID="location-restaurant-cuisine"
          />
          <HelperText type="info" visible style={styles.helper}>
            {t('business.locations.restaurant.cuisineHelp', 'Shown under your restaurant name.')}
            {` ${cuisine.length}/${CUISINE_LABEL_MAX_LENGTH}`}
          </HelperText>
          {cuisineChanged ? (
            <Button
              mode="contained"
              onPress={() => void save({ cuisine_label: cuisine })}
              loading={saving}
              disabled={saving}
            >
              {t('business.locations.restaurant.saveCuisine', 'Save cuisine')}
            </Button>
          ) : null}
        </View>
      ) : (
        <Text style={[styles.offHint, { color: colors.text.muted }]}>
          {t('business.locations.restaurant.offHint', 'Leave this off for a shop. Your items stay in Shop.')}
        </Text>
      )}
      {error ? (
        <HelperText type="error" visible>
          {error === 'owner_only'
            ? t('business.locations.payAfter.ownerOnly', 'Only the business owner can change this.')
            : t('business.locations.saveError', 'Failed to save location')}
        </HelperText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1.5 },
  checkRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 4 },
  checkText: { flex: 1, paddingTop: 6 },
  title: { fontFamily: fontFamily.bold, fontSize: 16 },
  help: { fontFamily: fontFamily.regular, fontSize: 14, lineHeight: 20, marginTop: 2 },
  badge: { alignSelf: 'flex-start', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 8 },
  badgeText: { fontFamily: fontFamily.semibold, fontSize: 13 },
  helper: { paddingHorizontal: 0, marginTop: -4 },
  offHint: { fontFamily: fontFamily.regular, fontSize: 13, marginTop: 6, marginLeft: 40 },
});
