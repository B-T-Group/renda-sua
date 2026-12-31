import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  AppState,
  Image,
  Modal,
  PanResponder,
  Pressable,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import { Button, Text } from 'react-native-paper';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../contexts/ThemeContext';
import { fontFamily } from '../../theme/fonts';
import {
  WELCOME_STORY_IDS,
  WELCOME_STORY_INTERVAL_MS,
  nextWelcomeStory,
  swipeWelcomeStory,
  welcomeStoryCopy,
  type WelcomeStoryId,
} from '../../constants/welcomeStory';
import { OnboardingMarketplaceIllustration } from '../illustrations/OnboardingMarketplaceIllustration';
import { OnboardingPaymentsIllustration } from '../illustrations/OnboardingPaymentsIllustration';
import { OnboardingMerchantIllustration } from '../illustrations/OnboardingMerchantIllustration';

const logoAsset = require('../../../assets/rendasua.png');

function Art({ id, size }: { id: WelcomeStoryId; size: number }) {
  const Illustration =
    id === 'together'
      ? OnboardingMarketplaceIllustration
      : id === 'payAndReceive'
      ? OnboardingPaymentsIllustration
      : OnboardingMerchantIllustration;
  return (
    <View
      style={[styles.art, { width: size + 8, height: size + 8 }]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Illustration size={size} />
    </View>
  );
}

export function WelcomeStoryCarousel({
  compact,
  reduced,
}: {
  compact: boolean;
  reduced: boolean;
}) {
  const { i18n } = useTranslation();
  const copy = welcomeStoryCopy(i18n?.language);
  const { colors, spacing } = useTheme();
  const insets = useSafeAreaInsets();
  const { width: windowWidth } = useWindowDimensions();
  const [width, setWidth] = useState(windowWidth);
  const [index, setIndex] = useState(0);
  const [touching, setTouching] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [background, setBackground] = useState(false);
  const indexRef = useRef(0);
  const position = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    indexRef.current = index;
    if (reduced) {
      position.setValue(index);
      return;
    }
    const animation = Animated.timing(position, {
      toValue: index,
      duration: 300,
      useNativeDriver: true,
    });
    animation.start();
    return () => animation.stop();
  }, [index, position, reduced]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) =>
      setBackground(s !== 'active')
    );
    return () => sub.remove();
  }, []);

  useEffect(() => {
    if (reduced || touching || sheetOpen || background) return;
    const timer = setTimeout(
      () => setIndex((current) => nextWelcomeStory(current)),
      WELCOME_STORY_INTERVAL_MS
    );
    return () => clearTimeout(timer);
  }, [index, reduced, touching, sheetOpen, background]);

  const pan = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, g) =>
          Math.abs(g.dx) > 10 && Math.abs(g.dx) > Math.abs(g.dy),
        onPanResponderGrant: () => setTouching(true),
        onPanResponderRelease: (_, g) => {
          const next = swipeWelcomeStory(indexRef.current, g.dx, g.vx);
          indexRef.current = next;
          setIndex(next);
          setTouching(false);
        },
        onPanResponderTerminate: () => setTouching(false),
      }),
    []
  );

  const translateX = position.interpolate({
    inputRange: [0, 1, 2],
    outputRange: [0, -width, -width * 2],
  });

  return (
    <View style={styles.root} testID="welcome-story">
      <View
        style={styles.viewport}
        onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
        onTouchStart={() => setTouching(true)}
        onTouchEnd={() => setTouching(false)}
        onTouchCancel={() => setTouching(false)}
        {...pan.panHandlers}
        testID="welcome-story-viewport"
      >
        <Animated.View
          style={[
            styles.track,
            {
              width: width * WELCOME_STORY_IDS.length,
              transform: [{ translateX }],
            },
          ]}
        >
          {WELCOME_STORY_IDS.map((id, i) => (
            <View
              key={id}
              style={[styles.slide, { width }]}
              accessibilityElementsHidden={i !== index}
              importantForAccessibility={
                i === index ? 'auto' : 'no-hide-descendants'
              }
              testID={'welcome-story-' + id}
            >
              <Art id={id} size={compact ? 62 : 92} />
              <View style={{ flex: 1 }}>
                <Text
                  style={[styles.title, compact && styles.titleCompact]}
                  adjustsFontSizeToFit
                  minimumFontScale={0.85}
                  numberOfLines={2}
                >
                  {copy.slides[id].title}
                </Text>
                <Text
                  style={[styles.body, compact && styles.bodyCompact]}
                  adjustsFontSizeToFit
                  minimumFontScale={0.85}
                  numberOfLines={compact ? 3 : 4}
                >
                  {copy.slides[id].body}
                </Text>
              </View>
            </View>
          ))}
        </Animated.View>
      </View>
      <View style={styles.controls}>
        <Image
          source={
            typeof logoAsset === 'string' ? { uri: logoAsset } : logoAsset
          }
          style={styles.logo}
          resizeMode="contain"
          accessibilityLabel="Rendasua"
          accessibilityRole="image"
          testID="brand-intro-logo"
        />
        <View style={styles.dots}>
          {WELCOME_STORY_IDS.map((id, i) => (
            <Pressable
              key={id}
              onPress={() => setIndex(i)}
              hitSlop={{ top: 8, bottom: 8, left: 3, right: 3 }}
              accessibilityRole="button"
              accessibilityLabel={
                copy.slide + ' ' + (i + 1) + ' / ' + WELCOME_STORY_IDS.length
              }
              accessibilityState={{ selected: i === index }}
              testID={'welcome-story-dot-' + i}
              style={styles.dotTouch}
            >
              <View
                style={[
                  styles.dot,
                  {
                    width: i === index ? 18 : 7,
                    backgroundColor:
                      i === index ? '#F5B91E' : 'rgba(255,255,255,0.5)',
                  },
                ]}
              />
            </Pressable>
          ))}
        </View>
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            setTouching(false);
            setSheetOpen(true);
          }}
          hitSlop={6}
          style={styles.how}
          testID="welcome-story-how"
        >
          <Text style={styles.howText}>{copy.how}</Text>
        </Pressable>
      </View>
      <Modal
        visible={sheetOpen}
        transparent
        animationType={reduced ? 'none' : 'slide'}
        onRequestClose={() => setSheetOpen(false)}
      >
        <View style={styles.backdrop}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => setSheetOpen(false)}
            accessibilityRole="button"
            accessibilityLabel={copy.close}
          />
          <View
            accessibilityViewIsModal
            style={[
              styles.sheet,
              {
                backgroundColor: colors.surface,
                paddingBottom: insets.bottom + spacing.md,
              },
            ]}
            testID="welcome-story-sheet"
          >
            <ScrollView>
              <Text
                accessibilityRole="header"
                style={[styles.sheetTitle, { color: colors.text.primary }]}
              >
                {copy.how}
              </Text>
              {WELCOME_STORY_IDS.map((id) => (
                <View key={id} style={styles.sheetRow}>
                  <Art id={id} size={48} />
                  <View style={{ flex: 1 }}>
                    <Text
                      style={{
                        color: colors.text.primary,
                        fontWeight: '700',
                        fontSize: 16,
                      }}
                    >
                      {copy.slides[id].title}
                    </Text>
                    <Text
                      style={{
                        color: colors.text.secondary,
                        marginTop: 3,
                        lineHeight: 20,
                      }}
                    >
                      {copy.slides[id].body}
                    </Text>
                  </View>
                </View>
              ))}
              <Text style={{ color: colors.text.secondary, fontSize: 12 }}>
                {copy.note}
              </Text>
            </ScrollView>
            <Button
              mode="contained"
              onPress={() => setSheetOpen(false)}
              style={{ marginTop: 16 }}
            >
              {copy.close}
            </Button>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, alignSelf: 'stretch' },
  viewport: { flex: 1, overflow: 'hidden' },
  track: { flex: 1, flexDirection: 'row' },
  slide: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingHorizontal: 24,
  },
  art: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  title: {
    fontFamily: fontFamily.displayBold,
    fontWeight: '700',
    color: '#FFFFFF',
    fontSize: 21,
    lineHeight: 25,
    marginBottom: 6,
  },
  titleCompact: { fontSize: 17, lineHeight: 20, marginBottom: 3 },
  body: {
    fontFamily: fontFamily.regular,
    color: '#FFFFFF',
    fontSize: 14.5,
    lineHeight: 19,
  },
  bodyCompact: { fontSize: 12.5, lineHeight: 16 },
  controls: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 24,
    minHeight: 32,
    gap: 10,
  },
  logo: { width: 28, height: 28, borderRadius: 7 },
  dots: { flexDirection: 'row', alignItems: 'center' },
  dotTouch: { paddingHorizontal: 3, paddingVertical: 8 },
  dot: { height: 7, borderRadius: 4 },
  how: { marginLeft: 'auto', flexShrink: 1, paddingVertical: 6 },
  howText: {
    color: '#FFFFFF',
    fontSize: 12.5,
    textDecorationLine: 'underline',
  },
  backdrop: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(0,0,0,0.45)',
  },
  sheet: {
    maxHeight: '85%',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 24,
  },
  sheetTitle: { fontSize: 22, fontWeight: '700', marginBottom: 16 },
  sheetRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 16,
  },
});
