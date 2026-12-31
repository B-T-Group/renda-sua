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
import { launchSplashTiming } from '../../utils/launchSplashTiming';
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
  const startedAt = useRef(0);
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
      startedAt.current = Date.now();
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
    if (!visible || reduced !== false) return;
    const animation = Animated.timing(progress, {
      toValue: 1,
      duration: 300,
      easing: Easing.inOut(Easing.cubic),
      useNativeDriver: true,
    });
    animation.start();
    return () => animation.stop();
  }, [visible, reduced, progress]);

  useEffect(() => {
    if (!visible || !ready || reduced === null) return;
    const timing = launchSplashTiming({ signedIn, reduced });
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
  }, [visible, ready, reduced, signedIn, opacity]);

  if (!visible) return null;

  const android = Platform.OS === 'android';
  const logoSize = android ? 200 : Math.min(width, height);
  const scale = reduced || nativeBlue
    ? FINAL_LOGO_SCALE
    : progress.interpolate({
        inputRange: [0, 1],
        outputRange: [1, FINAL_LOGO_SCALE],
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
        style={[styles.brandBackground, { opacity: reduced || nativeBlue ? 1 : progress }]}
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
          <Animated.View style={{ opacity: reduced ? 1 : progress }}>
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
