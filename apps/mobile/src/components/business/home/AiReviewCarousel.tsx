import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { useTranslation } from 'react-i18next';
import { Text } from 'react-native-paper';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useTheme } from '../../../contexts/ThemeContext';
import { planCarouselSync } from '../../../utils/aiReview/aiReviewCards';

/** How long the slide to the next card takes before the done card is removed. */
const SLIDE_MS = 320;

export type AiReviewCarouselItemContext = {
  width: number;
  index: number;
  /** The card on screen (load its details only then). */
  active: boolean;
  /** Turn the swipe off while a finger is on the photo slider. */
  setSwipeLocked: (locked: boolean) => void;
};

export interface AiReviewCarouselProps<T> {
  label: string;
  data: T[];
  keyOf: (item: T) => string;
  renderItem: (item: T, ctx: AiReviewCarouselItemContext) => React.ReactElement;
  onActiveChange?: (item: T | undefined) => void;
  /** Bring this card on screen (a failed action put it back). */
  focus?: { key: string; nonce: number } | null;
  testID?: string;
}

/**
 * A row of review cards: swipe, the arrows or the dots move between them and
 * "1 of 3" says where you are. When the card on screen is decided it slides
 * to the next card and then leaves the list, so the business is never left
 * looking at an empty page.
 */
export function AiReviewCarousel<T>({
  label,
  data,
  keyOf,
  renderItem,
  onActiveChange,
  focus,
  testID,
}: AiReviewCarouselProps<T>) {
  const { t } = useTranslation();
  const { colors, spacing } = useTheme();
  const scrollRef = useRef<ScrollView>(null);
  const [width, setWidth] = useState(0);
  const [shown, setShown] = useState<T[]>(data);
  const [index, setIndex] = useState(0);
  const [locked, setLocked] = useState(false);
  const [jump, setJump] = useState<{ index: number; animated: boolean; n: number } | null>(null);
  const indexRef = useRef(0);
  const shownRef = useRef(shown);
  shownRef.current = shown;
  const sliding = useRef<ReturnType<typeof setTimeout> | null>(null);

  const moveTo = useCallback((next: number, animated: boolean) => {
    indexRef.current = next;
    setIndex(next);
    setJump((prev) => ({ index: next, animated, n: (prev?.n ?? 0) + 1 }));
  }, []);

  useLayoutEffect(() => {
    if (!jump || width <= 0) return;
    scrollRef.current?.scrollTo({ x: jump.index * width, animated: jump.animated });
  }, [jump, width]);

  useEffect(() => {
    const before = shownRef.current;
    if (before === data) return;
    const plan = planCarouselSync(before.map(keyOf), data.map(keyOf), indexRef.current);
    if (sliding.current) {
      clearTimeout(sliding.current);
      sliding.current = null;
    }
    if (plan.kind === 'sync') {
      setShown(data);
      moveTo(plan.index, false);
      return;
    }
    moveTo(plan.slideTo, true);
    sliding.current = setTimeout(() => {
      sliding.current = null;
      setShown(data);
      moveTo(plan.index, false);
    }, SLIDE_MS);
  }, [data, keyOf, moveTo]);

  useEffect(
    () => () => {
      if (sliding.current) clearTimeout(sliding.current);
    },
    []
  );

  const focusedNonce = useRef<number | null>(null);
  useEffect(() => {
    if (!focus || focusedNonce.current === focus.nonce) return;
    // The card may only be back on the next render (after the list syncs).
    const at = shown.findIndex((item) => keyOf(item) === focus.key);
    if (at < 0) return;
    focusedNonce.current = focus.nonce;
    moveTo(at, true);
  }, [focus, keyOf, moveTo, shown]);

  const active = shown[index];
  const activeKey = active ? keyOf(active) : null;
  const onActiveRef = useRef(onActiveChange);
  onActiveRef.current = onActiveChange;
  useEffect(() => {
    onActiveRef.current?.(active);
    // Fire when the card on screen changes, not on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeKey]);

  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (sliding.current || width <= 0) return;
    const next = Math.round(e.nativeEvent.contentOffset.x / width);
    const clamped = Math.min(Math.max(0, next), Math.max(0, shown.length - 1));
    if (clamped !== indexRef.current) {
      indexRef.current = clamped;
      setIndex(clamped);
    }
  };

  if (shown.length === 0) return null;
  const total = shown.length;
  const go = (delta: number) => {
    const next = Math.min(Math.max(0, index + delta), total - 1);
    if (next !== index) moveTo(next, true);
  };

  return (
    <View testID={testID} style={{ marginBottom: spacing.md }}>
      <View style={styles.head}>
        <Text variant="titleSmall" style={{ color: colors.text.primary, fontWeight: '700', flexShrink: 1 }}>
          {label}
        </Text>
        {total > 1 ? (
          <View style={styles.nav}>
            <Pressable
              onPress={() => go(-1)}
              disabled={index === 0}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel={t('business.dashboard.aiReview.previous', 'Previous')}
              testID={testID ? testID + '-prev' : undefined}
              style={[styles.arrow, { borderColor: colors.divider, opacity: index === 0 ? 0.35 : 1 }]}
            >
              <MaterialCommunityIcons name="chevron-left" size={20} color={colors.primary.main} />
            </Pressable>
            <Text
              variant="labelLarge"
              style={{ color: colors.primary.main, fontWeight: '700', minWidth: 52, textAlign: 'center' }}
              testID={testID ? testID + '-position' : undefined}
            >
              {t('business.dashboard.aiReview.position', '{{current}} of {{total}}', {
                current: index + 1,
                total,
              })}
            </Text>
            <Pressable
              onPress={() => go(1)}
              disabled={index >= total - 1}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel={t('business.dashboard.aiReview.next', 'Next')}
              testID={testID ? testID + '-next' : undefined}
              style={[styles.arrow, { borderColor: colors.divider, opacity: index >= total - 1 ? 0.35 : 1 }]}
            >
              <MaterialCommunityIcons name="chevron-right" size={20} color={colors.primary.main} />
            </Pressable>
          </View>
        ) : null}
      </View>
      <View
        onLayout={(e) => {
          const w = e.nativeEvent.layout.width;
          if (w > 0 && Math.abs(w - width) > 1) setWidth(w);
        }}
      >
        {width > 0 ? (
          <ScrollView
            ref={scrollRef}
            horizontal
            pagingEnabled
            scrollEnabled={!locked && total > 1}
            showsHorizontalScrollIndicator={false}
            onScroll={onScroll}
            scrollEventThrottle={16}
            decelerationRate="fast"
            bounces={false}
            style={{ flexGrow: 0 }}
          >
            {shown.map((item, i) => (
              <View key={keyOf(item)} style={{ width }}>
                {renderItem(item, {
                  width,
                  index: i,
                  active: i === index,
                  setSwipeLocked: setLocked,
                })}
              </View>
            ))}
          </ScrollView>
        ) : (
          <View style={{ minHeight: 280 }} />
        )}
      </View>
      {total > 1 ? (
        <View style={[styles.dots, { marginTop: spacing.sm }]}>
          {shown.map((item, i) => (
            <View
              key={keyOf(item)}
              style={[
                styles.dot,
                { backgroundColor: i === index ? colors.primary.main : colors.divider, width: i === index ? 18 : 6 },
              ]}
            />
          ))}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
    gap: 8,
    minHeight: 32,
  },
  nav: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  arrow: {
    width: 32,
    height: 32,
    borderRadius: 16,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dots: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 6 },
  dot: { height: 6, borderRadius: 3 },
});
