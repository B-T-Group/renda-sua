import React, { useCallback, useRef, useState } from 'react';
import {
  Image,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { useTranslation } from 'react-i18next';
import {
  useFocusEffect,
  useNavigation,
  useRoute,
} from '@react-navigation/native';
import type {
  NativeStackNavigationProp,
  NativeStackScreenProps,
} from '@react-navigation/native-stack';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { ActivityIndicator, Button, Snackbar, Text } from 'react-native-paper';
import { useTheme } from '../../contexts/ThemeContext';
import { useBackgroundRemovalEnabled } from '../../hooks/useBackgroundRemovalEnabled';
import type { BusinessRootStackParamList } from '../../navigation/types';
import { businessApi } from '../../services/businessApi';
import type {
  ReviewQueueEntry,
  ReviewQueueResponse,
} from '../../types/reviewQueue';
import {
  pickRetryableFailure,
  retryCostKey,
  reviewPagerTargetForJob,
  reviewablePagerIds,
  setReviewQueueCache,
  tCount,
} from '../../utils/reviewQueue';

type Nav = NativeStackNavigationProp<BusinessRootStackParamList>;
type Route = NativeStackScreenProps<
  BusinessRootStackParamList,
  'BusinessReviewQueue'
>['route'];

const GOLD_BG = '#FBEFD0';
const GOLD_TEXT = '#7A5200';

/** One "Ready to review" inbox for cleaned photos and AI suggestions. */
export default function BusinessReviewQueueScreen() {
  const { t } = useTranslation();
  const backgroundRemovalEnabled = useBackgroundRemovalEnabled();
  const { colors } = useTheme();
  const navigation = useNavigation<Nav>();
  // Set when a cleanup push, To-do card or "Photos updated" row opened the
  // inbox for one job. Used once, after the inbox's own load.
  const focusJobId = useRoute<Route>().params?.focusJobId;
  const pendingFocusJobId = useRef<string | null>(focusJobId ?? null);
  const handledFocusJobId = useRef<string | null>(null);
  const [data, setData] = useState<ReviewQueueResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [snack, setSnack] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      if (focusJobId && handledFocusJobId.current !== focusJobId) {
        pendingFocusJobId.current = focusJobId;
      }
    }, [focusJobId])
  );

  const load = useCallback(async () => {
    try {
      const res = await businessApi.aiImageCleanup.reviewQueue({ limit: 50 });
      if (res.data) {
        setData(res.data);
        setReviewQueueCache(res.data.items);
        const jobId = pendingFocusJobId.current;
        if (jobId) {
          pendingFocusJobId.current = null;
          handledFocusJobId.current = jobId;
          navigation.setParams({ focusJobId: undefined });
          const target = reviewPagerTargetForJob(res.data.items, jobId);
          if (target) navigation.navigate('BusinessReviewItem', target);
        }
      }
    } catch {
      setSnack(
        t(
          'business.reviewQueue.loadFailed',
          'Could not load your reviews. Pull to try again.'
        )
      );
    } finally {
      setLoading(false);
    }
  }, [t, navigation]);

  // Refresh when the business comes back from reviewing an item.
  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load])
  );

  const items = data?.items ?? [];
  const lookRight = data?.looks_right_result_ids ?? [];
  const pagerIds = reviewablePagerIds(items);

  const acceptLookRight = async () => {
    setBusy('bulk');
    try {
      const res = await businessApi.aiImageCleanup.acceptMany(lookRight);
      setSnack(
        res.failed?.length
          ? t(
              'business.reviewQueue.bulkPartial',
              '{{done}} photos updated. {{left}} still need you.',
              {
                done: res.accepted?.length ?? 0,
                left: res.failed.length,
              }
            )
          : tCount(t, 'business.reviewQueue.bulkDone', {
              count: res.accepted?.length ?? 0,
            })
      );
      await load();
    } catch {
      setSnack(
        t(
          'business.reviewQueue.actionFailed',
          'Something went wrong. Try again.'
        )
      );
    } finally {
      setBusy(null);
    }
  };

  const retry = async (resultId: string) => {
    setBusy(resultId);
    try {
      await businessApi.aiImageCleanup.retry(resultId);
      setSnack(
        t(
          'business.reviewQueue.retryStarted',
          'Trying again. We’ll tell you when it’s ready.'
        )
      );
      await load();
    } catch (e: unknown) {
      setSnack(
        e instanceof Error
          ? e.message
          : t(
              'business.reviewQueue.actionFailed',
              'Something went wrong. Try again.'
            )
      );
    } finally {
      setBusy(null);
    }
  };

  const open = (itemId: string) => {
    const index = Math.max(0, pagerIds.indexOf(itemId));
    navigation.navigate('BusinessReviewItem', { itemIds: pagerIds, index });
  };

  if (loading && !data) {
    return (
      <View style={[styles.center, { backgroundColor: colors.pageBackground }]}>
        <ActivityIndicator />
      </View>
    );
  }

  const ready = items.filter((i) => i.section === 'ready');
  const progress = items.filter((i) => i.section === 'in_progress');
  const attention = items.filter((i) => i.section === 'needs_attention');
  const total = data?.counts.ready ?? 0;

  return (
    <View style={{ flex: 1, backgroundColor: colors.pageBackground }}>
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl refreshing={false} onRefresh={() => void load()} />
        }
      >
        <Text style={[styles.h1, { color: colors.text.primary }]}>
          {t('business.reviewQueue.title', 'Ready to review')}
        </Text>
        <Text style={[styles.sub, { color: colors.text.secondary }]}>
          {total > 0
            ? tCount(t, 'business.reviewQueue.subtitle', { count: total })
            : t(
                'business.reviewQueue.empty',
                'You’re all caught up. New photos and suggestions show up here.'
              )}
        </Text>

        {lookRight.length > 0 ? (
          <View
            style={[styles.hero, { borderColor: '#D6E4F7' }]}
            testID="review-bulk-card"
          >
            <Text style={styles.heroTitle}>
              {tCount(t, 'business.reviewQueue.bulkTitle', {
                count: lookRight.length,
              })}
            </Text>
            <Text style={styles.heroBody}>
              {t(
                'business.reviewQueue.bulkBody',
                'Same product, cleaner background. You can undo any of them later.'
              )}
            </Text>
            <Button
              mode="contained"
              icon="check"
              loading={busy === 'bulk'}
              disabled={!!busy}
              onPress={() => void acceptLookRight()}
              style={styles.heroBtn}
              contentStyle={{ height: 46 }}
            >
              {tCount(t, 'business.reviewQueue.bulkCta', {
                count: lookRight.length,
              })}
            </Button>
          </View>
        ) : null}

        <Section
          title={t('business.reviewQueue.sectionReady', 'Ready for you')}
          items={ready}
        >
          {(item) => (
            <QueueRow
              key={item.item_id}
              item={item}
              onPress={() => open(item.item_id)}
            />
          )}
        </Section>
        <Section
          title={t('business.reviewQueue.sectionNeedsYou', 'Needs you')}
          items={attention}
        >
          {(item) => {
            const allFailed = item.photos?.failed ?? [];
            const failed = pickRetryableFailure(allFailed, backgroundRemovalEnabled);
            const cost = failed?.retry_token_cost ?? 0;
            const costKey = retryCostKey(cost);
            return (
              <View key={item.item_id} style={[styles.row, styles.failRow]}>
                <View style={[styles.thumb, styles.failIcon]}>
                  <MaterialCommunityIcons
                    name="alert-outline"
                    size={26}
                    color={GOLD_TEXT}
                  />
                </View>
                <View style={styles.mid}>
                  <Text style={styles.name} numberOfLines={1}>
                    {item.name}
                  </Text>
                  <Text style={styles.small}>
                    {tCount(t, 'business.reviewQueue.failed', {
                      count: item.photos?.failed.length ?? 1,
                    })}
                  </Text>
                  <Text style={[styles.small, { color: GOLD_TEXT }]}>
                    {allFailed.length > 0 && !failed
                      ? t(
                          'business.reviewQueue.retryUnavailable',
                          'Background removal isn’t available right now.'
                        )
                      : costKey === 'free'
                        ? t(
                            'business.reviewQueue.retryFree',
                            'Trying again is free.'
                          )
                        : tCount(t, 'business.reviewQueue.retryCost', {
                            count: cost,
                          })}
                  </Text>
                </View>
                {failed ? (
                  <Button
                    mode="outlined"
                    compact
                    icon="refresh"
                    loading={busy === failed.id}
                    disabled={!!busy}
                    onPress={() => void retry(failed.id)}
                  >
                    {t('business.reviewQueue.retry', 'Try again')}
                  </Button>
                ) : null}
              </View>
            );
          }}
        </Section>
        <Section
          title={t('business.reviewQueue.sectionInProgress', 'In progress')}
          items={progress}
        >
          {(item) => (
            <View key={item.item_id} style={styles.row}>
              {item.thumbnail_url ? (
                <Image
                  source={{ uri: item.thumbnail_url }}
                  style={[styles.thumb, { opacity: 0.6 }]}
                />
              ) : (
                <View style={styles.thumb} />
              )}
              <View style={styles.mid}>
                <Text style={styles.name} numberOfLines={1}>
                  {item.name}
                </Text>
                <Text style={styles.small}>
                  {tCount(t, 'business.reviewQueue.cleaning', {
                    count: item.photos?.in_progress_count ?? 1,
                  })}
                </Text>
                <View style={styles.bar}>
                  <ActivityIndicator size={12} color={colors.primary.main} />
                </View>
              </View>
            </View>
          )}
        </Section>
      </ScrollView>
      <Snackbar
        visible={!!snack}
        onDismiss={() => setSnack(null)}
        duration={3500}
      >
        {snack}
      </Snackbar>
    </View>
  );
}

