import React, { useRef, useState } from 'react';
import { Image, PanResponder, StyleSheet, View } from 'react-native';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { Text } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../../contexts/ThemeContext';

export interface BeforeAfterSliderProps {
  beforeUri: string;
  afterUri: string;
  height?: number;
  /** Start position of the divider, 0..1 (captures only). */
  initialPosition?: number;
}

/** Drag the divider to compare the original and the cleaned photo in place. */
export function BeforeAfterSlider({
  beforeUri,
  afterUri,
  height = 320,
  initialPosition = 0.5,
}: BeforeAfterSliderProps) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const [width, setWidth] = useState(0);
  const [pos, setPos] = useState(initialPosition);
  const widthRef = useRef(0);
  const startRef = useRef(initialPosition);
  const posRef = useRef(initialPosition);
  posRef.current = pos;

  const pan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderGrant: () => {
        startRef.current = posRef.current;
      },
      onPanResponderMove: (_e, g) => {
        const w = widthRef.current || 1;
        setPos(Math.min(1, Math.max(0, startRef.current + g.dx / w)));
      },
    })
  ).current;

  const split = width * pos;
  return (
    <View
      style={[styles.root, { height, borderColor: colors.divider }]}
      onLayout={(e) => {
        widthRef.current = e.nativeEvent.layout.width;
        setWidth(e.nativeEvent.layout.width);
      }}
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={t(
        'business.reviewQueue.photo.compareA11y',
        'Compare before and after'
      )}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={(e) =>
        setPos((p) =>
          Math.min(
            1,
            Math.max(
              0,
              p + (e.nativeEvent.actionName === 'increment' ? 0.25 : -0.25)
            )
          )
        )
      }
      {...pan.panHandlers}
    >
      <Image
        source={{ uri: afterUri }}
        style={[StyleSheet.absoluteFill, styles.img]}
        resizeMode="cover"
      />
      <View style={[styles.beforeClip, { width: split }]}>
        <Image
          source={{ uri: beforeUri }}
          style={[styles.img, { width, height }]}
          resizeMode="cover"
        />
      </View>
      <View style={[styles.divider, { left: split - 1.5 }]}>
        <View style={styles.handle}>
          <MaterialCommunityIcons
            name="arrow-left-right"
            size={18}
            color={colors.primary.main}
          />
        </View>
      </View>
      <Text style={[styles.label, styles.labelLeft]}>
        {t('business.reviewQueue.photo.before', 'Before')}
      </Text>
      <Text
        style={[
          styles.label,
          styles.labelRight,
          { backgroundColor: colors.primary.main },
        ]}
      >
        {t('business.reviewQueue.photo.after', 'After')}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    width: '100%',
    overflow: 'hidden',
    borderRadius: 22,
    borderTopRightRadius: 8,
    borderBottomLeftRadius: 8,
    borderWidth: 1,
    backgroundColor: '#EEEAE3',
  },
  img: { backgroundColor: '#EEEAE3' },
  beforeClip: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    overflow: 'hidden',
  },
  divider: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: 3,
    backgroundColor: '#fff',
  },
  handle: {
    position: 'absolute',
    top: '50%',
    left: -16,
    marginTop: -17,
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 3,
    shadowColor: '#000',
    shadowOpacity: 0.3,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 1 },
  },
  label: {
    position: 'absolute',
    bottom: 10,
    color: '#fff',
    fontSize: 12,
    fontWeight: '600',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    overflow: 'hidden',
  },
  labelLeft: { left: 10, backgroundColor: 'rgba(15,23,42,0.72)' },
  labelRight: { right: 10 },
});
