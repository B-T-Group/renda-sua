import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Button } from 'react-native-paper';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import ReelsFeedScreen from '../shared/ReelsFeedScreen';
import { useTheme } from '@/contexts/ThemeContext';
import type { BusinessRootStackParamList } from '@/navigation/types';

export default function BusinessReelsScreen() {
  const { t } = useTranslation();
  const navigation =
    useNavigation<NativeStackNavigationProp<BusinessRootStackParamList>>();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();

  return (
    <View style={styles.root}>
      <ReelsFeedScreen />
      <View
        style={[
          styles.topBar,
          {
            top: insets.top + 4,
            backgroundColor: 'rgba(0,0,0,0.45)',
            borderColor: 'rgba(255,255,255,0.12)',
          },
        ]}
      >
        <Button
          mode="text"
          compact
          textColor="#fff"
          icon="playlist-play"
          onPress={() => navigation.navigate('BusinessMyReels')}
          accessibilityLabel={t('business.reels.myReels', 'My reels')}
        >
          {t('business.reels.myReels', 'My reels')}
        </Button>
        <Button
          mode="contained"
          compact
          icon="plus"
          buttonColor={colors.primary.main}
          textColor="#fff"
          onPress={() => navigation.navigate('BusinessAddReel')}
          accessibilityLabel={t('business.reels.addFab', 'Add reel')}
        >
          {t('business.reels.addFab', 'Add reel')}
        </Button>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  topBar: {
    position: 'absolute',
    left: 12,
    right: 12,
    zIndex: 30,
    elevation: 30,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
});
