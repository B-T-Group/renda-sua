import { usePermission } from '../../hooks/usePermissions';
import { PlatformPermissions } from '../../constants/platformPermissions';
import React, { useCallback, useEffect, useState } from 'react';
import {
  FlatList,
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { useFocusEffect, useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useTranslation } from 'react-i18next';
import {
  ActivityIndicator,
  Button,
  Dialog,
  Portal,
  SegmentedButtons,
  Snackbar,
  Text,
  TextInput,
} from 'react-native-paper';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppImage } from '../../components/common/AppImage';
import { StatusPill } from '../../components/common/StatusPill';
import { useTheme } from '../../contexts/ThemeContext';
import { useProfileMe } from '../../hooks/useProfileMe';
import type { BusinessRootStackParamList } from '../../navigation/types';
import {
  fetchItemAiReviewDetail,
  fetchItemAiReviews,
  overrideItemAiReview,
  submitItemAiReviewFeedback,
} from '../../services/adminItemsApi';
import type {
  AdminItemAiReviewDetail,
  AdminItemAiReviewRow,
  AdminItemModerationPagination,
  ItemAiReviewAuditStatus,
} from '../../types/adminItems';
import { REJECTION_CATEGORIES } from '../../types/itemRejectionRecovery';
import {
  categoryDefaultLabel,
  categoryLabelKey,
} from '../../utils/itemRejectionRecovery';
import {
  effectiveItemAiReviewStatus,
  isAdminOverridden,
  itemAiReviewImageUrl,
  type ItemAiReviewImage,
} from '../../utils/itemAiReviewDisplay';

const PAGE_SIZE = 20;
const CARD_THUMB = 72;
const DETAIL_THUMB = 88;

type ReviewWithImages = {
  item?: { item_images?: ItemAiReviewImage[] } | null;
};