function Section({
  title,
  items,
  children,
}: {
  title: string;
  items: ReviewQueueEntry[];
  children: (item: ReviewQueueEntry) => React.ReactNode;
}) {
  if (!items.length) return null;
  return (
    <View>
      <Text style={styles.sec}>{title.toUpperCase()}</Text>
      {items.map(children)}
    </View>
  );
}

function QueueRow({
  item,
  onPress,
}: {
  item: ReviewQueueEntry;
  onPress: () => void;
}) {
  const { t } = useTranslation();
  const photos = item.photos?.ready ?? [];
  const toCheck = photos.filter((p) => !p.looks_right).length;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={styles.row}
      testID={`review-row-${item.item_id}`}
    >
      {item.thumbnail_url ? (
        <Image source={{ uri: item.thumbnail_url }} style={styles.thumb} />
      ) : (
        <View style={styles.thumb} />
      )}
      <View style={styles.mid}>
        <Text style={styles.name} numberOfLines={1}>
          {item.name}
        </Text>
        <View style={styles.chips}>
          {photos.length ? (
            <Chip
              label={tCount(t, 'business.reviewQueue.chipPhotos', {
                count: photos.length,
              })}
            />
          ) : null}
          {toCheck ? (
            <Chip
              gold
              label={t(
                'business.reviewQueue.chipToCheck',
                '{{count}} to check',
                { count: toCheck }
              )}
            />
          ) : null}
          {item.proposal?.has_title ? (
            <Chip label={t('business.reviewQueue.chipTitle', 'Title idea')} />
          ) : null}
          {item.proposal?.has_description ? (
            <Chip
              label={t(
                'business.reviewQueue.chipDescription',
                'Description idea'
              )}
            />
          ) : null}
          {item.proposal?.has_price ? (
            <Chip label={t('business.reviewQueue.chipPrice', 'Price idea')} />
          ) : null}
          {item.waiting_on_photo_review ? (
            <Chip
              gold
              label={t(
                'business.reviewQueue.waitingChip',
                'Waiting for your photo review'
              )}
            />
          ) : null}
        </View>
      </View>
      <MaterialCommunityIcons name="chevron-right" size={22} color="#94A3B8" />
    </Pressable>
  );
}

