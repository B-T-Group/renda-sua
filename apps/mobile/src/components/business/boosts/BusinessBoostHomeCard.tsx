import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from 'react-native-paper';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useTranslation } from 'react-i18next';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useTheme } from '../../../contexts/ThemeContext';
import { fontFamily } from '../../../theme/fonts';
import type { BusinessRootStackParamList } from '../../../navigation/types';

/** Business Home: "Boost your business". Static card, no request. */
export function BusinessBoostHomeCard() {
  const { t } = useTranslation();
  const { colors, spacing, borderRadius } = useTheme();
  const navigation = useNavigation<NativeStackNavigationProp<BusinessRootStackParamList>>();
  return (
    <View
      testID="home-boost-card"
      style={[
        styles.card,
        {
          borderColor: colors.accent.main,
          backgroundColor: colors.accent.tint,
          borderRadius: borderRadius.lg,
          padding: spacing.md,
          marginBottom: spacing.md,
        },
      ]}
    >
      <View style={styles.row}>
        <MaterialCommunityIcons name="bullhorn-outline" size={22} color={colors.accent.text} />
        <Text style={[styles.title, { color: colors.accent.text }]}>
          {t('business.boosts.home.title', 'Boost your business')}
        </Text>
      </View>
      <Text variant="bodyMedium" style={{ color: colors.text.primary, marginTop: 4 }}>
        {t('business.boosts.home.body', 'Show your store to more people nearby on Facebook.')}
      </Text>
      <View style={[styles.row, { marginTop: spacing.sm, gap: spacing.sm }]}>
        <Pressable
          testID="home-boost-start"
          accessibilityRole="button"
          onPress={() => navigation.navigate('BusinessBoostCreate', undefined)}
          style={[styles.btn, { backgroundColor: colors.primary.main, borderRadius: borderRadius.button }]}
        >
          <Text style={{ color: '#FFFFFF', fontFamily: fontFamily.semibold }}>
            {t('business.boosts.home.start', 'Get started')}
          </Text>
        </Pressable>
        <Pressable
          testID="home-boost-list"
          accessibilityRole="button"
          onPress={() => navigation.navigate('BusinessBoosts')}
          style={styles.link}
        >
          <Text style={{ color: colors.primary.main, fontFamily: fontFamily.semibold }}>
            {t('business.boosts.home.myBoosts', 'My boosts')}
          </Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1.5 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { fontFamily: fontFamily.display, fontSize: 17 },
  btn: { paddingHorizontal: 16, paddingVertical: 10 },
  link: { paddingHorizontal: 4, paddingVertical: 10 },
});
