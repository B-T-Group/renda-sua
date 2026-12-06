import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BackHandler,
  Pressable,
  StyleSheet,
  View,
  useWindowDimensions,
} from 'react-native';
import { Button, Text } from 'react-native-paper';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useTheme } from '@/contexts/ThemeContext';
import { brandFaceStyle } from '@/theme/fonts';
import { RoleIntroArt } from '@/components/roleIntro/RoleIntroArt';
import { Trail } from '@/components/common/Trail';
import {
  ROLE_INTRO_BADGE,
  ROLE_INTRO_CTA,
  roleIntroSlides,
  type RoleIntroPersona,
  type RoleIntroTrack,
} from '@/constants/roleIntro';

export type RoleIntroOutcome = 'completed' | 'skipped';

type Props = {
  persona: RoleIntroPersona;
  /** Slide set to show when it differs from the persona (pre-signup "Rent"). */
  track?: RoleIntroTrack;
  onDone: (outcome: RoleIntroOutcome) => void;
  /** Start on a given slide (screenshots, deep links). */
  initialIndex?: number;
};

function Dots({ count, index }: { count: number; index: number }) {
  const { colors } = useTheme();
  return (
    <View style={styles.dots} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {Array.from({ length: count }).map((_, i) => {
        const on = i === index;
        return (
          <View key={i} style={styles.dotWrap}>
            {on ? <Trail width={14} color={colors.primary.main} style={{ marginRight: 4 }} /> : null}
            <View
              style={{
                width: on ? 26 : 8,
                height: 8,
                borderRadius: 4,
                backgroundColor: on ? colors.accent.main : colors.border,
              }}
            />
          </View>
        );
      })}
    </View>
  );
}

/** Three full-screen slides a new user sees once, right after signing up as a role. */
export function RoleIntroScreen({ persona, track, onDone, initialIndex = 0 }: Props) {
  const slideTrack: RoleIntroTrack = track ?? persona;
  const { t } = useTranslation();
  const { colors, spacing, typography, swiftRadius } = useTheme();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const slides = useMemo(() => roleIntroSlides(slideTrack), [slideTrack]);
  const [index, setIndex] = useState(Math.min(initialIndex, slides.length - 1));
  const isLast = index === slides.length - 1;
  const slide = slides[index];
  // Same short-phone cutoff as the role chooser (iPhone SE class, height < 700).
  const compact = height < 700;
  const artHeight = compact
    ? Math.max(188, Math.round(height * 0.36) - insets.top)
    : Math.max(260, Math.round(height * 0.5) - insets.top);
  const cta = ROLE_INTRO_CTA[slideTrack];
  const badge = ROLE_INTRO_BADGE[slideTrack];

  // Index-driven pager (not a FlatList). The CTA and visible slide share one
  // source of truth, so a failed scrollToIndex can never leave the previous
  // slide on screen with the last-slide button.
  const goTo = useCallback(
    (next: number) => {
      setIndex(Math.min(Math.max(0, next), slides.length - 1));
    },
    [slides.length]
  );

  const handleNext = useCallback(() => {
    if (isLast) {
      onDone('completed');
      return;
    }
    goTo(index + 1);
  }, [goTo, index, isLast, onDone]);

  const handleSkip = useCallback(() => onDone('skipped'), [onDone]);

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

  const swipeX = useRef(0);
  const onSwipeStart = useCallback((x: number) => {
    swipeX.current = x;
  }, []);
  const onSwipeEnd = useCallback(
    (x: number) => {
      const dx = x - swipeX.current;
      if (dx < -48) goTo(index + 1);
      else if (dx > 48) goTo(index - 1);
    },
    [goTo, index]
  );


  return (
    <View style={[styles.root, { backgroundColor: colors.primary.main }]} testID="role-intro">
      <View
        style={[
          styles.topBar,
          { paddingTop: insets.top + spacing.sm, paddingHorizontal: spacing.lg },
        ]}
      >
        <View style={[styles.badge, swiftRadius.button]}>
          <Text style={[styles.badgeText, { color: '#FFFFFF' }]}>{t(badge.key, badge.label)}</Text>
        </View>
        {!isLast ? (
          <Pressable
            onPress={handleSkip}
            hitSlop={12}
            accessibilityRole="button"
            testID="role-intro-skip"
          >
            <Text style={[styles.skip, { color: '#FFFFFF' }]}>
              {t('roleIntro.skip', 'Skip')}
            </Text>
          </Pressable>
        ) : null}
      </View>

      <View
        style={[styles.list, { backgroundColor: colors.surface }]}
        onTouchStart={(e) => onSwipeStart(e.nativeEvent.pageX)}
        onTouchEnd={(e) => onSwipeEnd(e.nativeEvent.pageX)}
        accessibilityRole="adjustable"
        accessibilityValue={{ min: 1, max: slides.length, now: index + 1 }}
        testID="role-intro-slide"
      >
        <View key={slide.id} style={{ flex: 1, width }}>
          <View style={{ backgroundColor: colors.primary.main }}>
            <RoleIntroArt slide={slide} width={width} height={artHeight} active />
          </View>
          <View
            style={[
              styles.panel,
              {
                backgroundColor: colors.surface,
                paddingHorizontal: compact ? spacing.md : spacing.lg,
                paddingTop: compact ? spacing.md : spacing.xl,
              },
            ]}
          >
            <Text
              accessibilityRole="header"
              style={[compact ? typography.h1 : typography.display, { color: colors.text.primary }]}
            >
              {t(slide.titleKey, slide.title)}
            </Text>
            <Text
              style={[
                compact ? typography.body : typography.bodyLarge,
                { color: colors.text.secondary, marginTop: compact ? spacing.sm : spacing.md },
              ]}
            >
              {t(slide.bodyKey, slide.body)}
            </Text>
          </View>
        </View>
      </View>

      <View
        style={[
          styles.footer,
          {
            backgroundColor: colors.surface,
            paddingHorizontal: compact ? spacing.md : spacing.lg,
            paddingBottom: insets.bottom + (compact ? spacing.md : spacing.lg),
            gap: compact ? spacing.md : spacing.lg,
          },
        ]}
      >
        <Dots count={slides.length} index={index} />
        <Button
          mode="contained"
          onPress={handleNext}
          icon={isLast ? undefined : 'arrow-right'}
          contentStyle={[styles.ctaContent, { height: compact ? 48 : 54, flexDirection: 'row-reverse' }]}
          labelStyle={styles.ctaLabel}
          style={swiftRadius.button}
          buttonColor={colors.primary.main}
          textColor={colors.primary.contrast}
          testID="role-intro-next"
        >
          {isLast ? t(cta.key, cta.label) : t('roleIntro.next', 'Next')}
        </Button>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 44,
  },
  badge: {
    backgroundColor: 'rgba(255,255,255,0.16)',
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  badgeText: { fontSize: 13, ...brandFaceStyle(600) },
  skip: { fontSize: 15, paddingVertical: 8, ...brandFaceStyle(600) },
  list: { flex: 1 },
  panel: {
    flex: 1,
    marginTop: -28,
    borderTopLeftRadius: 32,
    borderTopRightRadius: 10,
  },
  footer: { paddingTop: 4 },
  dots: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  dotWrap: { flexDirection: 'row', alignItems: 'center' },
  ctaContent: { height: 54 },
  ctaLabel: { fontSize: 17, ...brandFaceStyle(700) },
});

export default RoleIntroScreen;
