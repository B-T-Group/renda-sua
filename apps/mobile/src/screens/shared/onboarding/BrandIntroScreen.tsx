import React, { useCallback, useEffect, useRef, useState } from 'react';
import { BackHandler, Image, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { Text } from 'react-native-paper';
import Animated from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { LanguageFlagToggle } from '../../../components/common/LanguageFlagToggle';
import { useTheme } from '../../../contexts/ThemeContext';
import { fontFamily } from '../../../theme/fonts';
import { useReducedMotion } from '../../../theme/motionHooks';
import { haptics } from '../../../services/haptics';
import { CheetahTrail } from '../../../components/ftue/CheetahTrail';
import { FtueCta } from '../../../components/ftue/FtueCta';
import { FtuePager, ParallaxLayer } from '../../../components/ftue/FtuePager';
import { useSettleIn } from '../../../components/ftue/moments/primitives';
import {
  BRAND_INTRO_SLIDE_IDS,
  BRAND_INTRO_WHO,
  BRAND_INTRO_WHY,
  type BrandIntroAudience,
  type BrandIntroChip,
} from '../../../constants/brandIntro';

/** The official Rendasua logo: the shipped app icon / splash (blue cheetah, green RendaSua). Used as-is. */
const logoAsset = require('../../../../assets/rendasua.png');

type IconName = keyof typeof MaterialCommunityIcons.glyphMap;

type Props = {
  onDone: () => void;
  initialIndex?: number;
  /** Tap on a Businesses / Agents / Shoppers card: continue into signup with that intent. */
  onSelectAudience?: (audience: BrandIntroAudience) => void;
};

/** Phones this short (iPhone SE class) get tighter spacing so nothing scrolls. */
const COMPACT_HEIGHT = 700;
/** Tall phones get a little more air so slide 1 does not look empty. */
const ROOMY_HEIGHT = 800;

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

/** Official logo tile on the blue hero (the app icon, unmodified). */
function BrandLogo({ size }: { size: number }) {
  return (
    <View style={[styles.logoShadow, { width: size, height: size, borderRadius: size * 0.22 }]}>
      <Image
        source={typeof logoAsset === 'string' ? { uri: logoAsset } : logoAsset}
        style={{ width: size, height: size }}
        resizeMode="contain"
        accessibilityLabel="Rendasua"
        accessibilityRole="image"
        testID="brand-intro-logo"
      />
    </View>
  );
}

function Hero({ height, topInset, logo, children }: { height: number; topInset: number; logo: number; children?: React.ReactNode }) {
  return (
    <View style={[styles.hero, { height }]}>
      <View style={[styles.orbit, styles.orbitA]} />
      <View style={[styles.orbit, styles.orbitB]} />
      <ParallaxLayer depth={0.28} style={[styles.heroInner, { paddingTop: topInset }]}>
        <BrandLogo size={logo} />
        {children}
      </ParallaxLayer>
    </View>
  );
}

function SettleRow({ n, active, reduced, base, step, children }: { n: number; active: boolean; reduced: boolean; base: number; step: number; children: React.ReactNode }) {
  const st = useSettleIn(active, reduced, base + n * step);
  return <Animated.View style={st}>{children}</Animated.View>;
}

function WhoSlide({
  compact,
  roomy,
  active,
  reduced,
  onSelectAudience,
}: {
  compact: boolean;
  roomy: boolean;
  active: boolean;
  reduced: boolean;
  onSelectAudience?: (audience: BrandIntroAudience) => void;
}) {
  const { t } = useTranslation();
  const { colors, swiftRadius, spacing } = useTheme();
  return (
    <>
      <Text
        accessibilityRole="header"
        style={[styles.headline, compact && styles.headlineCompact, { color: colors.text.primary }]}
      >
        {t(BRAND_INTRO_WHO.titleKey, BRAND_INTRO_WHO.title)}
      </Text>
      <View style={[styles.goldBar, { backgroundColor: colors.accent.main }]} />
      <View style={{ gap: compact ? spacing.xs : roomy ? spacing.md : spacing.sm, marginTop: compact ? spacing.sm : spacing.md }}>
        {BRAND_INTRO_WHO.rows.map((row, n) => (
          <SettleRow key={row.id} n={n} active={active} reduced={reduced} base={450} step={140}>
            <Pressable
              testID={`brand-intro-row-${row.id}`}
              disabled={!onSelectAudience}
              onPress={onSelectAudience ? () => onSelectAudience(row.id) : undefined}
              accessibilityRole={onSelectAudience ? 'button' : undefined}
              accessibilityLabel={
                onSelectAudience ? t(row.titleKey, row.title) + '. ' + t(row.bodyKey, row.body) : undefined
              }
              style={({ pressed }) => [
                styles.row,
                compact && styles.rowCompact,
                roomy && styles.rowRoomy,
                swiftRadius.card,
                { backgroundColor: colors.primaryTint },
                pressed && styles.rowPressed,
              ]}
            >
              <IconTile icon={row.icon} accent={row.accent} size={compact ? 38 : roomy ? 48 : 42} />
              <View style={styles.rowText}>
                <Text style={[styles.rowTitle, roomy && styles.rowTitleRoomy, { color: colors.text.primary }]}>{t(row.titleKey, row.title)}</Text>
                <Text style={[styles.rowBody, compact && styles.rowBodyCompact, roomy && styles.rowBodyRoomy, { color: colors.text.secondary }]}>
                  {t(row.bodyKey, row.body)}
                </Text>
              </View>
              {onSelectAudience ? (
                <MaterialCommunityIcons name="chevron-right" size={24} color={colors.primary.main} />
              ) : null}
            </Pressable>
          </SettleRow>
        ))}
      </View>
    </>
  );
}

function WhySlide({ compact, active, reduced }: { compact: boolean; active: boolean; reduced: boolean }) {
  const { t } = useTranslation();
  const { colors, swiftRadius, spacing } = useTheme();
  let chipN = 0;
  return (
    <>
      <Text
        accessibilityRole="header"
        style={[styles.headline, compact && styles.headlineCompact, { color: colors.text.primary }]}
      >
        {t(BRAND_INTRO_WHY.titleKey, BRAND_INTRO_WHY.title)}
      </Text>
      <View style={[styles.goldBar, { backgroundColor: colors.accent.main }]} />
      <View style={{ gap: compact ? spacing.xs : spacing.sm, marginTop: compact ? spacing.sm : spacing.md }}>
        {BRAND_INTRO_WHY.groups.map((group, n) => (
          <SettleRow key={group.id} n={n} active={active} reduced={reduced} base={250} step={120}>
            <View
              testID={`brand-intro-group-${group.id}`}
              style={[
                styles.group,
                compact && styles.groupCompact,
                swiftRadius.card,
                { backgroundColor: colors.surface, borderColor: colors.divider },
              ]}
            >
              <View style={styles.groupHead}>
                <IconTile icon={group.icon} accent={group.accent} size={compact ? 24 : 28} />
                <Text style={[styles.rowTitle, { color: colors.text.primary }]}>{t(group.titleKey, group.title)}</Text>
              </View>
              <View style={styles.chips}>
                {group.chips.map((chip) => (
                  <SettleRow key={chip.key} n={chipN++} active={active} reduced={reduced} base={300} step={70}>
                    <Chip chip={chip} compact={compact} />
                  </SettleRow>
                ))}
              </View>
            </View>
          </SettleRow>
        ))}
      </View>
      <Text style={[styles.note, { color: colors.text.secondary }]}>{t(BRAND_INTRO_WHY.noteKey, BRAND_INTRO_WHY.note)}</Text>
    </>
  );
}

/** Two pre-chooser slides: who Rendasua is, then why us. Once per device. */
export function BrandIntroScreen({ onDone, initialIndex = 0, onSelectAudience }: Props) {
  const { t } = useTranslation();
  const { colors, spacing } = useTheme();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const reduced = useReducedMotion();
  const compact = height < COMPACT_HEIGHT;
  const roomy = height >= ROOMY_HEIGHT;
  const count = BRAND_INTRO_SLIDE_IDS.length;
  const [index, setIndex] = useState(Math.min(initialIndex, count - 1));
  const isLast = index === count - 1;
  const topInset = insets.top + 52;
  const whoHero = compact ? 218 + insets.top * 0.4 : roomy ? 300 + insets.top * 0.4 : 262 + insets.top * 0.4;
  const whyHero = compact ? 150 + insets.top * 0.4 : 188 + insets.top * 0.4;

  const goTo = useCallback((next: number) => setIndex(Math.min(Math.max(0, next), count - 1)), [count]);

  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    void haptics.selection();
  }, [index]);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (index > 0) {
        goTo(index - 1);
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [goTo, index]);

  const handleNext = useCallback(() => {
    if (isLast) {
      onDone();
      return;
    }
    goTo(index + 1);
  }, [goTo, index, isLast, onDone]);

  const renderSlide = (k: number, active: boolean) => {
    const who = BRAND_INTRO_SLIDE_IDS[k] === 'who';
    return (
      <View style={styles.slide} testID={`brand-intro-page-${BRAND_INTRO_SLIDE_IDS[k]}`}>
        <Hero
          height={who ? whoHero : whyHero}
          topInset={topInset - (compact ? 8 : 0)}
          logo={who ? (compact ? 92 : roomy ? 132 : 112) : compact ? 52 : 64}
        />
        <ScrollView
          style={styles.panelScroll}
          contentContainerStyle={[
            styles.panel,
            {
              backgroundColor: colors.surface,
              paddingHorizontal: spacing.lg,
              paddingTop: compact ? spacing.md : spacing.lg,
            },
          ]}
        >
          {who ? (
            <WhoSlide
              compact={compact}
              roomy={roomy}
              active={active}
              reduced={reduced}
              onSelectAudience={onSelectAudience}
            />
          ) : (
            <WhySlide compact={compact} active={active} reduced={reduced} />
          )}
        </ScrollView>
      </View>
    );
  };

  return (
    <View style={[styles.root, { backgroundColor: colors.surface }]} testID="brand-intro">
      <View style={styles.flex}>
        <FtuePager count={count} index={index} width={width} reduced={reduced} onIndexChange={goTo} renderSlide={renderSlide} />
      </View>

      <View style={[styles.topBar, { paddingTop: insets.top + 6, paddingHorizontal: spacing.md }]} pointerEvents="box-none">
        <LanguageFlagToggle />
        <Pressable onPress={onDone} hitSlop={12} accessibilityRole="button" testID="brand-intro-skip">
          <Text style={[styles.skip, { color: '#FFFFFF' }]}>{t('ftue.brandIntro.skip', 'Skip')}</Text>
        </Pressable>
      </View>

      <View
        style={{
          paddingHorizontal: spacing.lg,
          paddingTop: 4,
          paddingBottom: insets.bottom + (compact ? spacing.sm : spacing.lg),
          gap: compact ? spacing.sm : spacing.md,
          backgroundColor: colors.surface,
        }}
      >
        <CheetahTrail count={count} index={index} reduced={reduced} />
        <FtueCta
          label={isLast ? t('ftue.brandIntro.continue', 'Continue') : t('ftue.brandIntro.next', 'Next')}
          arrow
          onPress={handleNext}
          reduced={reduced}
          compact={compact}
          testID="brand-intro-next"
        />
      </View>
    </View>
  );
}

