import { memo, useContext, useEffect, useState, type ReactNode } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { NavigationContext } from '@react-navigation/native';
import { SystemBars } from 'react-native-edge-to-edge';
import { useTheme } from '../../contexts/ThemeContext';
import { Trail } from './Trail';

type Props = {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  contentStyle?: StyleProp<ViewStyle>;
  testID?: string;
};

/**
 * Sillage hero: the brand-blue band at the top of the business Home and Orders.
 * The bottom corners lean forward (small on the left, large on the right), and a faint
 * slipstream of trail lines runs behind the content. White text and controls sit on it.
 * While its screen is focused the status bar icons turn light.
 */
export const BrandHero = memo(function BrandHero({
  children,
  style,
  contentStyle,
  testID,
}: Props) {
  const { colors, spacing } = useTheme();
  const focused = useScreenFocused();

  return (
    <View
      testID={testID}
      style={[
        styles.wrap,
        {
          backgroundColor: colors.primary.main,
          borderBottomLeftRadius: 8,
          borderBottomRightRadius: 28,
          marginBottom: spacing.md,
          paddingBottom: spacing.md,
        },
        style,
      ]}
    >
      {focused ? <SystemBars style="light" /> : null}
      <View pointerEvents="none" style={styles.slipstream}>
        <Trail
          width={180}
          color={colors.primary.contrast}
          style={styles.trailLarge}
        />
        <Trail
          width={110}
          color={colors.primary.contrast}
          style={styles.trailSmall}
        />
      </View>
      <View style={[styles.content, contentStyle]}>{children}</View>
    </View>
  );
});

/** Focus of the enclosing screen; true when rendered outside a navigator (tests, previews). */
function useScreenFocused(): boolean {
  const navigation = useContext(NavigationContext);
  const [focused, setFocused] = useState(() => navigation?.isFocused() ?? true);
  useEffect(() => {
    if (!navigation) return undefined;
    setFocused(navigation.isFocused());
    const offFocus = navigation.addListener('focus', () => setFocused(true));
    const offBlur = navigation.addListener('blur', () => setFocused(false));
    return () => {
      offFocus();
      offBlur();
    };
  }, [navigation]);
  return focused;
}

const styles = StyleSheet.create({
  wrap: { overflow: 'hidden', position: 'relative' },
  slipstream: { ...StyleSheet.absoluteFillObject, opacity: 0.16 },
  trailLarge: {
    position: 'absolute',
    right: -24,
    top: 14,
    transform: [{ scaleY: 3 }, { rotate: '-8deg' }],
  },
  trailSmall: {
    position: 'absolute',
    right: 40,
    bottom: 10,
    transform: [{ scaleY: 2 }, { rotate: '-8deg' }],
  },
  content: { position: 'relative', zIndex: 1 },
});
