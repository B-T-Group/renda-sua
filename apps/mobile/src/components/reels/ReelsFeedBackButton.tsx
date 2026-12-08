import React from 'react';
import { StyleSheet } from 'react-native';
import { IconButton } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import {
  REELS_FEED_CHROME_ROW_HEIGHT,
  REELS_FEED_CHROME_TOP,
} from './reelsFeedChrome';

type Props = {
  onPress: () => void;
  topInset: number;
};

/**
 * Top-left Back control for the full-screen reels feed. 44pt target, sits
 * under the safe-area top inset, white arrow on a translucent dark circle so
 * it stays visible over bright video. Shopper reels put mute top-right, so the
 * two never overlap.
 */
export function ReelsFeedBackButton({ onPress, topInset }: Props) {
  const { t } = useTranslation();
  return (
    <IconButton
      testID="reels-feed-back"
      icon="arrow-left"
      iconColor="#fff"
      containerColor="rgba(0,0,0,0.45)"
      size={22}
      style={[styles.backBtn, { top: topInset + REELS_FEED_CHROME_TOP }]}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={t('reels.back', 'Back')}
    />
  );
}

const styles = StyleSheet.create({
  backBtn: {
    position: 'absolute',
    left: 4,
    zIndex: 20,
    elevation: 20,
    margin: 0,
    width: REELS_FEED_CHROME_ROW_HEIGHT,
    height: REELS_FEED_CHROME_ROW_HEIGHT,
  },
});