export default function AdminItemAiReviewsScreen() {
  const { t } = useTranslation();
  const navigation =
    useNavigation<NativeStackNavigationProp<BusinessRootStackParamList>>();
  const route = useRoute<RouteProp<BusinessRootStackParamList, 'AdminItemAiReviews'>>();
  const initialReviewId = route.params?.reviewId;
  const openedAt = route.params?.openedAt;
  const { colors, typography, spacing, borderRadius, shadows } = useTheme();
  const insets = useSafeAreaInsets();
  const { me, loading: profileLoading } = useProfileMe();
  const isAdmin = usePermission(PlatformPermissions.MODERATE_ITEMS, me);

  const [status, setStatus] = useState<ItemAiReviewAuditStatus>('all');
  const [page, setPage] = useState(1);
  const [reviews, setReviews] = useState<AdminItemAiReviewRow[]>([]);
  const [pagination, setPagination] =
    useState<AdminItemModerationPagination | null>(null);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [detail, setDetail] = useState<AdminItemAiReviewDetail | null>(null);
  const [notes, setNotes] = useState('');
  const [rejectCategory, setRejectCategory] = useState('');
  const [busy, setBusy] = useState(false);
  const [snack, setSnack] = useState<string | null>(null);
  const openDetailRequestRef = React.useRef(0);
  const lastOpenedAtRef = React.useRef<number | undefined>(undefined);

  const statusLabel = (value: string): string => {
    switch (value) {
      case 'approved':
        return t('admin.items.aiReviews.statusApproved', 'Approved');
      case 'rejected':
        return t('admin.items.aiReviews.statusRejected', 'Rejected');
      case 'proposal':
        return t('admin.items.aiReviews.statusProposal', 'Proposal');
      case 'failed':
        return t('admin.items.aiReviews.statusFailed', 'Failed');
      case 'requeued':
        return t('admin.items.aiReviews.statusRequeued', 'Requeued');
      default:
        return value;
    }
  };

  const statusColors = (value: string): { bg: string; fg: string } => {
    switch (value) {
      case 'approved':
        return { bg: colors.success.main + '22', fg: colors.success.main };
      case 'rejected':
        return { bg: colors.error.main + '22', fg: colors.error.main };
      case 'proposal':
        return { bg: colors.warning.main + '22', fg: colors.warning.main };
      default:
        return { bg: colors.info.main + '22', fg: colors.info.main };
    }
  };

  const overrideLabel = (action: string | null): string => {
    switch (action) {
      case 'force_approve':
        return t('admin.items.aiReviews.overriddenApproved', 'Admin approved');
      case 'force_reject':
        return t('admin.items.aiReviews.overriddenRejected', 'Admin rejected');
      case 'force_requeue':
        return t('admin.items.aiReviews.overriddenRequeued', 'Admin requeued');
      default:
        return t('admin.items.aiReviews.overridden', 'Admin override');
    }
  };

  const renderThumb = (
    images: ItemAiReviewImage[] | undefined,
    size: number,
    key: string
  ) => {
    const uri = itemAiReviewImageUrl(images?.[0]);
    const frame = {
      width: size,
      height: size,
      borderRadius: borderRadius.sm,
      borderWidth: 1,
      borderColor: colors.divider,
      backgroundColor: colors.pageBackground,
    };
    if (!uri) {
      return (
        <View
          style={[frame, styles.thumbFallback]}
          accessibilityLabel={t('admin.items.aiReviews.noImage', 'No image')}
        >
          <MaterialCommunityIcons
            name="image-off-outline"
            size={Math.round(size * 0.38)}
            color={colors.text.disabled}
          />
        </View>
      );
    }
    return (
      <AppImage
        uri={uri}
        recyclingKey={key}
        style={frame}
        contentFit="cover"
        accessibilityLabel={t('admin.items.aiReviews.itemImage', 'Item image')}
      />
    );
  };

  const renderStatusPills = (
    review: Pick<AdminItemAiReviewRow, 'status' | 'admin_override_action'>
  ) => {
    const effective = effectiveItemAiReviewStatus(review);
    const tone = statusColors(effective);
    const overridden = isAdminOverridden(review);
    return (
      <View style={styles.pillRow}>
        <StatusPill
          compact
          label={statusLabel(effective)}
          backgroundColor={tone.bg}
          textColor={tone.fg}
        />
        {overridden ? (
          <StatusPill
            compact
            icon="account-check-outline"
            label={overrideLabel(review.admin_override_action)}
            backgroundColor={colors.surface}
            textColor={colors.text.secondary}
            borderColor={colors.divider}
          />
        ) : null}
      </View>
    );
  };

  const load = useCallback(
    async (opts?: { silent?: boolean }) => {
      if (!isAdmin) return;
      if (!opts?.silent) setLoading(true);
      try {
        const res = await fetchItemAiReviews({ status, page, limit: PAGE_SIZE });
        setReviews(res.reviews);
        setPagination(res.pagination);
      } catch (e: unknown) {
        setReviews([]);
        setSnack(e instanceof Error ? e.message : 'Load failed');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [isAdmin, status, page]
  );

  const openDetail = useCallback(async (id: string) => {
    const requestId = ++openDetailRequestRef.current;
    try {
      const row = await fetchItemAiReviewDetail(id);
      if (requestId !== openDetailRequestRef.current) return;
      setDetail(row);
      setNotes(row.admin_feedback_notes ?? '');
      setRejectCategory('');
    } catch (e: unknown) {
      if (requestId !== openDetailRequestRef.current) return;
      setSnack(e instanceof Error ? e.message : 'Failed to load detail');
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useFocusEffect(
    useCallback(() => {
      if (!initialReviewId || !isAdmin || !openedAt) return;
      if (lastOpenedAtRef.current === openedAt) return;
      lastOpenedAtRef.current = openedAt;
      void openDetail(initialReviewId);
      navigation.setParams({ reviewId: undefined, openedAt: undefined });
    }, [initialReviewId, openedAt, isAdmin, openDetail, navigation])
  );

  const onFeedback = async (feedback: 'agree' | 'disagree') => {
    if (!detail) return;
    setBusy(true);
    try {
      await submitItemAiReviewFeedback(detail.id, feedback, notes.trim() || undefined);
      setSnack(t('admin.items.aiReviews.feedbackSaved', 'Feedback saved'));
      setDetail(null);
      void load({ silent: true });
    } catch (e: unknown) {
      setSnack(e instanceof Error ? e.message : 'Feedback failed');
    } finally {
      setBusy(false);
    }
  };

  const onOverride = async (
    action: 'force_approve' | 'force_reject' | 'force_requeue'
  ) => {
    if (!detail) return;
    if (action === 'force_reject' && !rejectCategory) {
      setSnack(t('admin.items.moderation.categoryRequired', 'Choose a rejection category.'));
      return;
    }
    setBusy(true);
    try {
      const result = await overrideItemAiReview(
        detail.id,
        action,
        notes.trim() || undefined,
        action === 'force_reject' ? rejectCategory : undefined
      );
      if (!result.success) {
        setSnack(
          result.code === 'ITEM_REJECTION_CATEGORY_REQUIRED'
            ? t('admin.items.moderation.categoryRequired', 'Choose a rejection category.')
            : t('admin.items.aiReviews.actionFailed', 'Action failed')
        );
        return;
      }
      setSnack(t('admin.items.aiReviews.overrideSaved', 'Override applied'));
      setDetail(null);
      void load({ silent: true });
    } catch (e: unknown) {
      setSnack(e instanceof Error ? e.message : 'Override failed');
    } finally {
      setBusy(false);
    }
  };

  if (profileLoading) {
    return (
      <View style={[styles.center, { paddingTop: insets.top }]}>
        <ActivityIndicator />
      </View>
    );
  }

  if (!isAdmin) {
    return (
      <View style={[styles.center, { padding: spacing.lg }]}>
        <Text>{t('admin.items.moderation.accessDenied', 'Access denied')}</Text>
      </View>
    );
  }

  const detailImages = (detail as (AdminItemAiReviewDetail & ReviewWithImages) | null)
    ?.item?.item_images;

  return (
    <View
      style={{
        flex: 1,
        backgroundColor: colors.pageBackground,
        paddingTop: insets.top,
      }}
    >
      <Text
        style={[
          typography.h6,
          { color: colors.text.primary, paddingHorizontal: spacing.md },
        ]}
      >
        {t('admin.items.aiReviews.title', 'Sale item AI reviews')}
      </Text>
      <SegmentedButtons
        style={{ margin: spacing.md }}
        value={status}
        onValueChange={(v) => {
          setPage(1);
          setStatus(v as ItemAiReviewAuditStatus);
        }}
        buttons={[
          { value: 'all', label: t('admin.items.aiReviews.filterAll', 'All') },
          {
            value: 'approved',
            label: t('admin.items.aiReviews.filterApproved', 'Approved'),
          },
          {
            value: 'rejected',
            label: t('admin.items.aiReviews.filterRejected', 'Rejected'),
          },
          {
            value: 'proposal',
            label: t('admin.items.aiReviews.filterProposal', 'Proposals'),
          },
        ]}
      />
      {loading ? (
        <ActivityIndicator style={{ marginTop: spacing.lg }} />
      ) : (
        <FlatList
          data={reviews}
          keyExtractor={(item) => item.id}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                setRefreshing(true);
                void load({ silent: true });
              }}
            />
          }
          contentContainerStyle={{ padding: spacing.md, paddingBottom: insets.bottom + 24 }}
          ListEmptyComponent={
            <Text style={{ color: colors.text.secondary }}>
              {t('admin.items.aiReviews.empty', 'No AI reviews yet.')}
            </Text>
          }
          renderItem={({ item }) => {
            const images = (item as AdminItemAiReviewRow & ReviewWithImages).item
              ?.item_images;
            return (
              <View
                style={[
                  styles.card,
                  shadows.sm,
                  {
                    borderColor: colors.divider,
                    backgroundColor: colors.surface,
                    borderRadius: borderRadius.md,
                    padding: spacing.md,
                    marginBottom: spacing.sm,
                  },
                ]}
              >
                <View style={styles.cardRow}>
                  {renderThumb(images, CARD_THUMB, item.id)}
                  <View style={styles.cardBody}>
                    <Text
                      numberOfLines={2}
                      style={{ color: colors.text.primary, fontWeight: '600' }}
                    >
                      {item.item?.name ?? item.item_id}
                    </Text>
                    <Text
                      numberOfLines={1}
                      style={{ color: colors.text.secondary, marginTop: 2 }}
                    >
                      {item.item?.business?.name}
                    </Text>
                    <View style={{ marginTop: 8 }}>{renderStatusPills(item)}</View>
                  </View>
                </View>
                {item.decision_reason ? (
                  <Text
                    numberOfLines={3}
                    style={{ color: colors.text.secondary, marginTop: 8 }}
                  >
                    {item.decision_reason}
                  </Text>
                ) : null}
                <Text style={{ color: colors.text.secondary, marginTop: 4, fontSize: 12 }}>
                  {item.prompt_version}
                  {item.admin_feedback ? ` · ${item.admin_feedback}` : ''}
                  {isAdminOverridden(item)
                    ? ` · ${t('admin.items.aiReviews.aiDecision', 'AI')}: ${statusLabel(item.status)}`
                    : ''}
                </Text>
                <Button mode="text" onPress={() => void openDetail(item.id)}>
                  {t('admin.items.aiReviews.open', 'Review')}
                </Button>
              </View>
            );
          }}
          ListFooterComponent={
            pagination && pagination.totalPages > 1 ? (
              <View style={styles.footer}>
                <Button
                  disabled={!pagination.hasPrev || loading}
                  onPress={() => setPage((p) => Math.max(1, p - 1))}
                >
                  {t('common.prev', 'Prev')}
                </Button>
                <Button
                  disabled={!pagination.hasNext || loading}
                  onPress={() => setPage((p) => p + 1)}
                >
                  {t('common.next', 'Next')}
                </Button>
              </View>
            ) : null
          }
        />
      )}

      <Portal>
        <Dialog visible={!!detail} onDismiss={() => setDetail(null)}>
          <Dialog.Title>
            {t('admin.items.aiReviews.detailTitle', 'AI decision detail')}
          </Dialog.Title>
          <Dialog.ScrollArea style={{ maxHeight: 460 }}>
            <ScrollView>
              {detail ? (
                <View style={[styles.cardRow, { marginBottom: spacing.sm }]}>
                  {detailImages && detailImages.length > 1 ? (
                    <ScrollView
                      horizontal
                      showsHorizontalScrollIndicator={false}
                      contentContainerStyle={{ gap: 8 }}
                      style={{ flexGrow: 0 }}
                    >
                      {detailImages.map((img, idx) => (
                        <View key={img.id ?? idx}>
                          {renderThumb([img], DETAIL_THUMB, `${detail.id}-${idx}`)}
                        </View>
                      ))}
                    </ScrollView>
                  ) : (
                    renderThumb(detailImages, DETAIL_THUMB, detail.id)
                  )}
                  {!(detailImages && detailImages.length > 1) ? (
                    <View style={styles.cardBody}>
                      <Text style={{ color: colors.text.primary, fontWeight: '600' }}>
                        {detail.item?.name}
                      </Text>
                      <Text
                        numberOfLines={1}
                        style={{ color: colors.text.secondary, marginTop: 2 }}
                      >
                        {detail.item?.business?.name}
                      </Text>
                      <View style={{ marginTop: 8 }}>{renderStatusPills(detail)}</View>
                    </View>
                  ) : null}
                </View>
              ) : null}
              {detail && detailImages && detailImages.length > 1 ? (
                <View style={{ marginBottom: spacing.sm }}>
                  <Text style={{ color: colors.text.primary, fontWeight: '600' }}>
                    {detail.item?.name}
                  </Text>
                  <View style={{ marginTop: 8 }}>{renderStatusPills(detail)}</View>
                </View>
              ) : null}
              {detail && isAdminOverridden(detail) ? (
                <Text style={{ color: colors.text.secondary, fontSize: 12 }}>
                  {`${t('admin.items.aiReviews.aiDecision', 'AI')}: ${statusLabel(detail.status)}`}
                </Text>
              ) : null}
              <Text style={{ color: colors.text.secondary, marginTop: 8 }}>
                {detail?.decision_reason}
              </Text>
              <Text style={{ color: colors.text.secondary, marginTop: 8, fontSize: 12 }}>
                {JSON.stringify(detail?.rubric ?? {}, null, 2)}
              </Text>
              <Text style={{ marginTop: 12 }}>
                {t('admin.items.moderation.rejectionCategory', 'Rejection category')}
              </Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8 }}>
                {REJECTION_CATEGORIES.map((category) => (
                  <Button
                    key={category}
                    compact
                    mode={rejectCategory === category ? 'contained' : 'outlined'}
                    onPress={() => setRejectCategory(category)}
                  >
                    {t(categoryLabelKey(category), categoryDefaultLabel(category))}
                  </Button>
                ))}
              </View>
              <TextInput
                mode="outlined"
                multiline
                label={t('admin.items.aiReviews.notes', 'Notes')}
                value={notes}
                onChangeText={setNotes}
                style={{ marginTop: spacing.md }}
              />
            </ScrollView>
          </Dialog.ScrollArea>
          <Dialog.Actions style={{ flexWrap: 'wrap' }}>
            <Button disabled={busy} onPress={() => void onFeedback('agree')}>
              {t('admin.items.aiReviews.agree', 'Agree')}
            </Button>
            <Button disabled={busy} onPress={() => void onFeedback('disagree')}>
              {t('admin.items.aiReviews.disagree', 'Disagree')}
            </Button>
            <Button disabled={busy} onPress={() => void onOverride('force_approve')}>
              {t('admin.items.aiReviews.forceApprove', 'Force approve')}
            </Button>
            <Button
              disabled={busy || !rejectCategory}
              onPress={() => void onOverride('force_reject')}
            >
              {t('admin.items.aiReviews.forceReject', 'Force reject')}
            </Button>
            <Button disabled={busy} onPress={() => void onOverride('force_requeue')}>
              {t('admin.items.aiReviews.requeue', 'Requeue')}
            </Button>
          </Dialog.Actions>
        </Dialog>
      </Portal>

      <Snackbar visible={!!snack} onDismiss={() => setSnack(null)} duration={4000}>
        {snack}
      </Snackbar>
    </View>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  card: { borderWidth: 1 },
  cardRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  cardBody: { flex: 1, minWidth: 0 },
  thumbFallback: { alignItems: 'center', justifyContent: 'center' },
  pillRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  footer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 8,
  },
});
