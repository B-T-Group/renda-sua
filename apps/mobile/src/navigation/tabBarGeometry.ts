import React, {
  useCallback,
  type ReactNode,
} from 'react';
import type {
  BottomTabBarButtonProps,
  BottomTabNavigationOptions,
} from '@react-navigation/bottom-tabs';
import { PlatformPressable } from '@react-navigation/elements';
import { Platform, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useClientFlags } from '../contexts/ClientFlagsContext';
import { useTheme } from '../contexts/ThemeContext';
import {
  DOCKED_ICON_HIT,
  DOCKED_TAB_BAR_CONTENT_HEIGHT,
  DOCKED_TOP_PADDING,
  dockedTabBarBottomPadding,
  tabBarGeometry,
  type TabBarGeometryBase,
} from './tabBarDockedMetrics';

export {
  DOCKED_MIN_BOTTOM_PADDING,
  DOCKED_TAB_BAR_CONTENT_HEIGHT,
  dockedTabBarBottomPadding,
  dockedTabBarHeight,
  tabBarGeometry,
  tabBarHideDistance,
} from './tabBarDockedMetrics';

type TabBarOptions = {
  showShadow?: boolean;
  simpleLegacyLabels?: boolean;
  /** When true, tab bar is positioned by FloatingAnimatedTabBar (no absolute self-position). */
  floatingHosted?: boolean;
};

type AppTheme = ReturnType<typeof useTheme>;

export type TabBarGeometry = TabBarGeometryBase & {
  floatingNavEnabled: boolean;
};

export function useTabBarGeometry(): TabBarGeometry {
  const insets = useSafeAreaInsets();
  const { flags } = useClientFlags();
  const floatingNavEnabled = flags.floating_nav_enabled;
  return {
    ...tabBarGeometry(insets.bottom || 0, floatingNavEnabled),
    floatingNavEnabled,
  };
}

/** Zero insets when the docked bar is on — the bar applies its own bottom safe-area padding. */
export function useFloatingTabBarSafeAreaInsets():
  | { top: number; right: number; bottom: number; left: number }
  | undefined {
  const { floatingNavEnabled } = useTabBarGeometry();
  if (!floatingNavEnabled) return undefined;
  return { top: 0, right: 0, bottom: 0, left: 0 };
}

function tabBarShadowStyle(showShadow: boolean, floating: boolean, reels: boolean) {
  if (!showShadow) {
    return { elevation: 0 };
  }
  if (floating) {
    return {
      elevation: reels ? 10 : 16,
      shadowColor: '#000',
      shadowOffset: { width: 0, height: 4 },
      shadowOpacity: reels ? 0.35 : 0.14,
      shadowRadius: reels ? 10 : 12,
    };
  }
  return {
    elevation: 8,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -2 },
    shadowOpacity: 0.08,
    shadowRadius: 8,
  };
}

export function createFloatingTabBarStyle(args: {
  theme: AppTheme;
  geometry: TabBarGeometry;
  showShadow: boolean;
  floatingHosted: boolean;
}) {
  const { theme, geometry, showShadow, floatingHosted } = args;
  const chrome = floatingTabBarChrome(theme, showShadow);

  const dockedLayout = {
    height: geometry.tabBarHeight,
    paddingTop: DOCKED_TOP_PADDING,
    paddingBottom: dockedTabBarBottomPadding(geometry.bottomInset),
    paddingHorizontal: 0,
  };

  if (floatingHosted) {
    // Chrome lives on FloatingAnimatedTabBar host — keep RN tab bar invisible.
    return {
      ...dockedLayout,
      backgroundColor: 'transparent',
      borderWidth: 0,
      borderTopWidth: 0,
      borderRadius: 0,
      elevation: 0,
      shadowOpacity: 0,
      shadowRadius: 0,
      position: 'relative' as const,
    };
  }

  return {
    ...dockedLayout,
    ...chrome,
    position: 'absolute' as const,
    left: 0,
    right: 0,
    bottom: 0,
  };
}

/** Docked bar chrome: solid surface, square corners, hairline top divider, subtle upward shadow. */
export function floatingTabBarChrome(theme: AppTheme, showShadow = true) {
  return {
    backgroundColor: theme.colors.pageBackground,
    borderWidth: 0,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: theme.colors.divider,
    borderRadius: 0,
    ...tabBarShadowStyle(showShadow, false, false),
  };
}

