import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from 'react-native-paper';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../contexts/ThemeContext';
import { MenuConnectedServer } from '../common/MenuConnectedServer';
import { formatAppFooterLabel } from '../../utils/appVersion';

export interface MenuFooterProps {
  productName: string;
  onTerms: () => void;
  onPrivacy: () => void;
  onLogout: () => void;
}

/** Log out button, Terms · Privacy links and app version at the bottom of persona menus. */
export function MenuFooter({ productName, onTerms, onPrivacy, onLogout }: MenuFooterProps) {
  const { t } = useTranslation();
  const { colors, spacing, swiftRadius } = useTheme();
  return (
    <View>
      <Pressable
        onPress={onLogout}
        accessibilityRole="button"
        testID="menu-logout"
        style={({ pressed }) => [
          styles.logoutBtn,
          {
            backgroundColor: colors.error.main + '0e',
            borderColor: colors.error.main + '40',
            ...swiftRadius.card,
            marginBottom: spacing.lg,
            opacity: pressed ? 0.85 : 1,
          },
        ]}
      >
        <MaterialCommunityIcons name="logout" size={20} color={colors.error.main} />
        <Text variant="bodyMedium" style={[styles.logoutLabel, { color: colors.error.main }]}>
          {t('auth.logout', 'Log out')}
        </Text>
      </Pressable>

      <View style={[styles.footer, { borderTopColor: colors.divider }]}>
        <View style={styles.links}>
          <Pressable onPress={onTerms} accessibilityRole="link" hitSlop={8}>
            <Text variant="bodySmall" style={[styles.link, { color: colors.text.secondary }]}>
              {t('menuTab.footerTerms', 'Terms')}
            </Text>
          </Pressable>
          <Text variant="bodySmall" style={{ color: colors.text.disabled }}>
            ·
          </Text>
          <Pressable onPress={onPrivacy} accessibilityRole="link" hitSlop={8}>
            <Text variant="bodySmall" style={[styles.link, { color: colors.text.secondary }]}>
              {t('menuTab.footerPrivacy', 'Privacy')}
            </Text>
          </Pressable>
        </View>
        <Text variant="bodySmall" style={[styles.footerText, { color: colors.text.disabled }]}>
          {formatAppFooterLabel(productName)}
        </Text>
        <MenuConnectedServer color={colors.text.disabled} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  logoutBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 14,
    borderWidth: 1,
    justifyContent: 'center',
  },
  logoutLabel: { fontWeight: '700' },
  footer: {
    paddingTop: 16,
    paddingBottom: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    gap: 6,
  },
  links: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  link: { textDecorationLine: 'underline', fontWeight: '600' },
  footerText: { letterSpacing: 0.3 },
});
