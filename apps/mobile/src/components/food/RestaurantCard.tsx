import { memo, useId } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import Svg, { Circle, Defs, Pattern, RadialGradient, Rect, Stop } from 'react-native-svg';
import { useTheme } from '../../contexts/ThemeContext';
import { fontFamily } from '../../theme/fonts';
import { formatMoney } from '../../utils/money';
import { formatDistanceKm } from '../../utils/formatDistanceKm';
import {
  defaultMode,
  dishPrice,
  offeredModes,
  restaurantCoverUri,
  restaurantName,
  restaurantPlaceParts,
} from '../../utils/restaurants';
import type { RestaurantDish, RestaurantRow } from '../../types/restaurants';
import { ModeChips, OpenStatusPill, RestaurantLogo } from './RestaurantBits';

const COVERS = [
  require('../../../assets/restaurants/cover-table.jpg'),
  require('../../../assets/restaurants/cover-kitchen.jpg'),
];
const DISH_TILE = 104;

/**
 * Tinted card surface (~8% brand blue over white) so restaurant cards stand apart from the
 * warm page (#FAF9F7). The meta line uses a darker slate than `text.secondary` (#64748B,
 * 4.19:1 on this tint) to keep WCAG AA.
 */
const CARD_BG = '#EBF1F9';
const CARD_BORDER = '#D3E0F2';
const CARD_META = '#475569';

/**
 * Subtle decoration behind the card body: a faint dot grid and a soft gold glow in the
 * bottom-right corner. Decorative only; react-native-svg is already a native dependency.
 */
function CardDecoration() {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const dots = `rcDots${uid}`;
  const glow = `rcGlow${uid}`;
  return (
    <Svg
      style={StyleSheet.absoluteFill}
      width="100%"
      height="100%"
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      testID="restaurant-card-decoration"
    >
      <Defs>
        <Pattern id={dots} x="0" y="0" width="16" height="16" patternUnits="userSpaceOnUse">
          <Circle cx="2" cy="2" r="1.1" fill="#0A4FB5" fillOpacity={0.09} />
        </Pattern>
        <RadialGradient id={glow} cx="100%" cy="100%" rx="55%" ry="45%">
          <Stop offset="0" stopColor="#F5B91E" stopOpacity={0.22} />
          <Stop offset="1" stopColor="#F5B91E" stopOpacity={0} />
        </RadialGradient>
      </Defs>
      <Rect x="0" y="0" width="100%" height="100%" fill={`url(#${dots})`} />
      <Rect x="0" y="0" width="100%" height="100%" fill={`url(#${glow})`} />
    </Svg>
  );
}

export interface RestaurantCardProps {
  restaurant: RestaurantRow;
  onOpen: (restaurant: RestaurantRow) => void;
  onOpenDish: (restaurant: RestaurantRow, dish: RestaurantDish) => void;
}

