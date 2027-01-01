import { memo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from 'react-native-paper';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../contexts/ThemeContext';
import { useLanguage } from '../../hooks/useLanguage';
import { MenuBottomSheet as BottomSheet } from './MenuBottomSheet';
import { UserMenuRow } from '../common/UserMenuRow';

/** "Language · Français" row that opens a sheet to pick the app language. */
export const MenuLanguageRow = memo(function MenuLanguageRow() {
  const { t } = useTranslation();
  const { colors, spacing } = useTheme();
  const { currentLanguage, changeLanguage, getAvailableLanguages } = useLanguage();
  const [open, setOpen] = useState(false);
  const languages = getAvailableLanguages();
  const activeCode = currentLanguage.startsWith('en') ? 'en' : 'fr';
  const activeName = languages.find((l) => l.code === activeCode)?.name ?? activeCode;

  return (
    <>
      <UserMenuRow
        icon="translate"
        label={t('settings.language', 'Language')}
        onPress={() => setOpen(true)}
        trailingElement={
          <View style={styles.trailing}>
            <Text variant="bodyMedium" style={{ color: colors.text.secondary }}>
              {activeName}
            </Text>
            <MaterialCommunityIcons name="chevron-right" size={20} color={colors.text.disabled} />
          </View>
        }
      />
      <BottomSheet
        visible={open}
        onClose={() => setOpen(false)}
        title={t('settings.chooseLanguage', 'Choose language')}
      >
        <View style={{ paddingBottom: spacing.md, gap: spacing.sm }}>
          {languages.map((lang) => {
            const selected = lang.code === activeCode;
            return (
              <Pressable
                key={lang.code}
                accessibilityRole="radio"
                accessibilityState={{ selected }}
                accessibilityLabel={lang.name}
                testID={`menu-language-${lang.code}`}
                onPress={() => {
                  setOpen(false);
                  if (!selected) void changeLanguage(lang.code);
                }}
                style={({ pressed }) => [
                  styles.option,
                  {
                    borderColor: selected ? colors.primary.main : colors.divider,
                    backgroundColor: selected ? colors.primaryTint : colors.surface,
                    opacity: pressed ? 0.9 : 1,
                  },
                ]}
              >
                <Text style={styles.flag}>{lang.flag}</Text>
                <Text
                  variant="bodyLarge"
                  style={[styles.name, { color: colors.text.primary }]}
                >
                  {lang.name}
                </Text>
                {selected ? (
                  <MaterialCommunityIcons name="check-circle" size={22} color={colors.primary.main} />
                ) : null}
              </Pressable>
            );
          })}
        </View>
      </BottomSheet>
    </>
  );
});

const styles = StyleSheet.create({
  trailing: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderWidth: 1,
    borderRadius: 12,
  },
  flag: { fontSize: 22 },
  name: { flex: 1, fontWeight: '600' },
});
