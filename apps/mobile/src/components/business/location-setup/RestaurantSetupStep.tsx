import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { RadioButton, Text } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../../contexts/ThemeContext';
import { fontFamily } from '../../../theme/fonts';

export interface RestaurantSetupStepProps {
  value: boolean | null;
  onChange: (isRestaurant: boolean) => void;
  itemCommissionPercent: number;
  restaurantCommissionPercent: number;
  countryName?: string | null;
  disabled?: boolean;
}

export function RestaurantSetupStep({
  value,
  onChange,
  itemCommissionPercent,
  restaurantCommissionPercent,
  countryName,
  disabled = false,
}: RestaurantSetupStepProps) {
  const { t } = useTranslation();
  const { colors, borderRadius, spacing } = useTheme();

  const retailRateLabel = countryName
    ? t('locationSetup.restaurant.retailRateInCountry', 'Commission in {{country}}', {
        country: countryName,
      })
    : t('locationSetup.restaurant.retailRate', 'Retail commission');

  return (
    <View style={styles.root}>
      <Pressable
        onPress={() => onChange(true)}
        disabled={disabled}
        accessibilityRole="radio"
        accessibilityState={{ checked: value === true, disabled }}
        testID="setup-restaurant-yes"
        style={[
          styles.card,
          {
            borderRadius: borderRadius.lg,
            backgroundColor:
              value === true ? colors.primarySubtle : colors.background.paper,
            borderColor: value === true ? colors.primary.main : colors.divider,
            borderWidth: value === true ? 2 : 1,
            padding: spacing.md,
          },
        ]}
      >
        <View style={styles.cardHeader}>
          <View style={styles.cardTextCol}>
            <Text
              variant="titleSmall"
              style={[styles.cardTitle, { color: colors.text.primary }]}
            >
              {t(
                'locationSetup.restaurant.yesTitle',
                'Yes, we serve prepared meals / food'
              )}
            </Text>
            <Text
              variant="bodySmall"
              style={[styles.cardDesc, { color: colors.text.secondary }]}
            >
              {t(
                'locationSetup.restaurant.yesDesc',
                'Restaurants, cafés and places that prepare meals. Your location will appear in Food.'
              )}
            </Text>
          </View>
          <View pointerEvents="none">
            <RadioButton.Android
              value="yes"
              status={value === true ? 'checked' : 'unchecked'}
              color={colors.primary.main}
            />
          </View>
        </View>
        <View style={[styles.rateRow, { borderTopColor: colors.divider }]}>
          <Text variant="bodySmall" style={{ color: colors.text.secondary }}>
            {t('locationSetup.restaurant.restaurantRate', 'Restaurant commission')}
          </Text>
          <Text
            variant="labelLarge"
            style={[styles.rateValue, { color: colors.primary.main }]}
          >
            {restaurantCommissionPercent}%
          </Text>
        </View>
      </Pressable>

      <Pressable
        onPress={() => onChange(false)}
        disabled={disabled}
        accessibilityRole="radio"
        accessibilityState={{ checked: value === false, disabled }}
        testID="setup-restaurant-no"
        style={[
          styles.card,
          {
            borderRadius: borderRadius.lg,
            backgroundColor:
              value === false ? colors.primarySubtle : colors.background.paper,
            borderColor: value === false ? colors.primary.main : colors.divider,
            borderWidth: value === false ? 2 : 1,
            padding: spacing.md,
            marginTop: spacing.sm,
          },
        ]}
      >
        <View style={styles.cardHeader}>
          <View style={styles.cardTextCol}>
            <Text
              variant="titleSmall"
              style={[styles.cardTitle, { color: colors.text.primary }]}
            >
              {t(
                'locationSetup.restaurant.noTitle',
                'No, retail / products / other'
              )}
            </Text>
            <Text
              variant="bodySmall"
              style={[styles.cardDesc, { color: colors.text.secondary }]}
            >
              {t(
                'locationSetup.restaurant.noDesc',
                'Shops selling products, packaged groceries, rentals or other goods.'
              )}
            </Text>
          </View>
          <View pointerEvents="none">
            <RadioButton.Android
              value="no"
              status={value === false ? 'checked' : 'unchecked'}
              color={colors.primary.main}
            />
          </View>
        </View>
        <View style={[styles.rateRow, { borderTopColor: colors.divider }]}>
          <Text variant="bodySmall" style={{ color: colors.text.secondary }}>
            {retailRateLabel}
          </Text>
          <Text
            variant="labelLarge"
            style={[styles.rateValue, { color: colors.primary.main }]}
          >
            {itemCommissionPercent}%
          </Text>
        </View>
      </Pressable>

      <View style={[styles.infoRow, { marginTop: spacing.md }]}>
        <MaterialCommunityIcons
          name="information-outline"
          size={16}
          color={colors.text.secondary}
          style={styles.infoIcon}
        />
        <Text
          variant="bodySmall"
          style={[styles.infoText, { color: colors.text.secondary }]}
        >
          {t(
            'locationSetup.restaurant.packagedNote',
            'Choose No if you only sell packaged food or groceries. You can change this later in Location settings.'
          )}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { width: '100%' },
  card: { width: '100%' },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 8,
  },
  cardTextCol: { flex: 1 },
  cardTitle: { fontFamily: fontFamily.bold },
  cardDesc: { marginTop: 4, lineHeight: 18 },
  rateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  rateValue: { fontFamily: fontFamily.bold },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 6,
  },
  infoIcon: { marginTop: 2 },
  infoText: { flex: 1, lineHeight: 18 },
});
