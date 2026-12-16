import React, { useEffect } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { Text } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import { AppEventsService } from '../../services/analytics/AppEventsService';
import type { CatalogCategoryTile } from '../../services/catalogExperienceApi';
import { SkeletonBone } from '../common/SkeletonBone';
import { useTheme } from '../../contexts/ThemeContext';

type Props = {
  items: CatalogCategoryTile[];
  loading?: boolean;
  selected?: string;
  onSelect: (name: string) => void;
  onMore?: () => void;
};

/**
 * Compact client Home: the category rail as one row of small photo chips with the
 * label underneath, ending with a "More" chip that opens all categories.
 */
export function CatalogCategoryChips({ items, loading = false, selected, onSelect, onMore }: Props) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const { width } = useWindowDimensions();
  const small = width <= 340;
  const size = small ? 64 : 74;

  useEffect(() => {
    if (items.length === 0) return;
    AppEventsService.track({
      eventType: 'catalog.module.impression',
      metadata: { moduleId: 'explore-categories', moduleType: 'CATEGORY_CAROUSEL', position: 0 },
    });
  }, [items]);

  if (items.length === 0 && !loading) return null;

  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      style={{ marginTop: small ? 10 : 14 }}
      contentContainerStyle={styles.row}
      testID="catalog-category-chips"
    >
      {items.length === 0
        ? [0, 1, 2, 3, 4].map((k) => (
            <View key={k} style={[styles.chip, { width: size }]}>
              <SkeletonBone height={size} width={size} borderRadius={16} />
              <SkeletonBone height={10} width={size * 0.7} style={{ marginTop: 7 }} />
            </View>
          ))
        : items.map((item, position) => {
            const on = !!selected && selected === item.name;
            return (
              <Pressable
                key={item.id}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
                accessibilityLabel={t('client.browse.categoryTile', 'Browse {{name}}', { name: item.name })}
                onPress={() => {
                  AppEventsService.track({
                    eventType: 'catalog.module.click',
                    metadata: {
                      moduleId: 'explore-categories',
                      moduleType: 'CATEGORY_CAROUSEL',
                      position,
                      categoryId: item.id,
                    },
                  });
                  onSelect(item.name);
                }}
                style={({ pressed }) => [styles.chip, { width: size, opacity: pressed ? 0.8 : 1 }]}
              >
                <View
                  style={[
                    styles.img,
                    {
                      width: size,
                      height: size,
                      backgroundColor: colors.surfaceInput ?? '#EFEBE4',
                      borderColor: on ? colors.primary.main : 'transparent',
                    },
                  ]}
                >
                  {item.imageUrl ? (
                    <Image source={{ uri: item.imageUrl }} style={styles.photo} resizeMode="cover" />
                  ) : (
                    <Text numberOfLines={2} style={[styles.fallback, { color: colors.primary.main }]}>
                      {item.name}
                    </Text>
                  )}
                </View>
                <Text
                  numberOfLines={2}
                  style={[styles.label, { color: on ? colors.primary.main : colors.text.primary }]}
                >
                  {item.name}
                </Text>
              </Pressable>
            );
          })}
      {onMore && items.length > 0 ? (
        <Pressable
          onPress={onMore}
          accessibilityRole="button"
          accessibilityLabel={t('client.browse.moreCategoriesA11y', 'Browse all categories')}
          style={({ pressed }) => [styles.chip, { width: size, opacity: pressed ? 0.8 : 1 }]}
          testID="catalog-category-chips-more"
        >
          <View
            style={[
              styles.img,
              styles.more,
              { width: size, height: size, backgroundColor: colors.primaryTint },
            ]}
          >
            <View style={styles.mark}>
              {[0, 1, 2, 3].map((k) => (
                <View key={k} style={[styles.dot, { backgroundColor: colors.primary.main }]} />
              ))}
            </View>
          </View>
          <Text numberOfLines={1} style={[styles.label, { color: colors.text.primary }]}>
            {t('client.browse.moreCategories', 'More')}
          </Text>
        </Pressable>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  row: { gap: 10, paddingBottom: 2 },
  chip: { alignItems: 'center', gap: 6 },
  img: {
    borderTopLeftRadius: 22,
    borderBottomRightRadius: 22,
    borderTopRightRadius: 8,
    borderBottomLeftRadius: 8,
    overflow: 'hidden',
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  photo: { width: '100%', height: '100%' },
  fallback: { fontSize: 11, fontWeight: '700', textAlign: 'center', paddingHorizontal: 4 },
  more: { borderColor: 'transparent' },
  mark: { width: 28, flexDirection: 'row', flexWrap: 'wrap', gap: 4 },
  dot: { width: 12, height: 12, borderRadius: 4, opacity: 0.85 },
  label: { fontSize: 12, fontWeight: '600', textAlign: 'center' },
});
