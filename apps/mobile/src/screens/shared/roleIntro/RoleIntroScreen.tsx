import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, BackHandler, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import { Text } from 'react-native-paper';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useTheme } from '@/contexts/ThemeContext';
import { brandFaceStyle } from '@/theme/fonts';
import { useReducedMotion } from '@/theme/motionHooks';
import { haptics } from '@/services/haptics';
import { ArtBand } from '@/components/ftue/ArtBand';
import { CheetahTrail } from '@/components/ftue/CheetahTrail';
import { FtueCta } from '@/components/ftue/FtueCta';
import { FtuePager } from '@/components/ftue/FtuePager';
import { RoleMoment } from '@/components/ftue/moments/RoleMoment';
import { FinalMoment } from '@/components/ftue/moments/FinalMoments';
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
  /**
   * Pre-signup only: what the personalise step captured (store name, first name or city,
   * possibly empty). When set, a 4th "Ready when you are." slide shows it.
   */
  personal?: { value: string };
  /** Pre-signup only: back from the first slide (to the personalise step). */
  onBack?: () => void;
};

const TOP_BAR = 52;

/**
 * Role intro: three slides with a live moment each (sample data), a cheetah page indicator
 * on a dashed gold trail, swipe with light parallax, and — before signup — a personalised
 * last slide. Reduced motion shows each moment as a still frame.
 */
