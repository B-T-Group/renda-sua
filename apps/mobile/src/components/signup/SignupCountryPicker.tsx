import React from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../contexts/ThemeContext';
import { isoToFlagEmoji } from '../../utils/countryFlagEmoji';

export const SIGNUP_COUNTRIES = [
  { code: 'CM', labelEn: 'Cameroon', labelFr: 'Cameroun' },
  { code: 'GA', labelEn: 'Gabon', labelFr: 'Gabon' },
  { code: 'CA', labelEn: 'Canada', labelFr: 'Canada' },
  { code: 'US', labelEn: 'United States', labelFr: 'États-Unis' },
  { code: 'FR', labelEn: 'France', labelFr: 'France' },
  { code: 'CD', labelEn: 'DR Congo', labelFr: 'RD Congo' },
  { code: 'CI', labelEn: 'Côte d’Ivoire', labelFr: 'Côte d’Ivoire' },
  { code: 'SN', labelEn: 'Senegal', labelFr: 'Sénégal' },
];

export function initialSignupCountry(preferred?: string | null): string {
  const code = preferred?.trim().toUpperCase();
  return code && SIGNUP_COUNTRIES.some((c) => c.code === code) ? code : 'CM';
}

export function SignupCountryPicker({
  value,
  onChange,
  disabled = false,
  wrap = false,
}: {
  value: string;
  onChange: (code: string) => void;
  disabled?: boolean;
  wrap?: boolean;
}) {
  const { t, i18n } = useTranslation();
  const isFr = i18n?.language?.toLowerCase().startsWith('fr');
  const { colors } = useTheme();
  const options = SIGNUP_COUNTRIES.map((c) => {
    const active = value === c.code;
    const label = isFr ? c.labelFr : c.labelEn;
    return (
      <Pressable
        key={c.code}
        disabled={disabled}
        onPress={() => onChange(c.code)}
        accessibilityRole="radio"
        accessibilityLabel={label}
        accessibilityState={{ checked: active, selected: active, disabled }}
        testID={'signup-country-' + c.code}
        style={[
          styles.chip,
          wrap && styles.wrappedChip,
          {
            borderColor: active ? colors.primary.main : colors.divider,
            backgroundColor: active ? colors.primary.main : colors.surface,
          },
        ]}
      >
        <Text accessible={false} style={styles.flag}>
          {isoToFlagEmoji(c.code)}
        </Text>
        <Text
          style={{
            color: active ? '#fff' : colors.text.primary,
            fontWeight: '600',
          }}
        >
          {label}
        </Text>
      </Pressable>
    );
  });
  return (
    <View style={{ marginTop: 12, marginBottom: 8 }}>
      <Text
        style={{
          fontWeight: '600',
          color: colors.text.primary,
          marginBottom: 6,
        }}
      >
        {t('presignup.countryLabel', isFr ? 'Pays' : 'Country')}
      </Text>
      {wrap ? (
        <View style={styles.wrap} accessibilityRole="radiogroup">
          {options}
        </View>
      ) : (
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          {options}
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingVertical: 8,
    marginRight: 8,
  },
  wrappedChip: { marginRight: 0 },
  flag: { fontSize: 18, marginRight: 6 },
});
