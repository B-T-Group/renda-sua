import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import ReelsFeedScreen from '../shared/ReelsFeedScreen';
import { BusinessReelsFeedHeader } from '@/components/reels/BusinessReelsFeedHeader';
import { useTheme } from '@/contexts/ThemeContext';
import type { BusinessRootStackParamList } from '@/navigation/types';

export default function BusinessReelsScreen() {
  const navigation =
    useNavigation<NativeStackNavigationProp<BusinessRootStackParamList>>();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();

  return (
    <View style={styles.root}>
      <ReelsFeedScreen hideBack />
      <BusinessReelsFeedHeader
        showBack={navigation.canGoBack()}
        onBack={() => navigation.goBack()}
        onMyReels={() => navigation.navigate('BusinessMyReels')}
        onAddReel={() => navigation.navigate('BusinessAddReel')}
        topInset={insets.top}
        primaryColor={colors.primary.main}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
});
