import React, { memo } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../contexts/ThemeContext';
import type { CatalogInventoryItem } from '../../types/inventoryCatalog';
import { InventoryCatalogGridTile } from './InventoryCatalogGridTile';

const SHELF_CARD_WIDTH = 156;

export interface CategoryShelfRailProps {
  categoryName: string;
  items: CatalogInventoryItem[];
  onSeeAll: (categoryName: string) => void;
  onItemPress?: (inventoryItemId: string) => void;
}

/** One titled category shelf: category name left, "See all" right, horizontal item cards. */
export const CategoryShelfRail = memo(function CategoryShelfRail({
  categoryName,
  items,
  onSeeAll,
  onItemPress,
}: CategoryShelfRailProps) {
  const { t } = useTranslation();
  const { colors, spacing } = useTheme();
  const seeAll = t('public.items.shelves.seeAll', 'See all');

  if (items.length === 0) return null;

  return (
    <View style={styles.section} testID="category-shelf">
      <View style={[styles.headerRow, { paddingHorizontal: spacing.md, marginBottom: spacing.xs }]}>
        <Text
          variant="titleMedium"
          numberOfLines={1}
          accessibilityRole="header"
          style={[styles.title, { color: colors.text.primary, fontWeight: '800' }]}
        >
          {categoryName}
        </Text>
        <Pressable
          onPress={() => onSeeAll(categoryName)}
          accessibilityRole="button"
          accessibilityLabel={`${seeAll} ${categoryName}`}
          hitSlop={8}
          style={({ pressed }) => [styles.seeAll, { opacity: pressed ? 0.6 : 1 }]}
        >
          <Text variant="labelLarge" style={{ color: colors.primary.main, fontWeight: '700' }}>
            {seeAll}
          </Text>
        </Pressable>
      </View>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        nestedScrollEnabled
        directionalLockEnabled
        style={Platform.OS === 'web' ? styles.listWeb : undefined}
        contentContainerStyle={{
          paddingHorizontal: spacing.md,
          paddingVertical: spacing.xs,
          gap: spacing.sm,
        }}
      >
        {items.map((item) => (
          <View key={item.id} style={{ width: SHELF_CARD_WIDTH }}>
            <InventoryCatalogGridTile item={item} onPress={(id) => onItemPress?.(id)} />
          </View>
        ))}
      </ScrollView>
    </View>
  );
});

const styles = StyleSheet.create({
  section: {
    width: '100%',
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  title: {
    flex: 1,
    minWidth: 0,
  },
  seeAll: {
    flexShrink: 0,
    paddingVertical: 4,
    paddingHorizontal: 4,
  },
  listWeb: Platform.select({
    web: { overflow: 'scroll' as const },
    default: {},
  }),
});
