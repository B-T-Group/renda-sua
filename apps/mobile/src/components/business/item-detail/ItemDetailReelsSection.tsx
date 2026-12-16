import React, { useCallback, useState } from 'react';
import {
  Image,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  ActivityIndicator,
  Button,
  IconButton,
  Switch,
  Text,
} from 'react-native-paper';
import { ConfirmActionDialog } from '@/components/dialogs/ConfirmActionDialog';
import { ReelPlayer } from '@/components/reels/ReelPlayer';
import { StatusPill } from '@/components/common/StatusPill';
import { useTheme } from '@/contexts/ThemeContext';
import { useMerchantReels } from '@/hooks/business/useMerchantReels';
import type { BusinessRootStackParamList } from '@/navigation/types';
import type { MerchantReel } from '@/services/merchantReelsApi';

type Props = {
  subjectType?: 'item' | 'rental';
  itemId: string;
  onMessage?: (message: string) => void;
};

export function ItemDetailReelsSection({
  subjectType = 'item',
  itemId,
  onMessage,
}: Props) {
  const { t } = useTranslation();
  const { colors, spacing, typography, borderRadius } = useTheme();
  const insets = useSafeAreaInsets();
  const navigation =
    useNavigation<NativeStackNavigationProp<BusinessRootStackParamList>>();
  const { reels, loading, mutatingId, load, setActive } = useMerchantReels({
    subjectType,
    subjectId: itemId,
  });
  const [hideTarget, setHideTarget] = useState<MerchantReel | null>(null);
  const [playTarget, setPlayTarget] = useState<MerchantReel | null>(null);

  useFocusEffect(
    useCallback(() => {
      void load('initial');
    }, [load])
  );

  const onToggle = useCallback(
    async (reel: MerchantReel, next: boolean) => {
      if (!next) {
        setHideTarget(reel);
        return;
      }
      try {
        await setActive(reel.id, true);
        onMessage?.(
          t('business.reels.mine.shown', 'Reel is visible in Reels again')
        );
      } catch (err: unknown) {
        onMessage?.(
          err instanceof Error
            ? err.message
            : t(
                'business.reels.mine.activeError',
                'Could not update reel visibility'
              )
        );
      }
    },
    [onMessage, setActive, t]
  );

  const confirmHide = useCallback(async () => {
    if (!hideTarget) return;
    const id = hideTarget.id;
    setHideTarget(null);
    try {
      await setActive(id, false);
      onMessage?.(t('business.reels.mine.hidden', 'Reel hidden from Reels'));
    } catch (err: unknown) {
      onMessage?.(
        err instanceof Error
          ? err.message
          : t(
              'business.reels.mine.activeError',
              'Could not update reel visibility'
            )
      );
    }
  }, [hideTarget, onMessage, setActive, t]);

  const titleKey =
    subjectType === 'rental'
      ? 'business.reels.itemDetail.rentalTitle'
      : 'business.reels.itemDetail.title';
  const titleDefault =
    subjectType === 'rental' ? 'Rental reels' : 'Product reels';

  return (
    <View style={[styles.section, { marginTop: spacing.lg }]}>
      <View style={styles.header}>
        <Text
          style={[typography.subtitle1, { color: colors.text.primary, flex: 1 }]}
        >
          {t(titleKey, titleDefault)}
        </Text>
        <Button
          mode="outlined"
          compact
          icon="plus"
          onPress={() =>
            navigation.navigate('BusinessAddReel', {
              subjectType,
              subjectId: itemId,
            })
          }
        >
          {t('business.reels.itemDetail.create', 'Create')}
        </Button>
      </View>

      {loading ? (
        <ActivityIndicator style={{ marginTop: spacing.md }} />
      ) : reels.length === 0 ? (
        <View
          style={[
            styles.empty,
            {
              borderColor: colors.divider,
              backgroundColor: colors.surface,
              borderRadius: borderRadius.md,
              padding: spacing.md,
            },
          ]}
        >
          <Text style={[typography.body2, { color: colors.text.secondary }]}>
            {t(
              'business.reels.itemDetail.empty',
              'No reels for this product yet. Create one to appear in the Reels feed.'
            )}
          </Text>
        </View>
      ) : (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: spacing.sm, paddingVertical: spacing.sm }}
        >
          {reels.map((reel) => (
            <ReelMiniCard
              key={reel.id}
              reel={reel}
              mutating={mutatingId === reel.id}
              onToggle={(next) => void onToggle(reel, next)}
              onPlay={() => setPlayTarget(reel)}
              colors={colors}
              spacing={spacing}
              typography={typography}
              borderRadius={borderRadius}
              t={t}
            />
          ))}
        </ScrollView>
      )}

      <ConfirmActionDialog
        visible={!!hideTarget}
        title={t('business.reels.mine.hideTitle', 'Hide from Reels?')}
        message={t(
          'business.reels.mine.hideBody',
          'Shoppers will no longer see this reel in the feed. You can show it again anytime.'
        )}
        cancelLabel={t('common.cancel', 'Cancel')}
        confirmLabel={t('business.reels.mine.hideConfirm', 'Hide')}
        destructive
        loading={mutatingId === hideTarget?.id}
        onDismiss={() => setHideTarget(null)}
        onConfirm={() => void confirmHide()}
      />

      <Modal
        visible={!!playTarget?.video_url}
        animationType="fade"
        onRequestClose={() => setPlayTarget(null)}
      >
        <View style={[styles.playerRoot, { backgroundColor: '#000' }]}>
          <View style={{ paddingTop: insets.top, alignItems: 'flex-end' }}>
            <IconButton
              icon="close"
              iconColor="#fff"
              onPress={() => setPlayTarget(null)}
              accessibilityLabel={t('common.close', 'Close')}
            />
          </View>
          {playTarget?.video_url ? (
            <View style={styles.playerBody}>
              <ReelPlayer
                uri={playTarget.video_url}
                active
                posterUri={playTarget.thumbnail_url}
              />
            </View>
          ) : null}
        </View>
      </Modal>
    </View>
  );
}

