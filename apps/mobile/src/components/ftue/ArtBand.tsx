import React, { useState } from 'react';
import { StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import { Text } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import { brandFaceStyle } from '@/theme/fonts';
import { ParallaxLayer } from './FtuePager';
import { P } from './moments/primitives';

/** Design height of a moment (card + chips); taller bands centre it, shorter ones scale it down. */
const MOMENT_H = 236;

/**
 * Blue top half of an intro slide: two dashed gold orbits, an "Example" tag so the sample data
 * reads as illustrative, and the moment itself on a parallax layer, scaled to fit short phones.
 */
export function ArtBand({
  height,
  topInset,
  example = true,
  designHeight = MOMENT_H,
  children,
}: {
  height: number;
  /** Space reserved for the status bar and top bar. */
  topInset: number;
  example?: boolean;
  designHeight?: number;
  children: React.ReactNode;
}) {
  const { t } = useTranslation();
  const [w, setW] = useState(0);
  const avail = Math.max(1, height - topInset - 40);
  const scale = Math.min(1, avail / designHeight);
  return (
    <View
      style={[styles.band, { height }]}
      onLayout={(e: LayoutChangeEvent) => setW(e.nativeEvent.layout.width)}
    >
      <View style={[styles.orbit, styles.orbitA]} />
      <View style={[styles.orbit, styles.orbitB]} />
      {example ? (
        <View style={[styles.example, { top: topInset + 2 }]}>
          <Text style={styles.exampleText}>{t('roleIntro.moment.example', 'Example')}</Text>
        </View>
      ) : null}
      <View style={[styles.stage, { paddingTop: topInset + 8, paddingBottom: 36 }]}>
        <View style={{ width: w || undefined, alignItems: 'center', transform: [{ scale }] }}>
          <ParallaxLayer depth={0.28} style={styles.layer}>
            {children}
          </ParallaxLayer>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  band: { backgroundColor: P.blue, overflow: 'hidden' },
  orbit: { position: 'absolute', borderRadius: 999, borderWidth: 2, borderStyle: 'dashed', borderColor: 'rgba(245,185,30,0.45)' },
  orbitA: { width: 420, height: 420, left: -170, top: -250, opacity: 0.55 },
  orbitB: { width: 300, height: 300, right: -150, bottom: -190, opacity: 0.4 },
  example: {
    position: 'absolute',
    left: 16,
    zIndex: 2,
    paddingHorizontal: 8,
    paddingVertical: 3,
    backgroundColor: 'rgba(255,255,255,0.16)',
    borderTopLeftRadius: 9,
    borderTopRightRadius: 4,
    borderBottomRightRadius: 9,
    borderBottomLeftRadius: 4,
  },
  exampleText: { color: '#FFFFFF', fontSize: 11.5, letterSpacing: 0.3, ...brandFaceStyle(600) },
  layer: { alignSelf: 'stretch', alignItems: 'center' },
  stage: { flex: 1, alignItems: 'center', justifyContent: 'center' },
});
