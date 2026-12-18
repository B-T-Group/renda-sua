import { useCallback, useEffect } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { observer } from 'mobx-react-lite';
import { useStore } from '../../stores/RootStore';
import { HomeLaneHeader } from '../../components/client/HomeLaneHeader';
import { StoreQrScanButton } from '../../components/client/StoreQrScanButton';
import { isCameraAvailable } from '../../utils/safeCamera';
import { LaneTitleRow } from '../../components/client/LaneTitleRow';
import { laneTitle } from '../../components/client/laneTitle';
import type { HomeLane } from '../../components/client/HomeLaneSwitcher';
import { useTheme } from '../../contexts/ThemeContext';
import type { GuestTabParamList } from '../../navigation/types';
import { segmentFromLane } from '../../utils/homeLaneSegment';
import {
  homeLaneAccountKey,
  rememberHomeLane,
  resolveHomeLane,
  useRememberedHomeLane,
} from '../../utils/homeLaneMemory';
import GuestBrowseScreen from './GuestBrowseScreen';
import GuestRentalsScreen from './GuestRentalsScreen';

function LaneContent({ lane }: { lane: HomeLane }) {
  if (lane === 'rentals') return <GuestRentalsScreen />;
  return (
    <GuestBrowseScreen
      key={lane}
      foodOnly={lane === 'food'}
      exportOnly={lane === 'exports'}
    />
  );
}

/** Guest Home: shared market selector + lane menu above the active lane's content. */
export default observer(function GuestHomeScreen() {
  const { t } = useTranslation();
  const { colors, spacing } = useTheme();
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<BottomTabNavigationProp<GuestTabParamList, 'GuestHome'>>();
  const route = useRoute<RouteProp<GuestTabParamList, 'GuestHome'>>();
  const { auth } = useStore();
  // Explicit route param wins; otherwise the lane this account last used; otherwise Shop.
  const laneAccountKey = homeLaneAccountKey(auth.isAuthenticated, auth.user?.id);
  const rememberedLane = useRememberedHomeLane(laneAccountKey);
  const explicitSegment = route.params?.segment;
  const lane = resolveHomeLane(explicitSegment, rememberedLane);
  useEffect(() => {
    if (explicitSegment) rememberHomeLane(laneAccountKey, lane);
  }, [explicitSegment, lane, laneAccountKey]);

  const onLaneChange = useCallback(
    (next: HomeLane) => {
      rememberHomeLane(laneAccountKey, next);
      navigation.setParams({ segment: segmentFromLane(next) });
    },
    [navigation, laneAccountKey]
  );

  return (
    <View style={{ flex: 1, paddingTop: insets.top, backgroundColor: colors.pageBackground }}>
      <HomeLaneHeader value={lane} onChange={onLaneChange} besideMarket={isCameraAvailable() ? <StoreQrScanButton /> : undefined} />
      {lane === 'rentals' || lane === 'shop' ? null : (
        <View style={{ paddingHorizontal: spacing.md, paddingTop: spacing.sm }} testID="guest-lane-title">
          <LaneTitleRow title={laneTitle(t, lane)} bottomGap={0} />
        </View>
      )}
      <View style={{ flex: 1 }}>
        <LaneContent lane={lane} />
      </View>
    </View>
  );
});
