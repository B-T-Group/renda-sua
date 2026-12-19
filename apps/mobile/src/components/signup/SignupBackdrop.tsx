import React from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Circle, G, Path, Rect } from 'react-native-svg';
import { lightColors as brand } from '../../theme/colors';

const NAVY = brand.secondary.main;
const BLUE = brand.primary.main;
const BLUE_LIGHT = brand.primary.light;
const GOLD = brand.accent.main;
const TEAL = brand.success.main;
const SKY = brand.primaryTint;

/**
 * Decorative Rendasua vector motifs behind the signup card: soft colour
 * blobs, dashed delivery-route arcs, and small package / pin silhouettes
 * kept to the edges so they never compete with the form. Pure JS + the
 * already-installed react-native-svg, so it ships over the air.
 */
export function SignupBackdrop() {
  return (
    <View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={StyleSheet.absoluteFill}
    >
      <Svg
        width="100%"
        height="100%"
        viewBox="0 0 390 844"
        preserveAspectRatio="xMidYMid slice"
      >
        <Circle cx="-10" cy="110" r="130" fill={SKY} opacity={0.9} />
        <Circle cx="380" cy="760" r="170" fill={brand.accent.tint} opacity={0.7} />
        <Circle cx="370" cy="90" r="70" fill={brand.successTint} opacity={0.6} />

        <Path
          d="M-20 250 C 90 170, 230 330, 420 190"
          fill="none"
          stroke={BLUE}
          strokeOpacity={0.22}
          strokeWidth={3}
          strokeDasharray="2 12"
          strokeLinecap="round"
        />
        <Path
          d="M-30 640 C 110 560, 250 720, 420 600"
          fill="none"
          stroke={NAVY}
          strokeOpacity={0.18}
          strokeWidth={3}
          strokeDasharray="2 12"
          strokeLinecap="round"
        />

        <G transform="translate(326 128)" opacity={0.55}>
          <Path
            d="M18 0C8 0 0 8 0 18c0 13 18 30 18 30s18-17 18-30C36 8 28 0 18 0z"
            fill={BLUE}
          />
          <Circle cx="18" cy="18" r="7" fill="#FFFFFF" />
        </G>

        <G transform="translate(26 196)" opacity={0.5}>
          <Rect x="0" y="8" width="44" height="36" rx="4" fill={GOLD} />
          <Rect x="0" y="8" width="44" height="12" rx="3" fill={'#C9930A'} opacity={0.55} />
          <Rect x="18" y="8" width="8" height="36" fill="#FFFFFF" opacity={0.7} />
        </G>

        <G transform="translate(22 690)" opacity={0.45}>
          <Rect x="4" y="20" width="52" height="34" rx="3" fill={BLUE_LIGHT} />
          <Path d="M0 20 L8 4 H52 L60 20 Z" fill={NAVY} />
          <Rect x="22" y="32" width="16" height="22" rx="2" fill="#FFFFFF" opacity={0.8} />
        </G>

        <G transform="translate(318 676)" opacity={0.5}>
          <Path d="M0 22 L52 0 L38 46 L26 30 Z" fill={TEAL} />
          <Path d="M26 30 L52 0 L30 34 Z" fill={brand.success.dark} />
        </G>

        <G fill={GOLD} opacity={0.8}>
          <Path d="M70 560 l3 8 8 3 -8 3 -3 8 -3 -8 -8 -3 8 -3z" />
          <Path d="M330 300 l2.5 6.5 6.5 2.5 -6.5 2.5 -2.5 6.5 -2.5 -6.5 -6.5 -2.5 6.5 -2.5z" />
        </G>
        <G fill={BLUE} opacity={0.35}>
          <Circle cx="300" cy="560" r="4" />
          <Circle cx="92" cy="330" r="3.5" />
          <Circle cx="200" cy="790" r="4" />
        </G>
      </Svg>
    </View>
  );
}

export default SignupBackdrop;
