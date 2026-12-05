import React, { useCallback, useMemo, useRef, useState } from 'react';
import {
  FlatList,
  Image,
  Pressable,
  StyleSheet,
  useWindowDimensions,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { Button, Text } from 'react-native-paper';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { LanguageFlagToggle } from '../../../components/common/LanguageFlagToggle';
import { useTheme } from '../../../contexts/ThemeContext';
import { BRAND_INTRO_SLIDES, type BrandIntroSlideId } from '../../../constants/brandIntro';

const logoAsset = require('../../../../assets/rendasua-logo.png');

type Props = {
  onDone: () => void;
  initialIndex?: number;
};

function Dots({ count, index, color, dim }: { count: number; index: number; color: string; dim: string }) {
  return (
    <View style={styles.dots} accessibilityRole="none">
      {Array.from({ length: count }).map((_, i) => (
        <View
          key={i}
          style={[styles.dot, { backgroundColor: i === index ? color : dim, width: i === index ? 22 : 8 }]}
        />
      ))}
    </View>
  );
}

function SlideArt({ id }: { id: BrandIntroSlideId }) {
  const { colors, swiftRadius } = useTheme();
  // The brand logo is blue, so it sits on a light leaning card (not on the blue field).
  if (id === 'together') {
    return (
      <View style={styles.artFrame}>
        <View style={[styles.artMat, swiftRadius.card, { backgroundColor: colors.primary.main }]} />
        <View
          style={[
            styles.art,
            swiftRadius.card,
            { backgroundColor: colors.surface, borderColor: colors.divider, borderWidth: 1 },
          ]}
        >
          <Image
            source={typeof logoAsset === 'string' ? { uri: logoAsset } : logoAsset}
            style={styles.logo}
            resizeMode="contain"
            accessibilityLabel="Rendasua"
          />
        </View>
      </View>
    );
  }
  return (
    <View style={[styles.art, swiftRadius.card, { backgroundColor: colors.primary.main }]}>
      <View style={styles.artIcons}>
        <View style={[styles.iconTile, swiftRadius.button, { backgroundColor: 'rgba(255,255,255,0.16)' }]}>
          <MaterialCommunityIcons name="credit-card-outline" size={36} color="#FFFFFF" />
        </View>
        <View style={[styles.iconTile, swiftRadius.button, { backgroundColor: colors.accent?.main ?? '#F5B91E' }]}>
          <MaterialCommunityIcons name="moped" size={36} color="#7A5200" />
        </View>
        <View style={[styles.iconTile, swiftRadius.button, { backgroundColor: 'rgba(255,255,255,0.16)' }]}>
          <MaterialCommunityIcons name="storefront-outline" size={36} color="#FFFFFF" />
        </View>
      </View>
    </View>
  );
}

/** Two pre-chooser slides: who Rendasua is, then how you pay and receive. Once per device. */
export function BrandIntroScreen({ onDone, initialIndex = 0 }: Props) {
  const { t } = useTranslation();
  const { colors, spacing, typography, swiftRadius } = useTheme();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [index, setIndex] = useState(Math.min(initialIndex, BRAND_INTRO_SLIDES.length - 1));
  const listRef = useRef<FlatList<(typeof BRAND_INTRO_SLIDES)[number]>>(null);
  const isLast = index === BRAND_INTRO_SLIDES.length - 1;
  const slides = useMemo(() => BRAND_INTRO_SLIDES, []);

  const goTo = useCallback(
    (next: number) => {
      const clamped = Math.min(Math.max(0, next), slides.length - 1);
      listRef.current?.scrollToIndex({ index: clamped, animated: true });
      setIndex(clamped);
    },
    [slides.length]
  );

  const handleNext = useCallback(() => {
    if (isLast) {
      onDone();
      return;
    }
    goTo(index + 1);
  }, [goTo, index, isLast, onDone]);

  const onMomentumEnd = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      const next = Math.round(e.nativeEvent.contentOffset.x / Math.max(1, width));
      if (next !== index) setIndex(next);
    },
    [index, width]
  );

  return (
    <View
      style={[styles.root, { backgroundColor: colors.pageBackground, paddingTop: insets.top + spacing.sm }]}
      testID="brand-intro"
    >
      <View style={[styles.topBar, { paddingHorizontal: spacing.md }]}>
        <LanguageFlagToggle />
        <Pressable onPress={onDone} hitSlop={12} accessibilityRole="button" testID="brand-intro-skip">
          <Text style={[styles.skip, { color: colors.primary.main }]}>{t('ftue.brandIntro.skip', 'Skip')}</Text>
        </Pressable>
      </View>

      <FlatList
        ref={listRef}
        data={slides}
        keyExtractor={(s) => s.id}
        renderItem={({ item }) => (
          <View style={{ width, paddingHorizontal: spacing.lg, paddingTop: spacing.md }}>
            <SlideArt id={item.id} />
            <Text
              accessibilityRole="header"
              style={[typography.display, { color: colors.text.primary, marginTop: spacing.xl }]}
            >
              {t(item.titleKey, item.title)}
            </Text>
            <Text style={[typography.bodyLarge, { color: colors.text.secondary, marginTop: spacing.md }]}>
              {t(item.bodyKey, item.body)}
            </Text>
          </View>
        )}
        horizontal
        pagingEnabled
        bounces={false}
        showsHorizontalScrollIndicator={false}
        onMomentumScrollEnd={onMomentumEnd}
        initialScrollIndex={index}
        getItemLayout={(_, i) => ({ length: width, offset: width * i, index: i })}
        extraData={index}
        style={styles.list}
      />

      <View
        style={{
          paddingHorizontal: spacing.lg,
          paddingBottom: insets.bottom + spacing.lg,
          gap: spacing.md,
        }}
      >
        <Dots count={slides.length} index={index} color={colors.primary.main} dim={colors.divider} />
        <Button
          mode="contained"
          onPress={handleNext}
          icon={isLast ? undefined : 'arrow-right'}
          contentStyle={[styles.ctaContent, { flexDirection: 'row-reverse' }]}
          labelStyle={styles.ctaLabel}
          style={swiftRadius.button}
          buttonColor={colors.primary.main}
          textColor={colors.primary.contrast}
          testID="brand-intro-next"
        >
          {isLast
            ? t('ftue.brandIntro.continue', 'Continue')
            : t('ftue.brandIntro.next', 'Next')}
        </Button>
      </View>
    </View>
  );
}

export default BrandIntroScreen;

const styles = StyleSheet.create({
  root: { flex: 1 },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 44,
  },
  skip: { fontWeight: '700', fontSize: 16 },
  list: { flex: 1 },
  artFrame: { height: 248, marginBottom: 4 },
  artMat: { position: 'absolute', top: 10, left: 10, right: 0, bottom: 0 },
  art: {
    height: 240,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  logo: { width: 260, height: 92 },
  artIcons: { flexDirection: 'row', gap: 16, alignItems: 'center' },
  iconTile: { width: 72, height: 72, alignItems: 'center', justifyContent: 'center' },
  dots: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  dot: { height: 8, borderRadius: 4 },
  ctaContent: { height: 54 },
  ctaLabel: { fontSize: 17, fontWeight: '700' },
});