function ReelMiniCard(props: {
  reel: MerchantReel;
  mutating: boolean;
  onToggle: (next: boolean) => void;
  onPlay: () => void;
  colors: ReturnType<typeof useTheme>['colors'];
  spacing: ReturnType<typeof useTheme>['spacing'];
  typography: ReturnType<typeof useTheme>['typography'];
  borderRadius: ReturnType<typeof useTheme>['borderRadius'];
  t: (
    key: string,
    fallback: string,
    options?: Record<string, unknown>
  ) => string;
}) {
  const {
    reel,
    mutating,
    onToggle,
    onPlay,
    colors,
    spacing,
    typography,
    borderRadius,
    t,
  } = props;
  const live =
    reel.processing_status === 'ready' && reel.moderation_status === 'approved';
  const active = reel.is_active !== false;
  const playable = live && !!reel.video_url;
  const label = live
    ? active
      ? t('business.reels.mine.statusLive', 'Live')
      : t('business.reels.mine.statusHidden', 'Hidden')
    : reel.processing_status === 'failed'
      ? t('business.reels.mine.statusFailed', 'Failed')
      : t('business.reels.mine.statusProcessing', 'Processing');

  return (
    <View
      style={[
        styles.card,
        {
          borderColor: colors.divider,
          backgroundColor: colors.surface,
          borderRadius: borderRadius.md,
          padding: spacing.sm,
        },
      ]}
    >
      <Pressable
        onPress={playable ? onPlay : undefined}
        disabled={!playable}
        accessibilityRole={playable ? 'button' : undefined}
        accessibilityLabel={
          playable ? t('business.reels.mine.play', 'Play reel') : undefined
        }
      >
        {reel.thumbnail_url ? (
          <Image source={{ uri: reel.thumbnail_url }} style={styles.thumb} />
        ) : (
          <View style={[styles.thumb, { backgroundColor: colors.divider }]} />
        )}
        {playable ? (
          <View style={styles.playBadge}>
            <Text style={styles.playIcon}>▶</Text>
          </View>
        ) : null}
      </Pressable>
      <View style={{ marginTop: spacing.xs, alignSelf: 'flex-start' }}>
        <StatusPill
          compact
          label={label}
          backgroundColor={`${colors.primary.main}22`}
          textColor={colors.primary.main}
          borderColor={colors.primary.main}
        />
      </View>
      {live ? (
        <Text
          style={[
            typography.caption,
            { color: colors.text.secondary, marginTop: spacing.xs },
          ]}
        >
          {t('business.reels.mine.stats', '{{views}} views · {{likes}} likes', {
            views: reel.view_count ?? 0,
            likes: reel.like_count ?? 0,
          })}
        </Text>
      ) : null}
      {live ? (
        <View style={[styles.toggle, { marginTop: spacing.xs }]}>
          <Text
            style={[
              typography.caption,
              { color: colors.text.secondary, flex: 1 },
            ]}
          >
            {active
              ? t('business.reels.mine.showOnFeed', 'Visible in Reels')
              : t('business.reels.mine.hiddenFromFeed', 'Hidden from Reels')}
          </Text>
          <Switch value={active} disabled={mutating} onValueChange={onToggle} />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  section: {},
  header: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  empty: { borderWidth: 1, marginTop: 8 },
  card: { width: 148, borderWidth: 1 },
  thumb: { width: '100%', height: 180, borderRadius: 8 },
  toggle: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  playBadge: {
    position: 'absolute',
    right: 8,
    bottom: 8,
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: 'rgba(0,0,0,0.55)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  playIcon: { color: '#fff', fontSize: 12, marginLeft: 2 },
  playerRoot: { flex: 1 },
  playerBody: { flex: 1 },
});