function Chip({ label, gold }: { label: string; gold?: boolean }) {
  return (
    <View style={[styles.chip, gold ? { backgroundColor: GOLD_BG } : null]}>
      <Text style={[styles.chipText, gold ? { color: GOLD_TEXT } : null]}>
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  content: { padding: 16, paddingBottom: 40 },
  h1: { fontSize: 23, lineHeight: 29, fontWeight: '600' },
  sub: { fontSize: 13.5, lineHeight: 19, marginTop: 4 },
  hero: {
    marginTop: 12,
    backgroundColor: '#EAF1FB',
    borderRadius: 22,
    borderTopRightRadius: 8,
    borderBottomLeftRadius: 8,
    padding: 14,
    borderWidth: 1,
  },
  heroTitle: { fontSize: 16, fontWeight: '600', color: '#0B2E6F' },
  heroBody: { fontSize: 12.5, lineHeight: 17, color: '#475569', marginTop: 3 },
  heroBtn: { marginTop: 10, borderRadius: 14 },
  sec: {
    marginTop: 14,
    marginBottom: 6,
    fontSize: 11.5,
    letterSpacing: 0.6,
    color: '#64748B',
    fontWeight: '700',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: '#E6E1D8',
    borderRadius: 18,
    borderTopRightRadius: 8,
    borderBottomLeftRadius: 8,
    padding: 10,
    marginBottom: 8,
  },
  failRow: { borderColor: '#F1D9A0', backgroundColor: '#FFFBF0' },
  thumb: {
    width: 52,
    height: 52,
    borderRadius: 12,
    backgroundColor: '#EEEAE3',
  },
  failIcon: {
    backgroundColor: GOLD_BG,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mid: { flex: 1, minWidth: 0 },
  name: { fontSize: 14.5, fontWeight: '600', color: '#0F172A' },
  small: { fontSize: 12, lineHeight: 16, color: '#64748B', marginTop: 3 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 5 },
  chip: {
    borderRadius: 999,
    paddingHorizontal: 9,
    paddingVertical: 3,
    backgroundColor: '#EAF1FB',
  },
  chipText: { fontSize: 11.5, fontWeight: '600', color: '#0A4FB5' },
  bar: { marginTop: 6, alignItems: 'flex-start' },
});
