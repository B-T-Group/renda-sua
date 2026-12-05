import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Searchbar, Text } from 'react-native-paper';
import { useNavigation } from '@react-navigation/native';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useTheme } from '../../contexts/ThemeContext';
import { useBusinessAdminTiles } from '../../hooks/business/useBusinessAdminTiles';
import { ADMIN_GROUPS, filterAdminTiles } from '../../utils/businessHomeMode';
import type { BusinessAdminTile } from '../../utils/businessAdminTiles';

type Nav = { navigate: (screen: string) => void };

/**
 * Admin hub: one place for the admin modules that used to be 12 cards on
 * Home plus the Menu → Admin section. Opened from Home's Admin header button
 * (admins only); the tiles keep their existing permission checks.
 */
export default function BusinessAdminHubScreen() {
  const { t } = useTranslation();
  const { colors, spacing, borderRadius, swiftRadius } = useTheme();
  const navigation = useNavigation<Nav>();
  const { tiles } = useBusinessAdminTiles();
  const [query, setQuery] = useState('');

  const shown = useMemo(() => {
    const labelled = tiles.map((tile) => ({
      ...tile,
      title: t(tile.titleKey, tile.titleDefault),
      subtitle: t(tile.subtitleKey, tile.subtitleDefault),
    }));
    return filterAdminTiles(labelled, query);
  }, [query, t, tiles]);

  const groups = ADMIN_GROUPS.map((group) => ({
    ...group,
    tiles: shown.filter((tile) => tile.group === group.id),
  })).filter((group) => group.tiles.length > 0);

  const renderTile = (tile: BusinessAdminTile & { title: string; subtitle: string }) => (
    <Pressable
      key={tile.id}
      testID={`admin-hub-tile-${tile.id}`}
      accessibilityRole="button"
      accessibilityLabel={tile.title}
      onPress={() => navigation.navigate(tile.screen)}
      style={({ pressed }) => [
        styles.tile,
        {
          backgroundColor: colors.surface,
          borderColor: colors.divider,
          ...swiftRadius.card,
          opacity: pressed ? 0.85 : 1,
        },
      ]}
    >
      <View style={[styles.tileIcon, { backgroundColor: colors.primaryTint, borderRadius: borderRadius.icon }]}>
        <MaterialCommunityIcons
          name={tile.icon as keyof typeof MaterialCommunityIcons.glyphMap}
          size={22}
          color={colors.primary.main}
        />
      </View>
      <View style={styles.flex}>
        <Text variant="titleSmall" style={{ color: colors.text.primary, fontWeight: '700' }}>
          {tile.title}
        </Text>
        <Text variant="bodySmall" style={{ color: colors.text.secondary }} numberOfLines={2}>
          {tile.subtitle}
        </Text>
      </View>
      <MaterialCommunityIcons name="chevron-right" size={22} color={colors.text.secondary} />
    </Pressable>
  );

  return (
    <ScrollView
      testID="business-admin-hub"
      style={{ backgroundColor: colors.pageBackground }}
      contentContainerStyle={{ padding: spacing.md, paddingBottom: spacing.xl }}
      keyboardShouldPersistTaps="handled"
    >
      <Text variant="bodyMedium" style={{ color: colors.text.secondary, marginBottom: spacing.sm }}>
        {t('business.adminHub.subtitle', 'Platform tools for your team. Only admins see this.')}
      </Text>
      <Searchbar
        testID="admin-hub-search"
        value={query}
        onChangeText={setQuery}
        placeholder={t('business.adminHub.search', 'Search admin tools')}
        style={{ backgroundColor: colors.surface, marginBottom: spacing.md, elevation: 0, borderWidth: 1, borderColor: colors.divider }}
      />
      {groups.length === 0 ? (
        <Text testID="admin-hub-empty" style={{ color: colors.text.secondary, textAlign: 'center', marginTop: spacing.lg }}>
          {t('business.adminHub.empty', 'No admin tool matches “{{query}}”.', { query })}
        </Text>
      ) : null}
      {groups.map((group) => (
        <View key={group.id} testID={`admin-hub-group-${group.id}`} style={{ marginBottom: spacing.md }}>
          <Text
            variant="labelLarge"
            style={{ color: colors.text.secondary, fontWeight: '700', marginBottom: spacing.xs, textTransform: 'uppercase', letterSpacing: 0.6 }}
          >
            {t(group.titleKey, group.titleDefault)}
          </Text>
          <View style={{ gap: spacing.xs }}>{group.tiles.map(renderTile)}</View>
        </View>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  tile: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderWidth: 1,
  },
  tileIcon: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
});