/** Food tab card: cover, logo, name, cuisine and area, open status, order modes, up to 4 dishes. */
export const RestaurantCard = memo(function RestaurantCard({
  restaurant,
  onOpen,
  onOpenDish,
}: RestaurantCardProps) {
  const { t } = useTranslation();
  const { colors, shadows } = useTheme();
  const name = restaurantName(restaurant) || t('stores.unnamed', 'Store');
  const modes = offeredModes(restaurant.order_modes);
  const priceMode = defaultMode(restaurant.order_modes);
  const km = formatDistanceKm(restaurant.distance_meters);
  const meta = [
    ...restaurantPlaceParts(restaurant),
    km ? t('foods.distanceFromYou', '{{km}} km from you', { km }) : null,
    t('restaurants.dishCount', '{{count}} dishes', { count: restaurant.dish_count }),
  ].filter(Boolean);
  const coverUri = restaurantCoverUri(restaurant);
  const fallbackCover = COVERS[name.length % COVERS.length];
  const closed = restaurant.is_open_now === false;

  return (
    <View
      style={[styles.card, shadows.sm, { backgroundColor: CARD_BG, borderColor: CARD_BORDER }]}
      testID={`restaurant-card-${restaurant.business_location_id}`}
    >
      <CardDecoration />
      <Pressable
        onPress={() => onOpen(restaurant)}
        accessibilityRole="button"
        accessibilityLabel={t('restaurants.openMenuA11y', 'Open the {{name}} menu', { name })}
      >
        <View style={styles.cover}>
          <Image
            source={coverUri ? { uri: coverUri } : fallbackCover}
            style={styles.coverImage}
            resizeMode="cover"
            accessibilityIgnoresInvertColors
          />
          <View style={styles.pillSlot}>
            <OpenStatusPill row={restaurant} />
          </View>
        </View>
        <View style={styles.logoSlot}>
          <RestaurantLogo name={name} logoUrl={restaurant.logo_url} size={48} />
        </View>
        <View style={styles.body}>
          <Text style={[styles.name, { color: colors.text.primary }]} numberOfLines={1}>
            {name}
          </Text>
          <Text style={[styles.meta, { color: CARD_META }]} numberOfLines={2}>
            {meta.join(' · ')}
          </Text>
          <View style={{ marginTop: 8 }}>
            <ModeChips modes={modes} />
          </View>
        </View>
      </Pressable>

      {restaurant.preview_dishes.length > 0 ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.dishes}
          testID="restaurant-preview-dishes"
        >
          {restaurant.preview_dishes.slice(0, 4).map((dish) => (
            <PreviewDish
              key={dish.inventory_item_id}
              dish={dish}
              mode={priceMode}
              onPress={() => onOpenDish(restaurant, dish)}
            />
          ))}
        </ScrollView>
      ) : null}

      <Pressable
        onPress={() => onOpen(restaurant)}
        accessibilityRole="button"
        style={({ pressed }) => [
          styles.cta,
          {
            backgroundColor: closed ? colors.primaryTint : colors.primary.main,
            opacity: pressed ? 0.9 : 1,
          },
        ]}
        testID="restaurant-see-menu"
      >
        <Text
          style={[styles.ctaText, { color: closed ? colors.primary.main : colors.primary.contrast }]}
          numberOfLines={1}
        >
          {t('restaurants.seeFullMenu', 'See the full menu')}
          {restaurant.dish_count > 0
            ? ` · ${t('restaurants.dishCount', '{{count}} dishes', { count: restaurant.dish_count })}`
            : ''}
        </Text>
        <MaterialCommunityIcons
          name="chevron-right"
          size={20}
          color={closed ? colors.primary.main : colors.primary.contrast}
        />
      </Pressable>
    </View>
  );
});

function PreviewDish({
  dish,
  mode,
  onPress,
}: {
  dish: RestaurantDish;
  mode: ReturnType<typeof defaultMode>;
  onPress: () => void;
}) {
  const { colors } = useTheme();
  const { price } = dishPrice(dish, mode);
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={
        price != null ? `${dish.name}, ${formatMoney(price, dish.currency)}` : dish.name
      }
      style={styles.dish}
    >
      <View style={[styles.dishImageWrap, { backgroundColor: colors.accent.tint }]}>
        {dish.image_url ? (
          <Image
            source={{ uri: dish.image_url }}
            style={styles.dishImage}
            resizeMode="cover"
            accessibilityIgnoresInvertColors
          />
        ) : (
          <MaterialCommunityIcons name="silverware-variant" size={28} color={colors.accent.text} />
        )}
      </View>
      <Text style={[styles.dishName, { color: colors.text.primary }]} numberOfLines={1}>
        {dish.name}
      </Text>
      {price != null ? (
        <Text style={[styles.dishPrice, { color: colors.primary.main }]} numberOfLines={1}>
          {formatMoney(price, dish.currency)}
        </Text>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: 18, overflow: 'hidden', borderWidth: 1 },
  cover: { height: 128, backgroundColor: '#1c1410' },
  coverImage: { width: '100%', height: '100%' },
  pillSlot: { position: 'absolute', top: 10, right: 10 },
  logoSlot: { position: 'absolute', top: 100, left: 14 },
  body: { paddingHorizontal: 14, paddingTop: 30 },
  name: { fontFamily: fontFamily.displayBold, fontSize: 18 },
  meta: { fontFamily: fontFamily.regular, fontSize: 13, marginTop: 2, lineHeight: 18 },
  dishes: { paddingHorizontal: 14, paddingTop: 12, gap: 10 },
  dish: { width: DISH_TILE },
  dishImageWrap: {
    width: DISH_TILE,
    height: 76,
    borderRadius: 12,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  dishImage: { width: '100%', height: '100%' },
  dishName: { fontFamily: fontFamily.semibold, fontSize: 12, marginTop: 6 },
  dishPrice: { fontFamily: fontFamily.bold, fontSize: 12, marginTop: 1 },
  cta: {
    margin: 14,
    marginTop: 12,
    minHeight: 44,
    borderRadius: 12,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  ctaText: { fontFamily: fontFamily.bold, fontSize: 14, flex: 1 },
});
