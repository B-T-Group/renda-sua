import React, { useMemo } from 'react';
import { View } from 'react-native';
import Svg, { Path, Rect } from 'react-native-svg';
import { qrMatrix, qrPath } from '../../../utils/storeQr';

type Props = {
  value: string;
  size: number;
  color?: string;
  /** Quiet zone in modules; the card's white tile already gives some room. */
  margin?: number;
  accessibilityLabel?: string;
  testID?: string;
};

/** QR code drawn with react-native-svg (already in the binary): pure JS, OTA-safe. */
export function StoreQrCode({ value, size, color = '#0F172A', margin = 0, accessibilityLabel, testID }: Props) {
  const { d, n } = useMemo(() => {
    const m = qrMatrix(value);
    return { d: qrPath(m, margin), n: m.length + margin * 2 };
  }, [value, margin]);
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={accessibilityLabel} testID={testID}>
      <Svg width={size} height={size} viewBox={`0 0 ${n} ${n}`} shapeRendering="crispEdges">
        <Rect x={0} y={0} width={n} height={n} fill="#FFFFFF" />
        <Path d={d} fill={color} />
      </Svg>
    </View>
  );
}
