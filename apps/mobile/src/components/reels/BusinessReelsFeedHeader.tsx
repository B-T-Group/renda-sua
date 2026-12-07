import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Button, IconButton } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import {
  REELS_FEED_CHROME_ROW_HEIGHT,
  REELS_FEED_CHROME_TOP,
} from './reelsFeedChrome';

type Props = {
  showBack: boolean;
  onBack: () => void;
  onMyReels: () => void;
  onAddReel: () => void;
  topInset: number;
  primaryColor: string;
};

/**
 * Top chrome for the merchant reels feed: optional back button beside the
 * "My reels" / "Add reel" pill, which takes the remaining width (flex: 1).
 */
export function BusinessReelsFeedHeader({
  showBack,
  onBack,
  onMyReels,
  onAddReel,
  topInset,
  primaryColor,
}: Props) {
  const { t } = useTranslation();

  return (
    <View
      testID="business-reels-feed-header"
      style={[styles.row, { top: topInset + REELS_FEED_CHROME_TOP }]}
      pointerEvents="box-none"
    >
      {showBack ? (
        <IconButton
          testID="business-reels-feed-back"
          icon="arrow-left"
          iconColor="#fff"
          containerColor="rgba(0,0,0,0.45)"
          size={22}
          onPress={onBack}
          accessibilityRole="button"
          accessibilityLabel={t('reels.back', 'Back')}
          style={styles.backBtn}
        />
      ) : null}
      <View testID="business-reels-feed-bar" style={styles.bar}>
        <Button
          mode="text"
          compact
          textColor="#fff"
          icon="playlist-play"
          onPress={onMyReels}
          accessibilityLabel={t('business.reels.myReels', 'My reels')}
          style={styles.barBtn}
          contentStyle={styles.barBtnContent}
          labelStyle={styles.barLabel}
        >
          {t('business.reels.myReels', 'My reels')}
        </Button>
        <Button
          mode="contained"
          compact
          icon="plus"
          buttonColor={primaryColor}
          textColor="#fff"
          onPress={onAddReel}
          accessibilityLabel={t('business.reels.addFab', 'Add reel')}
          style={styles.addBtn}
          contentStyle={styles.barBtnContent}
          labelStyle={styles.barLabel}
        >
          {t('business.reels.addFab', 'Add reel')}
        </Button>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    position: 'absolute',
    left: 8,
    right: 8,
    zIndex: 30,
    elevation: 30,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  backBtn: {
    margin: 0,
    width: REELS_FEED_CHROME_ROW_HEIGHT,
    height: REELS_FEED_CHROME_ROW_HEIGHT,
  },
  bar: {
    flex: 1,
    minWidth: 0,
    minHeight: REELS_FEED_CHROME_ROW_HEIGHT,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.12)',
    backgroundColor: 'rgba(0,0,0,0.45)',
    paddingHorizontal: 6,
  },
  barBtn: {
    flexShrink: 0,
    margin: 0,
  },
  addBtn: {
    flexShrink: 1,
    minWidth: 0,
    margin: 0,
    borderRadius: 999,
  },
  barBtnContent: {
    minHeight: REELS_FEED_CHROME_ROW_HEIGHT,
    justifyContent: 'center',
  },
  barLabel: {
    fontSize: 13,
    marginVertical: 0,
  },
});
