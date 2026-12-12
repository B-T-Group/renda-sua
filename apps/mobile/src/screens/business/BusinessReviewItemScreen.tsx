import React, { useMemo, useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import {
  useNavigation,
  useRoute,
  type RouteProp,
} from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { Button, Snackbar, Text } from 'react-native-paper';
import { useTheme } from '../../contexts/ThemeContext';
import type { BusinessRootStackParamList } from '../../navigation/types';
import { businessApi } from '../../services/businessApi';
import { BeforeAfterSlider } from '../../components/business/review/BeforeAfterSlider';
import {
  getReviewQueueEntry,
  nextPagerIndex,
  orderPhotosForReview,
  splitPhotoDecisions,
  tCount,
} from '../../utils/reviewQueue';

type Nav = NativeStackNavigationProp<BusinessRootStackParamList>;
type Route = RouteProp<BusinessRootStackParamList, 'BusinessReviewItem'>;

/** One item at a time: compare photos, pick, and move on to the next. */
export default function BusinessReviewItemScreen() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const navigation = useNavigation<Nav>();
  const { itemIds, index } = useRoute<Route>().params;
  const itemId = itemIds[index];
  const entry = getReviewQueueEntry(itemId);
  const photos = useMemo(
    () => orderPhotosForReview(entry?.photos?.ready ?? []),
    [entry]
  );
  const [selected, setSelected] = useState(0);
  const [keepOriginal, setKeepOriginal] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [snack, setSnack] = useState<string | null>(null);

  const goNext = () => {
    const next = nextPagerIndex(index, itemIds.length);
    if (next === null) navigation.goBack();
    else navigation.replace('BusinessReviewItem', { itemIds, index: next });
  };

  // Not in the inbox cache (opened from a notification): use the job screen.
  if (!entry) {
    return (
      <View style={[styles.center, { backgroundColor: colors.pageBackground }]}>
        <Text>
          {t(
            'business.reviewQueue.itemGone',
            'This item has already been reviewed.'
          )}
        </Text>
        <Button onPress={() => navigation.goBack()}>
          {t('common.back', 'Back')}
        </Button>
      </View>
    );
  }

  const decision = splitPhotoDecisions(photos, keepOriginal);
  const current = photos[selected];

  const toggle = (id: string) =>
    setKeepOriginal((prev) => {
      const n = new Set(prev);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  const applyPhotos = async () => {
    setBusy(true);
    try {
      if (decision.accept.length) {
        const res = await businessApi.aiImageCleanup.acceptMany(
          decision.accept
        );
        if (res.failed?.length) {
          setSnack(
            tCount(t, 'business.reviewQueue.someFailed', {
              count: res.failed.length,
            })
          );
          return;
        }
      }
      await Promise.all(
        decision.reject.map((id) => businessApi.aiImageCleanup.reject(id))
      );
      if (entry.proposal) {
        navigation.replace('BusinessItemAiProposal', { itemId });
        return;
      }
      goNext();
    } catch {
      setSnack(
        t(
          'business.reviewQueue.actionFailed',
          'Something went wrong. Try again.'
        )
      );
    } finally {
      setBusy(false);
    }
  };

  const primaryLabel =
    decision.accept.length > 0
      ? tCount(t, 'business.reviewQueue.photo.useN', {
          count: decision.accept.length,
        })
      : t(
          'business.reviewQueue.photo.keepOriginals',
          'Keep my original photos'
        );

  return (
    <View style={{ flex: 1, backgroundColor: colors.pageBackground }}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.progress}>
          {t('business.reviewQueue.pagerProgress', '{{current}} of {{total}}', {
            current: index + 1,
            total: itemIds.length,
          })}
        </Text>
        <Text
          style={[styles.h1, { color: colors.text.primary }]}
          numberOfLines={2}
        >
          {entry.name}
        </Text>
        {current ? (
          <>
            <Text style={styles.hint}>
              {t(
                'business.reviewQueue.photo.dragHint',
                'Drag the line to compare. Same product, cleaner background.'
              )}
            </Text>
            <View style={{ marginTop: 10 }}>
              <BeforeAfterSlider
                key={current.id}
                beforeUri={current.original_image_url}
                afterUri={
                  current.cleaned_image_url || current.original_image_url
                }
              />
            </View>
            {!current.looks_right ? (
              <View style={styles.check}>
                <MaterialCommunityIcons
                  name="eye-outline"
                  size={16}
                  color="#7A5200"
                />
                <Text style={styles.checkText}>
                  {t(
                    'business.reviewQueue.photo.worthALook',
                    'Worth a look: make sure it’s still your product.'
                  )}
                </Text>
              </View>
            ) : null}
            <Text style={styles.sec}>
              {t(
                'business.reviewQueue.photo.stripLabel',
                'Tap a photo to compare it. Tap it again to keep the original.'
              )}
            </Text>
            <View style={styles.strip}>
              {photos.map((p, i) => {
                const use = !keepOriginal.has(p.id);
                return (
                  <Pressable
                    key={p.id}
                    onPress={() =>
                      i === selected ? toggle(p.id) : setSelected(i)
                    }
                    onLongPress={() => toggle(p.id)}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: use }}
                    style={[
                      styles.stripItem,
                      i === selected
                        ? { borderColor: colors.primary.main }
                        : null,
                    ]}
                  >
                    <Image
                      source={{
                        uri:
                          (use
                            ? p.cleaned_image_url
                            : p.original_thumbnail_url) || p.original_image_url,
                      }}
                      style={styles.stripImg}
                    />
                    <View
                      style={[
                        styles.tick,
                        {
                          backgroundColor: use
                            ? colors.primary.main
                            : '#94A3B8',
                        },
                      ]}
                    >
                      <MaterialCommunityIcons
                        name={use ? 'check' : 'undo'}
                        size={12}
                        color="#fff"
                      />
                    </View>
                    <Text style={styles.stripLabel}>
                      {use
                        ? t('business.reviewQueue.photo.cleaned', 'Cleaned')
                        : t('business.reviewQueue.photo.original', 'Original')}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </>
        ) : (
          <Text style={styles.hint}>
            {t(
              'business.reviewQueue.onlySuggestions',
              'No photos to check here, only suggestions.'
            )}
          </Text>
        )}
      </ScrollView>
      <View style={[styles.footer, { borderColor: colors.divider }]}>
        {current ? (
          <Button
            mode="contained"
            loading={busy}
            disabled={busy}
            onPress={() => void applyPhotos()}
            contentStyle={{ height: 48 }}
            style={styles.btn}
          >
            {primaryLabel}
          </Button>
        ) : (
          <Button
            mode="contained"
            onPress={() =>
              navigation.replace('BusinessItemAiProposal', { itemId })
            }
            contentStyle={{ height: 48 }}
            style={styles.btn}
          >
            {t('business.reviewQueue.seeSuggestions', 'See the suggestions')}
          </Button>
        )}
        <Button
          mode="text"
          disabled={busy}
          onPress={goNext}
          textColor={colors.text.secondary}
        >
          {t('business.reviewQueue.decideLater', 'Decide later')}
        </Button>
      </View>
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

const styles = StyleSheet.create({
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    gap: 12,
  },
  content: { padding: 16, paddingBottom: 24 },
  progress: {
    fontSize: 12,
    fontWeight: '700',
    color: '#0A4FB5',
    letterSpacing: 0.5,
  },
  h1: { fontSize: 20, lineHeight: 26, fontWeight: '600', marginTop: 4 },
  hint: { fontSize: 13, lineHeight: 18, color: '#64748B', marginTop: 4 },
  check: {
    flexDirection: 'row',
    gap: 6,
    alignItems: 'center',
    marginTop: 10,
    backgroundColor: '#FBEFD0',
    borderRadius: 12,
    padding: 8,
  },
  checkText: { flex: 1, color: '#7A5200', fontSize: 12.5, fontWeight: '600' },
  sec: {
    marginTop: 14,
    marginBottom: 6,
    fontSize: 12,
    color: '#64748B',
    fontWeight: '600',
  },
  strip: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  stripItem: {
    width: 76,
    borderWidth: 2,
    borderColor: 'transparent',
    borderRadius: 14,
    padding: 2,
    alignItems: 'center',
  },
  stripImg: {
    width: 68,
    height: 68,
    borderRadius: 11,
    backgroundColor: '#EEEAE3',
  },
  tick: {
    position: 'absolute',
    top: 6,
    right: 6,
    width: 20,
    height: 20,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stripLabel: { fontSize: 11, color: '#475569', marginTop: 3 },
  footer: {
    padding: 12,
    paddingBottom: 20,
    borderTopWidth: 1,
    backgroundColor: '#fff',
  },
  btn: { borderRadius: 14 },
});
