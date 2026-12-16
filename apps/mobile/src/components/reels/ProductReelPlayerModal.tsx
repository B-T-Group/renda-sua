import { useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { IconButton, Text } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppModal } from '../common/AppModal';
import { ReelPlayer } from './ReelPlayer';
import { recordReelView, type ProductReel } from '../../services/reelsApi';
import {
  getReelSessionMuted,
  setReelSessionMuted,
} from '../../utils/reelSessionMute';

interface Props {
  reel: ProductReel;
  productName: string;
  visible: boolean;
  onClose: () => void;
}

function newSessionId(): string {
  return `pdp-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

/** Full-screen reel from a product page; reuses the Reels tab player. */
export function ProductReelPlayerModal({
  reel,
  productName,
  visible,
  onClose,
}: Props) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const [muted, setMuted] = useState(getReelSessionMuted);
  const startedAtRef = useRef(0);
  const sessionRef = useRef(newSessionId());

  useEffect(() => {
    if (visible) startedAtRef.current = Date.now();
  }, [visible]);

  const close = useCallback(() => {
    const watched = Date.now() - startedAtRef.current;
    void recordReelView(reel.id, watched, sessionRef.current);
    onClose();
  }, [onClose, reel.id]);

  const toggleMute = useCallback(() => {
    setMuted((prev) => {
      setReelSessionMuted(!prev);
      return !prev;
    });
  }, []);

  return (
    <AppModal
      visible={visible}
      animationType="fade"
      presentationStyle="fullScreen"
      onRequestClose={close}
    >
      <View style={styles.root}>
        {visible ? (
          <ReelPlayer
            uri={reel.video_url}
            posterUri={reel.thumbnail_url}
            active={visible}
            muted={muted}
          />
        ) : null}
        <View style={[styles.topBar, { top: insets.top + 4 }]}>
          <IconButton
            icon="close"
            iconColor="#fff"
            containerColor="rgba(0,0,0,0.45)"
            onPress={close}
            accessibilityLabel={t('reels.closeProductReel', 'Close reel')}
          />
          <IconButton
            icon={muted ? 'volume-off' : 'volume-high'}
            iconColor="#fff"
            containerColor="rgba(0,0,0,0.45)"
            onPress={toggleMute}
            accessibilityLabel={
              muted ? t('reels.unmute', 'Unmute') : t('reels.mute', 'Mute')
            }
          />
        </View>
        <View
          pointerEvents="none"
          style={[styles.caption, { bottom: insets.bottom + 24 }]}
        >
          <Text style={styles.name} numberOfLines={2}>
            {productName}
          </Text>
          {reel.caption ? (
            <Text style={styles.captionText} numberOfLines={3}>
              {reel.caption}
            </Text>
          ) : null}
        </View>
      </View>
    </AppModal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#000' },
  topBar: {
    position: 'absolute',
    left: 4,
    right: 4,
    flexDirection: 'row',
    justifyContent: 'space-between',
    zIndex: 20,
  },
  caption: {
    position: 'absolute',
    left: 16,
    right: 16,
    padding: 12,
    borderRadius: 12,
    backgroundColor: 'rgba(0,0,0,0.5)',
  },
  name: { color: '#fff', fontSize: 18, fontWeight: '700' },
  captionText: { color: '#e5e5e5', fontSize: 14, marginTop: 4 },
});
