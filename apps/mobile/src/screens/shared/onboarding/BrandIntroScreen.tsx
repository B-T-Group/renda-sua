import React, { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { Text } from 'react-native-paper';
import Animated from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { WelcomeStoryCarousel } from '../../../components/ftue/WelcomeStoryCarousel';
import { LanguageFlagToggle } from '../../../components/common/LanguageFlagToggle';
import { useTheme } from '../../../contexts/ThemeContext';
import { fontFamily } from '../../../theme/fonts';
import { useReducedMotion } from '../../../theme/motionHooks';
import { ParallaxLayer } from '../../../components/ftue/FtuePager';
import { useSettleIn } from '../../../components/ftue/moments/primitives';
import { BRAND_INTRO_WHO, type BrandIntroAudience } from '../../../constants/brandIntro';
import {
  trackWelcomeLanguage,
  trackWelcomeOption,
  useWelcomeView,
  type WelcomeOption,
} from '../../../utils/welcomeAnalytics';
import {
  loadFirstLaunchWelcome,
  markFirstLaunchWelcomeSeen,
  peekFirstLaunchWelcome,
} from '../../../utils/firstLaunchWelcome';

type IconName = keyof typeof MaterialCommunityIcons.glyphMap;

type Props = {
  /** Skip signup and browse without an account. */
  onSkip: () => void;
  onLogin: () => void;
  onSelectAudience: (audience: BrandIntroAudience) => void;
  /** Present when the welcome screen was opened from inside the app. */
  onBack?: () => void;
  /** Role selection for an account that was just created. */
  signedIn?: boolean;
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

function Hero({ height, topInset, compact, reduced, onHowItWorks }: { height: number; topInset: number; compact: boolean; reduced: boolean; onHowItWorks: () => void }) {
  return (
    <View style={[styles.hero, { height }]}>
      <View style={[styles.orbit, styles.orbitA]} />
      <View style={[styles.orbit, styles.orbitB]} />
      <ParallaxLayer depth={0.28} style={[styles.heroInner, { paddingTop: topInset }]}>
        <WelcomeStoryCarousel compact={compact} reduced={reduced} onHowItWorks={onHowItWorks} />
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
  firstLaunch,
}: {
  compact: boolean;
  roomy: boolean;
  active: boolean;
  reduced: boolean;
  onSelectAudience?: (audience: BrandIntroAudience) => void;
  firstLaunch: boolean | null;
}) {
  const { t } = useTranslation();
  const { colors, swiftRadius, spacing } = useTheme();
  return (
    <>
      <Text
        accessibilityRole="header"
        style={[
          styles.headline,
          compact && styles.headlineCompact,
          { color: colors.text.primary },
          firstLaunch === null && { opacity: 0 },
        ]}
      >
        {firstLaunch
          ? t('ftue.brandIntro.who.firstLaunchTitle', 'Welcome to Rendasua')
          : t(BRAND_INTRO_WHO.titleKey, BRAND_INTRO_WHO.title)}
      </Text>
      <View style={[styles.goldBar, { backgroundColor: colors.accent.main }]} />
      <Text style={[styles.question, compact && styles.questionCompact, { color: colors.text.secondary }]}>
        {t('ftue.brandIntro.who.question', 'What would you like to do today?')}
      </Text>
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

/** Step 1 of signup: one welcome screen whose cards open the matching flow. */
export function BrandIntroScreen({ onSkip, onLogin, onSelectAudience, onBack, signedIn }: Props) {
  const { t, i18n } = useTranslation();
  const isFr = i18n?.language?.toLowerCase().startsWith('fr');
  const { colors, spacing } = useTheme();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const reduced = useReducedMotion();
  const [storedFirstLaunch, setStoredFirstLaunch] = useState<boolean | null>(
    peekFirstLaunchWelcome
  );
  const firstLaunch = signedIn ? false : storedFirstLaunch;
  useEffect(() => {
    if (signedIn) return;
    let active = true;
    void loadFirstLaunchWelcome().then((first) => {
      if (!active) return;
      setStoredFirstLaunch(first);
      if (first) markFirstLaunchWelcomeSeen();
    });
    return () => {
      active = false;
    };
  }, [signedIn]);
  useWelcomeView(firstLaunch, i18n?.language);
  const trackOption = (option: WelcomeOption) => {
    if (firstLaunch !== null) {
      trackWelcomeOption(option, firstLaunch, i18n?.language);
      return;
    }
    const language = i18n?.language;
    void loadFirstLaunchWelcome().then((first) => trackWelcomeOption(option, first, language));
  };
  const compact = height < COMPACT_HEIGHT;
  const roomy = height >= ROOMY_HEIGHT;
  const topInset = insets.top + 52;
  const hero = compact ? 218 + insets.top * 0.4 : roomy ? 300 + insets.top * 0.4 : 262 + insets.top * 0.4;

  return (
    <View style={[styles.root, { backgroundColor: colors.surface }]} testID="brand-intro">
      <View style={styles.slide} testID="brand-intro-page-who">
        <Hero
          onHowItWorks={() => trackOption('how_it_works')}
          height={hero}
          topInset={topInset - (compact ? 8 : 0)}
          compact={compact}
          reduced={reduced}
        />
        <ScrollView
          style={styles.panelScroll}
          contentContainerStyle={[
            styles.panel,
            {
              backgroundColor: colors.surface,
              paddingHorizontal: spacing.lg,
              paddingTop: compact ? spacing.md : spacing.lg,
              paddingBottom: spacing.md,
            },
          ]}
        >
          <WhoSlide
            compact={compact}
            roomy={roomy}
            active
            reduced={reduced}
            onSelectAudience={
              onSelectAudience
                ? (audience) => {
                    trackOption(audience);
                    onSelectAudience(audience);
                  }
                : undefined
            }
            firstLaunch={firstLaunch}
          />
        </ScrollView>
      </View>

      <View style={[styles.topBar, { paddingTop: insets.top + 6, paddingHorizontal: spacing.md }]} pointerEvents="box-none">
        <View style={styles.topBarStart} pointerEvents="box-none">
          {onBack ? (
            <Pressable
              onPress={onBack}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel={t('common.back', isFr ? 'Retour' : 'Back')}
              style={styles.back}
              testID="brand-intro-back"
            >
              <MaterialCommunityIcons name="arrow-left" size={24} color="#FFFFFF" />
            </Pressable>
          ) : null}
          <LanguageFlagToggle emphasized={firstLaunch === true} onLanguageChange={trackWelcomeLanguage} />
        </View>
        {!onBack && !signedIn ? (
          <Pressable onPress={() => { trackOption('log_in'); onLogin(); }} hitSlop={12} accessibilityRole="button" testID="intent-login">
            <Text style={[styles.skip, { color: '#FFFFFF' }]}>
              {t('ftue.brandIntro.logIn', isFr ? 'Se connecter' : 'Log in')}
            </Text>
          </Pressable>
        ) : null}
      </View>

      {onBack || signedIn ? (
        <View style={{ paddingBottom: insets.bottom, backgroundColor: colors.surface }} />
      ) : (
        <View
          testID="brand-intro-footer"
          style={{
            paddingHorizontal: spacing.lg,
            paddingTop: 4,
            paddingBottom: insets.bottom + (compact ? spacing.sm : spacing.lg),
            backgroundColor: colors.surface,
          }}
        >
          <Pressable
            accessibilityRole="link"
            onPress={() => {
              trackOption('browse_first');
              onSkip();
            }}
            testID="brand-intro-skip"
            style={styles.login}
            hitSlop={8}
          >
            <Text style={[styles.browse, { color: colors.text.secondary }]}>
              {t('ftue.brandIntro.browseFirst', isFr ? 'Explorer d’abord' : 'Browse first')}
            </Text>
          </Pressable>
        </View>
      )}
    </View>
  );
}

export default BrandIntroScreen;

const styles = StyleSheet.create({
  root: { flex: 1 },
  login: { paddingVertical: 8, alignItems: 'center' },
  browse: { fontSize: 14, textDecorationLine: 'underline' },
  topBarStart: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  back: { width: 40, height: 44, justifyContent: 'center', alignItems: 'flex-start' },
  slide: { flex: 1 },
  panelScroll: {
    flex: 1,
    marginTop: -28,
    borderTopLeftRadius: 32,
    borderTopRightRadius: 10,
    overflow: 'hidden',
  },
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
  panel: { flexGrow: 1 },
  headline: {
    fontFamily: fontFamily.displayBold,
    fontWeight: '700',
    fontSize: 30,
    lineHeight: 36,
    letterSpacing: -0.8,
  },
  headlineCompact: { fontSize: 24, lineHeight: 29, letterSpacing: -0.5 },
  goldBar: { width: 48, height: 4, marginTop: 8, borderRadius: 2 },
  question: { fontFamily: fontFamily.regular, fontSize: 16, lineHeight: 22, marginTop: 10 },
  questionCompact: { fontSize: 14, lineHeight: 19, marginTop: 6 },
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
});
