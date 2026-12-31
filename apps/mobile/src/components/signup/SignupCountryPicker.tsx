import React, { useEffect, useState } from 'react';
import { FlatList, Keyboard, KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { Icon, Text } from 'react-native-paper';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../contexts/ThemeContext';
import { isoToFlagEmoji } from '../../utils/countryFlagEmoji';
import { SIGNUP_COUNTRIES, filterSignupCountries } from './signupCountries';

export { SIGNUP_COUNTRIES, initialSignupCountry } from './signupCountries';

export function SignupCountryPicker({ value, onChange, disabled = false, error = false }: {
  value: string;
  onChange: (code: string) => void;
  disabled?: boolean;
  error?: boolean;
}) {
  const { t, i18n } = useTranslation();
  const fr = i18n?.language?.toLowerCase().startsWith('fr');
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const selected = SIGNUP_COUNTRIES.find((c) => c.code === value);
  const placeholder = fr ? 'Sélectionnez votre pays' : 'Select your country';
  const label = t('presignup.countryLabel', fr ? 'Pays' : 'Country');
  const name = selected ? (fr ? selected.labelFr : selected.labelEn) : placeholder;

  useEffect(() => {
    if (!open) setQuery('');
  }, [open]);

  return (
    <View style={{ marginTop: 12, marginBottom: 8 }}>
      <Text style={{ fontWeight: '600', color: colors.text.primary, marginBottom: 6 }}>{label}</Text>
      <Pressable
        disabled={disabled}
        onPress={() => { Keyboard.dismiss(); setOpen(true); }}
        accessibilityRole="button"
        accessibilityLabel={label + ', ' + name}
        accessibilityState={{ disabled, expanded: open }}
        testID="signup-country-select"
        style={[styles.field, { backgroundColor: colors.surface, borderColor: error ? '#DC2626' : colors.divider }]}
      >
        {selected ? <Text style={styles.flag}>{isoToFlagEmoji(selected.code)}</Text> : null}
        <Text style={{ flex: 1, fontSize: 16, color: selected ? colors.text.primary : colors.text.secondary }}>{name}</Text>
        <Icon source="chevron-down" size={22} color={colors.text.secondary} />
      </Pressable>
      <Modal visible={open} transparent animationType="slide" onRequestClose={() => setOpen(false)}>
        <KeyboardAvoidingView style={styles.backdrop} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setOpen(false)} accessibilityRole="button" accessibilityLabel={fr ? 'Fermer' : 'Close'} />
          <View accessibilityViewIsModal style={[styles.sheet, { backgroundColor: colors.surface, paddingBottom: insets.bottom + 12 }]} testID="signup-country-sheet">
            <View style={styles.header}>
              <Text accessibilityRole="header" style={{ flex: 1, fontSize: 20, fontWeight: '700', color: colors.text.primary }}>{placeholder}</Text>
              <Pressable onPress={() => setOpen(false)} accessibilityRole="button" accessibilityLabel={fr ? 'Fermer' : 'Close'} hitSlop={8}>
                <Icon source="close" size={24} color={colors.text.primary} />
              </Pressable>
            </View>
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder={fr ? 'Rechercher un pays' : 'Search for a country'}
              accessibilityLabel={fr ? 'Rechercher un pays' : 'Search for a country'}
              placeholderTextColor={colors.text.secondary}
              autoCorrect={false}
              returnKeyType="search"
              testID="signup-country-search"
              style={[styles.search, { backgroundColor: colors.pageBackground, borderColor: colors.divider, color: colors.text.primary }]}
            />
            <FlatList
              data={filterSignupCountries(query)}
              keyExtractor={(c) => c.code}
              keyboardShouldPersistTaps="handled"
              initialNumToRender={10}
              ListEmptyComponent={<Text style={{ padding: 16, color: colors.text.secondary }}>{fr ? 'Aucun pays trouvé.' : 'No country found.'}</Text>}
              renderItem={({ item: c }) => {
                const active = value === c.code;
                const countryName = fr ? c.labelFr : c.labelEn;
                return (
                  <Pressable
                    accessibilityRole="radio"
                    accessibilityLabel={countryName}
                    accessibilityState={{ checked: active, selected: active }}
                    testID={'signup-country-' + c.code}
                    onPress={() => { onChange(c.code); setOpen(false); }}
                    style={[styles.option, { borderBottomColor: colors.divider }]}
                  >
                    <Text style={styles.flag}>{isoToFlagEmoji(c.code)}</Text>
                    <Text style={{ flex: 1, fontSize: 16, color: colors.text.primary, fontWeight: active ? '700' : '400' }}>{countryName}</Text>
                    {active ? <Icon source="check" size={22} color={colors.primary.main} /> : null}
                  </Pressable>
                );
              }}
            />
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  field: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12, minHeight: 48 },
  flag: { fontSize: 20, marginRight: 10 },
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.45)' },
  sheet: { maxHeight: '80%', paddingTop: 20, paddingHorizontal: 20, borderTopLeftRadius: 24, borderTopRightRadius: 24 },
  header: { flexDirection: 'row', alignItems: 'center', marginBottom: 16 },
  search: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12, fontSize: 16, marginBottom: 8 },
  option: { flexDirection: 'row', alignItems: 'center', paddingVertical: 14, borderBottomWidth: StyleSheet.hairlineWidth },
});
