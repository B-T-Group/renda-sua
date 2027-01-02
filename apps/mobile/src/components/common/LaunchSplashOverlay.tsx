import React, { useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Animated,
  Easing,
  Image,
  Platform,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { useTranslation } from 'react-i18next';
import i18n from '../../i18n';
import {
  LAUNCH_SPLASH_WATCHDOG_MS,
  launchSplashTiming,
} from '../../utils/launchSplashTiming';
import {
  loadFirstLaunchWelcome,
  peekFirstLaunchWelcome,
} from '../../utils/firstLaunchWelcome';
import {
  installedNativeSplashIsBlue,
  LAUNCH_SPLASH_BRAND_BLUE as BRAND_BLUE,
  LEGACY_NATIVE_SPLASH_BACKGROUND,
} from '../../utils/launchSplashBackground';

const logoAsset = require('../../../assets/rendasua.png');

const FINAL_LOGO_SCALE = 0.6;

let shownThisLaunch = false;

export function resetLaunchSplashForTests() {
  shownThisLaunch = false;
}

export function LaunchSplashOverlay({
  ready,
  signedIn = false,
}: {
  ready: boolean;
  signedIn?: boolean;
}) {
  useTranslation('translation', { i18n });
  const { width, height } = useWindowDimensions();
  const [visible, setVisible] = useState(
    () => Platform.OS !== 'web' && !shownThisLaunch
  );
  const [reduced, setReduced] = useState<boolean | null>(null);
  const [nativeBlue] = useState(installedNativeSplashIsBlue);
  const [first, setFirst] = useState<boolean | null>(peekFirstLaunchWelcome);
  const startedAt = useRef(0);
  const background = useRef(new Animated.Value(0)).current;
  const progress = useRef(new Animated.Value(0)).current;
  const opacity = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    if (!visible) return;
    let active = true;
    let begun = false;
    const begin = (value: boolean) => {
      if (!active || begun) return;
      begun = true;
      clearTimeout(fallback);
      setReduced(value);
    };
    const fallback = setTimeout(() => begin(false), 100);
    AccessibilityInfo.isReduceMotionEnabled()
      .then((value) => begin(Boolean(value)))
      .catch(() => begin(false));
    return () => {
      active = false;
      clearTimeout(fallback);
    };
  }, [visible]);

  useEffect(() => {
    if (!visible) return;
    const watchdog = setTimeout(() => {
      shownThisLaunch = true;
      setVisible(false);
    }, LAUNCH_SPLASH_WATCHDOG_MS);
    return () => clearTimeout(watchdog);
  }, [visible]);

  useEffect(() => {
    if (!visible || first !== null) return;
    let active = true;
    // Never hold the splash indefinitely if reading device storage stalls.
    const fallback = setTimeout(() => {
      if (active) setFirst((current) => current ?? false);
    }, 300);
    void loadFirstLaunchWelcome().then((value) => {
      clearTimeout(fallback);
      if (active) setFirst((current) => current ?? value);
    });
    return () => {
      active = false;
      clearTimeout(fallback);
    };
  }, [visible, first]);

  useEffect(() => {
    if (!visible || reduced !== false) return;
    // Installed builds with a light native splash still move quickly to blue.
    const animation = Animated.timing(background, {
      toValue: 1,
      duration: 300,
      easing: Easing.inOut(Easing.cubic),
      useNativeDriver: true,
    });
    animation.start();
    return () => animation.stop();
  }, [visible, reduced, background]);

  useEffect(() => {
    if (!visible || reduced !== false || first === null) return;
    if (!startedAt.current) startedAt.current = Date.now();
    const timing = launchSplashTiming({ signedIn, reduced: false, firstLaunch: first });
    const remaining = Math.max(0, timing.intro - (Date.now() - startedAt.current));
    let active = true;
    let animation: Animated.CompositeAnimation | undefined;
    progress.stopAnimation((current) => {
      if (!active) return;
      if (remaining === 0) {
        progress.setValue(1);
        return;
      }
      progress.setValue(current);
      animation = Animated.timing(progress, {
        toValue: 1,
        duration: remaining,
        easing: Easing.linear,
        useNativeDriver: true,
      });
      animation.start();
    });
    return () => {
      active = false;
      animation?.stop();
    };
  }, [visible, reduced, first, signedIn, progress]);

  useEffect(() => {
    if (!visible || !ready || reduced === null) return;
    if (!reduced && first === null) return;
    const timing = launchSplashTiming({
      signedIn,
      reduced,
      firstLaunch: Boolean(first),
    });
    const elapsed = Date.now() - startedAt.current;
    let exitAnimation: Animated.CompositeAnimation | undefined;
    let safety: ReturnType<typeof setTimeout> | undefined;

    const finish = () => {
      shownThisLaunch = true;
      setVisible(false);
    };
    const hold = setTimeout(() => {
      exitAnimation = Animated.timing(opacity, {
        toValue: 0,
        duration: timing.fade,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true,
      });
      exitAnimation.start(({ finished }) => {
        if (finished) finish();
      });
      safety = setTimeout(finish, timing.fade + 100);
    }, Math.max(0, timing.intro - elapsed));

    return () => {
      clearTimeout(hold);
      if (safety) clearTimeout(safety);
      exitAnimation?.stop();
    };
  }, [visible, ready, reduced, first, signedIn, opacity]);

  if (!visible) return null;

  const android = Platform.OS === 'android';
  const logoSize = android ? 200 : Math.min(width, height);
  const scale = reduced
    ? FINAL_LOGO_SCALE
    : nativeBlue
      ? progress.interpolate({
          // Start exactly where the blue native splash ended, then move gently.
          inputRange: [0, 0.15, 0.3, 0.5, 0.7, 0.85, 1],
          outputRange: [0.6, 0.608, 0.622, 0.63, 0.622, 0.608, FINAL_LOGO_SCALE],
        })
      : progress.interpolate({
        // A gradual settle that continues until the overlay starts to fade.
        inputRange: [0, 0.15, 0.3, 0.45, 0.6, 0.75, 0.9, 1],
        outputRange: [1, 0.93, 0.82, 0.725, 0.665, 0.63, 0.612, FINAL_LOGO_SCALE],
      });

  return (
    <Animated.View
      testID="launch-splash"
      accessibilityViewIsModal
      style={[
        styles.overlay,
        { backgroundColor: nativeBlue ? BRAND_BLUE : LEGACY_NATIVE_SPLASH_BACKGROUND },
        { opacity },
      ]}
    >
      <Animated.View
        pointerEvents="none"
        testID="launch-splash-brand-background"
        style={[styles.brandBackground, { opacity: reduced || nativeBlue ? 1 : background }]}
      />
      <Animated.View
        style={[
          android
            ? { width: logoSize, height: logoSize }
            : StyleSheet.absoluteFill,
          { transform: [{ scale }] },
        ]}
      >
        <Image
          source={
            typeof logoAsset === 'string' ? { uri: logoAsset } : logoAsset
          }
          style={styles.logo}
          resizeMode="contain"
          fadeDuration={0}
          accessibilityLabel="Rendasua"
          testID="launch-splash-logo"
        />
      </Animated.View>
      {ready && !signedIn ? (
        <View
          pointerEvents="none"
          style={[
            styles.taglineWrap,
            { top: Math.min(height / 2 + (logoSize * FINAL_LOGO_SCALE) / 2 + 28, height - 100) },
          ]}
        >
          <Animated.View
            style={{
              opacity: reduced
                ? 1
                : progress.interpolate({
                    inputRange: [0, 0.5, 0.8, 1],
                    outputRange: [0, 0, 1, 1],
                  }),
            }}
          >
            <Text style={styles.tagline} testID="launch-splash-tagline">
              {i18n.t('ftue.brandIntro.who.title', 'Your market, in one app.')}
            </Text>
          </Animated.View>
        </View>
      ) : null}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: LEGACY_NATIVE_SPLASH_BACKGROUND,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 10000,
    elevation: 10000,
  },
  brandBackground: { ...StyleSheet.absoluteFillObject, backgroundColor: BRAND_BLUE },
  logo: { width: '100%', height: '100%' },
  taglineWrap: {
    position: 'absolute',
    left: 24,
    right: 24,
    alignItems: 'center',
  },
  tagline: {
    color: '#FFFFFF',
    fontSize: 20,
    fontWeight: '600',
    textAlign: 'center',
  },
});