export function RoleIntroScreen({ persona, track, onDone, initialIndex = 0, personal, onBack }: Props) {
  const slideTrack: RoleIntroTrack = track ?? persona;
  const { t } = useTranslation();
  const { colors, spacing, typography, swiftRadius } = useTheme();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const reduced = useReducedMotion();
  const slides = useMemo(() => roleIntroSlides(slideTrack), [slideTrack]);
  const hasFinal = personal !== undefined;
  const count = slides.length + (hasFinal ? 1 : 0);
  const [index, setIndex] = useState(Math.min(initialIndex, count - 1));
  const isLast = index === count - 1;
  // Same short-phone cutoff as the role chooser (iPhone SE class, height < 700).
  const compact = height < 700;
  const artHeight = compact
    ? Math.max(250, Math.round(height * 0.47))
    : Math.max(330, Math.round(height * 0.52));
  const cta = ROLE_INTRO_CTA[slideTrack];
  const badge = ROLE_INTRO_BADGE[slideTrack];
  const value = personal?.value ?? '';
  const name = slideTrack === 'client' ? '' : value;
  const city = slideTrack === 'client' ? value : '';

  const goTo = useCallback(
    (next: number) => {
      setIndex(Math.min(Math.max(0, next), count - 1));
    },
    [count]
  );

  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    void haptics.selection();
    const title = index < slides.length ? t(slides[index].titleKey, slides[index].title) : t('roleIntro.final.title', 'Ready when you are.');
    AccessibilityInfo.announceForAccessibility?.(`${index + 1} / ${count}. ${title}`);
  }, [index, count, slides, t]);

  const handleNext = useCallback(() => {
    if (isLast) {
      void haptics.success();
      onDone('completed');
      return;
    }
    goTo(index + 1);
  }, [goTo, index, isLast, onDone]);

  const handleSkip = useCallback(() => onDone('skipped'), [onDone]);

  const handleBack = useCallback(() => {
    if (index > 0) goTo(index - 1);
    else onBack?.();
  }, [goTo, index, onBack]);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (index > 0) {
        goTo(index - 1);
        return true;
      }
      if (onBack) {
        onBack();
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [goTo, index, onBack]);

  const topInset = insets.top + TOP_BAR;

  const renderSlide = (k: number, active: boolean) => {
    const final = k >= slides.length;
    const slide = final ? null : slides[k];
    const title = slide ? t(slide.titleKey, slide.title) : t('roleIntro.final.title', 'Ready when you are.');
    const body = slide
      ? t(slide.bodyKey, slide.body)
      : t(`roleIntro.final.body.${slideTrack}`, FINAL_BODY[slideTrack]);
    return (
      <View style={styles.slide} key={slide?.id ?? 'final'} testID={slide ? `role-intro-page-${slide.id}` : 'role-intro-page-final'}>
        <ArtBand height={artHeight} topInset={topInset} designHeight={final ? 200 : 236}>
          {slide ? (
            <RoleMoment slide={slide} active={active} reduced={reduced} name={name} city={city} width={width - 32} />
          ) : (
            <FinalMoment track={slideTrack} value={value} active={active} reduced={reduced} />
          )}
        </ArtBand>
        <View
          style={[
            styles.panel,
            {
              backgroundColor: colors.surface,
              paddingHorizontal: compact ? spacing.md : spacing.lg,
              paddingTop: compact ? spacing.md : spacing.lg,
            },
          ]}
        >
          <Text accessibilityRole="header" style={[compact ? typography.h1 : typography.display, { color: colors.text.primary }]}>
            {title}
          </Text>
          <Text
            style={[
              compact ? typography.body : typography.bodyLarge,
              { color: colors.text.secondary, marginTop: compact ? spacing.xs : spacing.sm },
            ]}
          >
            {body}
          </Text>
        </View>
      </View>
    );
  };

  const showBack = index > 0 || !!onBack;

  return (
    <View style={[styles.root, { backgroundColor: colors.surface }]} testID="role-intro">
      <View
        style={styles.pagerWrap}
        accessible={false}
        accessibilityRole="adjustable"
        accessibilityValue={{ min: 1, max: count, now: index + 1 }}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={(e) => {
          if (e.nativeEvent.actionName === 'increment') goTo(index + 1);
          if (e.nativeEvent.actionName === 'decrement') goTo(index - 1);
        }}
        testID="role-intro-slide"
      >
        <FtuePager count={count} index={index} width={width} reduced={reduced} onIndexChange={goTo} renderSlide={renderSlide} />
      </View>

      <View style={[styles.topBar, { paddingTop: insets.top + 6, paddingHorizontal: spacing.md }]} pointerEvents="box-none">
        {showBack ? (
          <Pressable
            onPress={handleBack}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={t('ftue.personalize.back', 'Back')}
            style={[styles.iconBtn, swiftRadius.button]}
            testID="role-intro-back"
          >
            <MaterialCommunityIcons name="chevron-left" size={24} color="#FFFFFF" />
          </Pressable>
        ) : null}
        <View style={[styles.badge, swiftRadius.button]}>
          <Text style={[styles.badgeText, { color: '#FFFFFF' }]}>{t(badge.key, badge.label)}</Text>
        </View>
        <View style={{ flex: 1 }} />
        {!isLast ? (
          <Pressable onPress={handleSkip} hitSlop={12} accessibilityRole="button" testID="role-intro-skip">
            <Text style={[styles.skip, { color: '#FFFFFF' }]}>{t('roleIntro.skip', 'Skip')}</Text>
          </Pressable>
        ) : null}
      </View>

      <View
        style={[
          styles.footer,
          {
            backgroundColor: colors.surface,
            paddingHorizontal: compact ? spacing.md : spacing.lg,
            paddingBottom: insets.bottom + (compact ? spacing.sm : spacing.lg),
            gap: compact ? spacing.sm : spacing.md,
          },
        ]}
      >
        <CheetahTrail count={count} index={index} reduced={reduced} />
        <FtueCta
          label={isLast ? t(cta.key, cta.label) : t('roleIntro.next', 'Next')}
          arrow={!isLast}
          run={isLast}
          onPress={handleNext}
          reduced={reduced}
          compact={compact}
          testID="role-intro-next"
        />
      </View>
    </View>
  );
}

/** English fallbacks for the personalised last slide (EN/FR live in the locale files). */
const FINAL_BODY: Record<RoleIntroTrack, string> = {
  business: 'Add your first item and shoppers nearby can find it.',
  rent: 'List your first item and renters nearby can find it.',
  client: 'Browse what’s near you and order in a few taps.',
  agent: 'Open your first delivery job and you’re on your way.',
};

const styles = StyleSheet.create({
  root: { flex: 1 },
  pagerWrap: { flex: 1 },
  slide: { flex: 1 },
  topBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 44,
  },
  iconBtn: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.14)' },
  badge: { backgroundColor: 'rgba(255,255,255,0.16)', paddingHorizontal: 12, paddingVertical: 6 },
  badgeText: { fontSize: 13, ...brandFaceStyle(600) },
  skip: { fontSize: 15, paddingVertical: 8, paddingHorizontal: 4, ...brandFaceStyle(600) },
  panel: { flex: 1, marginTop: -28, borderTopLeftRadius: 32, borderTopRightRadius: 10 },
  footer: { paddingTop: 4 },
});

export default RoleIntroScreen;