export default BrandIntroScreen;

const styles = StyleSheet.create({
  root: { flex: 1 },
  flex: { flex: 1 },
  slide: { flex: 1 },
  panelScroll: { flex: 1 },
  rowPressed: { opacity: 0.72 },
  topBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 44,
  },
  skip: { fontWeight: '700', fontSize: 16, paddingHorizontal: 4 },
  hero: { backgroundColor: '#0A4FB5', overflow: 'hidden' },
  heroInner: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingBottom: 34 },
  orbit: { position: 'absolute', borderRadius: 999, borderWidth: 2, borderStyle: 'dashed', borderColor: 'rgba(245,185,30,0.45)' },
  orbitA: { width: 420, height: 420, left: -170, top: -250, opacity: 0.55 },
  orbitB: { width: 300, height: 300, right: -150, bottom: -190, opacity: 0.4 },
  logoShadow: {
    shadowColor: '#05143C',
    shadowOpacity: 0.35,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 12 },
    elevation: 10,
  },
  panel: { flex: 1, marginTop: -28, borderTopLeftRadius: 32, borderTopRightRadius: 10 },
  headline: {
    fontFamily: fontFamily.displayBold,
    fontWeight: '700',
    fontSize: 30,
    lineHeight: 36,
    letterSpacing: -0.8,
  },
  headlineCompact: { fontSize: 24, lineHeight: 29, letterSpacing: -0.5 },
  goldBar: { width: 48, height: 4, marginTop: 8, borderRadius: 2 },
  tile: { alignItems: 'center', justifyContent: 'center' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 10,
    paddingHorizontal: 12,
  },
  rowCompact: { gap: 10, paddingVertical: 7, paddingHorizontal: 10 },
  rowRoomy: { gap: 14, paddingVertical: 13, paddingHorizontal: 14 },
  rowText: { flex: 1 },
  rowTitle: { fontFamily: fontFamily.bold, fontWeight: '700', fontSize: 16, lineHeight: 21 },
  rowBody: { fontFamily: fontFamily.regular, fontSize: 14.5, lineHeight: 20, marginTop: 1 },
  rowBodyCompact: { fontSize: 13, lineHeight: 17 },
  rowBodyRoomy: { fontSize: 15.5, lineHeight: 21 },
  rowTitleRoomy: { fontSize: 17, lineHeight: 22 },
  group: { padding: 12, borderWidth: 1, gap: 8 },
  groupCompact: { paddingVertical: 7, paddingHorizontal: 10, gap: 5 },
  groupHead: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 10, paddingVertical: 6 },
  chipCompact: { gap: 4, paddingHorizontal: 8, paddingVertical: 4 },
  chipLabel: { fontFamily: fontFamily.semibold, fontWeight: '600', fontSize: 13 },
  chipLabelCompact: { fontSize: 12 },
  note: { fontFamily: fontFamily.regular, fontSize: 12, lineHeight: 16, marginTop: 8 },
});