function createLegacyTabBarStyle(theme: AppTheme, geometry: TabBarGeometry, showShadow: boolean) {
  const verticalPadding = Platform.OS === 'ios' ? 20 : 10;
  return {
    position: 'absolute' as const,
    left: 0,
    right: 0,
    bottom: 0,
    height: geometry.tabBarHeight,
    backgroundColor: theme.colors.pageBackground,
    borderTopWidth: 1,
    borderTopColor: theme.colors.divider,
    borderRadius: 0,
    paddingBottom: geometry.bottomInset + verticalPadding,
    paddingTop: 8,
    ...tabBarShadowStyle(showShadow, false, false),
  };
}

function FloatingTabBarButton(props: BottomTabBarButtonProps) {
  return React.createElement(PlatformPressable, {
    ...props,
    style: [
      props.style,
      {
        flex: 1,
        height: DOCKED_TAB_BAR_CONTENT_HEIGHT - DOCKED_TOP_PADDING,
        justifyContent: 'flex-start',
        alignItems: 'center',
        paddingTop: 0,
        paddingBottom: 0,
        paddingVertical: 0,
        paddingHorizontal: 0,
      },
    ],
  });
}

export function useTabBarScreenOptions(
  options: TabBarOptions = {}
): (props: { route: { name: string } }) => BottomTabNavigationOptions {
  const theme = useTheme();
  const geometry = useTabBarGeometry();
  const floatingHosted = Boolean(options.floatingHosted && geometry.floatingNavEnabled);
  const showShadow = options.showShadow !== false;

  return useCallback(
    ({ route }) => {
      void route;

      if (!geometry.floatingNavEnabled) {
        return {
          headerShown: false,
          tabBarActiveTintColor: theme.colors.primary.main,
          tabBarInactiveTintColor: theme.colors.text.secondary,
          tabBarShowLabel: true,
          tabBarStyle: createLegacyTabBarStyle(theme, geometry, showShadow),
          tabBarLabelStyle: options.simpleLegacyLabels
            ? theme.typography.caption
            : {
                ...theme.typography.caption,
                fontSize: 11,
                fontWeight: '600',
              },
          tabBarItemStyle: options.simpleLegacyLabels ? undefined : { paddingTop: 4 },
        };
      }

      return {
        headerShown: false,
        tabBarActiveTintColor: theme.colors.primary.main,
        tabBarInactiveTintColor: theme.colors.text.secondary,
        // Docked bar shows labels (full width gives French labels room).
        tabBarShowLabel: true,
        tabBarAllowFontScaling: false,
        // Force BottomTabBar's default `colors.card` fill off — chrome is on the host.
        tabBarBackground: floatingHosted
          ? () => React.createElement(View, { pointerEvents: 'none' })
          : undefined,
        tabBarStyle: createFloatingTabBarStyle({
          theme,
          geometry,
          showShadow,
          floatingHosted,
        }),
        tabBarLabelStyle: {
          ...theme.typography.caption,
          fontSize: 10,
          lineHeight: 13,
          fontWeight: '600',
          marginTop: 2,
          marginHorizontal: 1,
        },
        tabBarItemStyle: {
          paddingTop: 0,
          paddingBottom: 0,
          paddingHorizontal: 0,
          justifyContent: 'flex-start',
        },
        tabBarIconStyle: {
          width: DOCKED_ICON_HIT,
          height: DOCKED_ICON_HIT,
        },
        tabBarButton: FloatingTabBarButton,
      };
    },
    [
      floatingHosted,
      geometry,
      options.simpleLegacyLabels,
      showShadow,
      theme,
    ]
  );
}

export function TabBarIconContent({
  focused,
  label: _label,
  children,
}: {
  focused: boolean;
  label: string;
  children: ReactNode;
}) {
  const { flags } = useClientFlags();
  const theme = useTheme();
  const floating = flags.floating_nav_enabled;

  if (!floating) {
    return React.createElement(
      View,
      { style: { alignItems: 'center', justifyContent: 'center' } },
      children
    );
  }

  const focusBg = `${theme.colors.primary.main}1A`;

  return React.createElement(
    View,
    {
      style: {
        alignItems: 'center',
        justifyContent: 'center',
        width: DOCKED_ICON_HIT + 16,
        height: DOCKED_ICON_HIT,
        borderRadius: DOCKED_ICON_HIT / 2,
        backgroundColor: focused ? focusBg : 'transparent',
      },
      accessibilityElementsHidden: true,
      importantForAccessibility: 'no-hide-descendants' as const,
    },
    children
  );
}
