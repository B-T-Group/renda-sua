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
import { fontFamily } from '../../../theme/fonts';
import {
  BRAND_INTRO_SLIDE_IDS,
  BRAND_INTRO_WHO,
  BRAND_INTRO_WHY,
  type BrandIntroChip,
  type BrandIntroSlideId,
} from '../../../constants/brandIntro';

const logoAsset = require('../../../../assets/rendasua-logo.png');

type IconName = keyof typeof MaterialCommunityIcons.glyphMap;

type Props = {
  onDone: () => void;
  initialIndex?: number;
};

/** Phones this short (iPhone SE class) get tighter spacing so nothing scrolls. */
const COMPACT_HEIGHT = 700;
/** Tall phones get a little more air so slide 1 does not look empty. */
const ROOMY_HEIGHT = 800;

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

function IconTile({ icon, accent, size }: { icon: string; accent?: boolean; size: number }) {
  const { colors, swiftRadius } = useTheme();
  return (
    <View
      style={[
        { width: size, height: size },
        styles.tile,
        swiftRadius.button,
        { backgroundColor: accent ? colors.accent.main : colors.primary.main },
      ]}
    >
      <MaterialCommunityIcons
        name={icon as IconName}
        size={Math.round(size * 0.55)}
        color={accent ? colors.accent.ink : colors.primary.contrast}
      />
    </View>
  );
}

function Chip({ chip, compact }: { chip: BrandIntroChip; compact: boolean }) {
  const { t } = useTranslation();
  const { colors, swiftRadius } = useTheme();
  const bg = chip.accent ? colors.accent.main : colors.primaryTint;
  const fg = chip.accent ? colors.accent.ink : colors.primary.dark;
  return (
    <View style={[styles.chip, compact && styles.chipCompact, swiftRadius.button, { backgroundColor: bg }]}>
      <MaterialCommunityIcons name={chip.icon as IconName} size={compact ? 13 : 17} color={fg} />
      <Text style={[styles.chipLabel, compact && styles.chipLabelCompact, { color: fg }]}>
        {t(chip.key, chip.label)}
      </Text>
    </View>
  );
}

function BrandLogo({ compact }: { compact: boolean }) {
  return (
    <Image
      source={typeof logoAsset === 'string' ? { uri: logoAsset } : logoAsset}
      style={compact ? styles.logoCompact : styles.logo}
      resizeMode="contain"
      accessibilityLabel="Rendasua"
      testID="brand-intro-logo"
    />
  );
}

function WhoSlide({ compact, roomy }: { compact: boolean; roomy: boolean }) {
  const { t } = useTranslation();
  const { colors, swiftRadius, spacing } = useTheme();
  return (
    <>
      <BrandLogo compact={compact} />
      <Text
        accessibilityRole="header"
        style={[styles.headline, compact && styles.headlineCompact, { color: colors.text.primary }]}
      >
        {t(BRAND_INTRO_WHO.titleKey, BRAND_INTRO_WHO.title)}
      </Text>
      <View style={[styles.goldBar, { backgroundColor: colors.accent.main }]} />
      <View style={{ gap: compact ? spacing.sm : roomy ? spacing.lg : spacing.md, marginTop: compact ? spacing.md : spacing.lg }}>
        {BRAND_INTRO_WHO.rows.map((row) => (
          <View
            key={row.id}
            testID={`brand-intro-row-${row.id}`}
            style={[
              styles.row,
              compact && styles.rowCompact,
              roomy && styles.rowRoomy,
              swiftRadius.card,
              { backgroundColor: colors.surface, borderColor: colors.divider },
            ]}
          >
            <IconTile icon={row.icon} accent={row.accent} size={compact ? 42 : roomy ? 56 : 48} />
            <View style={styles.rowText}>
              <Text style={[styles.rowTitle, roomy && styles.rowTitleRoomy, { color: colors.text.primary }]}>{t(row.titleKey, row.title)}</Text>
              <Text style={[styles.rowBody, compact && styles.rowBodyCompact, roomy && styles.rowBodyRoomy, { color: colors.text.secondary }]}>
                {t(row.bodyKey, row.body)}
              </Text>
            </View>
          </View>
        ))}
      </View>
    </>
  );
}

function WhySlide({ compact }: { compact: boolean }) {
  const { t } = useTranslation();
  const { colors, swiftRadius, spacing } = useTheme();
  return (
    <>
      {/* Small phones: the logo already showed on slide 1, so slide 2 gives its height to the content. */}
      {compact ? null : <BrandLogo compact={false} />}
      <Text
        accessibilityRole="header"
        style={[styles.headline, compact && styles.headlineCompact, { color: colors.text.primary }]}
      >
        {t(BRAND_INTRO_WHY.titleKey, BRAND_INTRO_WHY.title)}
      </Text>
      <View style={[styles.goldBar, { backgroundColor: colors.accent.main }]} />
      <View style={{ gap: compact ? spacing.sm : spacing.md, marginTop: compact ? spacing.md : spacing.lg }}>
        {BRAND_INTRO_WHY.groups.map((group) => (
          <View
            key={group.id}
            testID={`brand-intro-group-${group.id}`}
            style={[
              styles.group,
              compact && styles.groupCompact,
              swiftRadius.card,
              { backgroundColor: colors.surface, borderColor: colors.divider },
            ]}
          >
            <View style={styles.groupHead}>
              <IconTile icon={group.icon} accent={group.accent} size={compact ? 26 : 34} />
              <Text style={[styles.rowTitle, { color: colors.text.primary }]}>{t(group.titleKey, group.title)}</Text>
            </View>
            <View style={styles.chips}>
              {group.chips.map((chip) => (
                <Chip key={chip.key} chip={chip} compact={compact} />
              ))}
            </View>
          </View>
        ))}
      </View>
      <Text style={[styles.note, { color: colors.text.secondary }]}>{t(BRAND_INTRO_WHY.noteKey, BRAND_INTRO_WHY.note)}</Text>
    </>
  );
}

