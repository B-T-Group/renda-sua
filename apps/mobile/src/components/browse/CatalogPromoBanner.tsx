import { memo, useCallback, useEffect, useMemo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from 'react-native-paper';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { observer } from 'mobx-react-lite';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../contexts/ThemeContext';
import { useStore } from '../../stores/RootStore';
import { countrySupportsStripe, useSupportedCountries } from '../../hooks/useSupportedCountries';
import { trackHeroSlideViewed } from '../../utils/ftueAnalytics';
import { PagedCarousel } from '../common/PagedCarousel';
import { buildHeroSlides, type HeroSlideConfig, type HeroSlideId } from './HeroCarousel/heroSlideConfig';

type Props = {
  width: number;
  onSlidePress?: (slideId: HeroSlideId) => void;
};

/**
 * Compact client Home: the five promo slides of the old hero, kept as one slim
 * swipeable banner placed after the first row of products. Same slides, same
 * ordering rules and the same tap actions as the hero carousel.
 */
function CatalogPromoBannerBase({ width, onSlidePress }: Props) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const { ftue, persona, market } = useStore();
  const { countries } = useSupportedCountries();
  const isStripe = countrySupportsStripe(countries, market.selectedCountryCode);
  const slides = useMemo(
    () =>
      buildHeroSlides({
        personaIntent: ftue.personaIntent,
        activePersona: persona.activePersona,
        showMobileMoney: !isStripe,
        showAiTokens: persona.activePersona !== 'agent',
      }),
    [ftue.personaIntent, isStripe, persona.activePersona]
  );

  useEffect(() => {
    if (slides[0]) trackHeroSlideViewed(slides[0].id, 0, { persona_intent: ftue.personaIntent });
  }, [ftue.personaIntent, slides]);

  const onIndexChange = useCallback(
    (index: number) => {
      const slide = slides[index];
      if (slide) trackHeroSlideViewed(slide.id, index, { persona_intent: ftue.personaIntent });
    },
    [ftue.personaIntent, slides]
  );

  const renderSlide = useCallback(
    ({ item, width: w }: { item: HeroSlideConfig; width: number }) => (
      <Pressable
        onPress={() => onSlidePress?.(item.id)}
        accessibilityRole="button"
        accessibilityLabel={`${t(item.titleKey, item.titleDefault)}. ${t(item.ctaKey, item.ctaDefault)}`}
        style={[styles.slide, { width: w }]}
      >
        <View style={[styles.icon, { backgroundColor: '#FFFFFF' }]}>
          <MaterialCommunityIcons name={item.icon} size={20} color={colors.primary.main} />
        </View>
        <View style={styles.text}>
          <Text numberOfLines={1} style={[styles.title, { color: colors.text.primary }]}>
            {t(item.titleKey, item.titleDefault)}
          </Text>
          <Text numberOfLines={1} style={[styles.cta, { color: colors.primary.main }]}>
            {t(item.ctaKey, item.ctaDefault)}
          </Text>
        </View>
        <MaterialCommunityIcons name="chevron-right" size={20} color={colors.primary.main} />
      </Pressable>
    ),
    [colors, onSlidePress, t]
  );

  if (slides.length === 0 || width <= 0) return null;
  return (
    <View
      style={[styles.banner, { backgroundColor: colors.primaryTint, borderColor: colors.primary.main + '24' }]}
      testID="catalog-promo-banner"
    >
      <PagedCarousel
        data={slides}
        keyExtractor={(s) => s.id}
        renderItem={renderSlide}
        pageWidth={width}
        onIndexChange={onIndexChange}
        accessibilityLabelForIndex={(i, total) =>
          t('ftue.hero.pageLabel', 'Promo {{current}} of {{total}}', { current: i + 1, total })
        }
      />
    </View>
  );
}

export const CatalogPromoBanner = memo(observer(CatalogPromoBannerBase));

const styles = StyleSheet.create({
  banner: {
    marginTop: 18,
    marginBottom: 4,
    borderTopLeftRadius: 18,
    borderBottomRightRadius: 18,
    borderTopRightRadius: 7,
    borderBottomLeftRadius: 7,
    borderWidth: 1,
    paddingVertical: 8,
    overflow: 'hidden',
  },
  slide: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 12, minHeight: 44 },
  icon: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  text: { flex: 1, minWidth: 0, gap: 2 },
  title: { fontSize: 15, fontWeight: '700' },
  cta: { fontSize: 13, fontWeight: '700' },
});