/** Two pre-chooser slides: who Rendasua is, then why us. Once per device. */
export function BrandIntroScreen({ onDone, initialIndex = 0 }: Props) {
  const { t } = useTranslation();
  const { colors, spacing, swiftRadius } = useTheme();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const compact = height < COMPACT_HEIGHT;
  const roomy = height >= ROOMY_HEIGHT;
  const [index, setIndex] = useState(Math.min(initialIndex, BRAND_INTRO_SLIDE_IDS.length - 1));
  const listRef = useRef<FlatList<BrandIntroSlideId>>(null);
  const isLast = index === BRAND_INTRO_SLIDE_IDS.length - 1;
  const slides = useMemo(() => BRAND_INTRO_SLIDE_IDS, []);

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
      style={[styles.root, { backgroundColor: colors.pageBackground, paddingTop: insets.top + spacing.xs }]}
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
        keyExtractor={(s) => s}
        renderItem={({ item }) => (
          <View style={{ width, paddingHorizontal: spacing.lg, paddingTop: compact ? spacing.xs : spacing.md }}>
            {item === 'who' ? <WhoSlide compact={compact} roomy={roomy} /> : <WhySlide compact={compact} />}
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
          paddingBottom: insets.bottom + (compact ? spacing.sm : spacing.lg),
          gap: compact ? spacing.sm : spacing.md,
        }}
      >
        <Dots count={slides.length} index={index} color={colors.primary.main} dim={colors.divider} />
        <Button
          mode="contained"
          onPress={handleNext}
          icon={isLast ? undefined : 'arrow-right'}
          contentStyle={[styles.ctaContent, compact && styles.ctaContentCompact, { flexDirection: 'row-reverse' }]}
          labelStyle={styles.ctaLabel}
          style={swiftRadius.button}
          buttonColor={colors.primary.main}
          textColor={colors.primary.contrast}
          testID="brand-intro-next"
        >
          {isLast ? t('ftue.brandIntro.continue', 'Continue') : t('ftue.brandIntro.next', 'Next')}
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
  // rendasua-logo.png is 1024×585 with ~4% empty margin, so size by aspect and pull it onto the text edge.
  logo: { width: 168, height: 96, alignSelf: 'flex-start', marginLeft: -7, marginBottom: -8 },
  logoCompact: { width: 100, height: 57, alignSelf: 'flex-start', marginLeft: -4, marginBottom: -6 },
  headline: {
    fontFamily: fontFamily.displayBold,
    fontWeight: '700',
    fontSize: 34,
    lineHeight: 40,
    letterSpacing: -0.8,
    marginTop: 8,
  },
  headlineCompact: { fontSize: 24, lineHeight: 29, letterSpacing: -0.5, marginTop: 2 },
  goldBar: { width: 48, height: 4, marginTop: 8, borderRadius: 2 },
  tile: { alignItems: 'center', justifyContent: 'center' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    padding: 16,
    borderWidth: 1,
  },
  rowCompact: { gap: 12, paddingVertical: 10, paddingHorizontal: 12 },
  rowRoomy: { gap: 16, paddingVertical: 20, paddingHorizontal: 18 },
  rowText: { flex: 1 },
  rowTitle: { fontFamily: fontFamily.bold, fontWeight: '700', fontSize: 16, lineHeight: 21 },
  rowBody: { fontFamily: fontFamily.regular, fontSize: 15, lineHeight: 21, marginTop: 1 },
  rowBodyCompact: { fontSize: 13.5, lineHeight: 18 },
  rowBodyRoomy: { fontSize: 16, lineHeight: 22 },
  rowTitleRoomy: { fontSize: 18, lineHeight: 23 },
  group: { padding: 14, borderWidth: 1, gap: 10 },
  groupCompact: { paddingVertical: 8, paddingHorizontal: 12, gap: 6 },
  groupHead: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 11, paddingVertical: 7 },
  chipCompact: { gap: 4, paddingHorizontal: 8, paddingVertical: 4 },
  chipLabel: { fontFamily: fontFamily.semibold, fontWeight: '600', fontSize: 14 },
  chipLabelCompact: { fontSize: 12 },
  note: { fontFamily: fontFamily.regular, fontSize: 12, lineHeight: 16, marginTop: 8 },
  dots: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  dot: { height: 8, borderRadius: 4 },
  ctaContent: { height: 54 },
  ctaContentCompact: { height: 48 },
  ctaLabel: { fontSize: 17, fontWeight: '700' },
});
