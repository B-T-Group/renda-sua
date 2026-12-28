import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { ActivityIndicator, Button, Menu, Snackbar, Text } from 'react-native-paper';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useFocusEffect } from '@react-navigation/native';
import { ItemRecoverySection } from '../../components/business/item-recovery/ItemRecoverySection';
import { ItemDetailReelsSection } from '../../components/business/item-detail/ItemDetailReelsSection';
import { ManageItemCollectionsDialog } from '../../components/business/item-detail/ManageItemCollectionsDialog';
import { RefineItemWithAiDialog } from '../../components/business/item-detail/RefineItemWithAiDialog';
import { ItemHubHeader } from '../../components/business/item-edit/ItemHubHeader';
import { ItemHubSections } from '../../components/business/item-edit/ItemHubSections';
import { ItemReadinessCard } from '../../components/business/item-edit/ItemReadinessCard';
import type { ItemSection } from '../../components/business/item-edit/itemEditCopy';
import { ConfirmActionDialog } from '../../components/dialogs/ConfirmActionDialog';
import { useTheme } from '../../contexts/ThemeContext';
import { useClientFlags } from '../../contexts/ClientFlagsContext';
import type { BusinessRootStackParamList } from '../../navigation/types';
import { fetchBusinessItemAiProposal } from '../../services/adminItemsApi';
import { businessApi } from '../../services/businessApi';
import type { BusinessCatalogItem } from '../../types/business/items';
import { itemReadiness } from '../../utils/items/itemReadiness';

type Props = NativeStackScreenProps<BusinessRootStackParamList, 'BusinessItemDetail'>;

type Snack = { text: string; undo?: () => void } | null;

function useItem(itemId: string) {
  const [item, setItem] = useState<BusinessCatalogItem | null>(null);
  const [loading, setLoading] = useState(true);
  const load = useCallback(
    async (opts?: { soft?: boolean }) => {
      if (!opts?.soft) setLoading(true);
      try {
        const res = await businessApi.catalog.getItem(itemId);
        setItem(res.success && res.data?.item ? res.data.item : null);
      } catch {
        setItem(null);
      } finally {
        setLoading(false);
      }
    },
    [itemId]
  );
  return { item, setItem, loading, load };
}

/** The item page: view and edit hub. Each section opens one focused editor. */
function BusinessItemHub({ route, navigation }: Props) {
  const { itemId, savedMessage } = route.params;
  const { t } = useTranslation();
  const { colors, spacing, borderRadius } = useTheme();
  const { flags } = useClientFlags();
  const { item, setItem, loading, load } = useItem(itemId);
  const [refreshing, setRefreshing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [toggling, setToggling] = useState(false);
  const [snack, setSnack] = useState<Snack>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [collectionsOpen, setCollectionsOpen] = useState(false);
  const [hasOptionalAiSuggestions, setHasOptionalAiSuggestions] = useState(false);
  const [refineOpen, setRefineOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);

  useEffect(() => {
    void load();
  }, [load]);
  useFocusEffect(
    useCallback(() => {
      void load({ soft: true });
    }, [load])
  );
  useEffect(() => {
    if (!savedMessage) return;
    setSnack({ text: savedMessage });
    navigation.setParams({ savedMessage: undefined });
  }, [navigation, savedMessage]);

  const open = useCallback(
    (section: ItemSection) => navigation.navigate('BusinessItemEditor', { itemId, section }),
    [itemId, navigation]
  );

  const setVisible = useCallback(
    async (next: boolean, withUndo = true) => {
      if (!item) return;
      setToggling(true);
      setItem({ ...item, is_active: next });
      try {
        await businessApi.catalog.updateItem(item.id, { is_active: next });
        setSnack({
          text: next
            ? t('business.itemEdit.visible.shown', 'Customers can see this item.')
            : t('business.itemEdit.visible.hidden', 'Hidden from customers.'),
          undo: withUndo ? () => void setVisible(!next, false) : undefined,
        });
      } catch (e: unknown) {
        setItem({ ...item, is_active: !next });
        setSnack({ text: e instanceof Error ? e.message : t('business.items.updateError', 'Failed to update item') });
      } finally {
        setToggling(false);
      }
    },
    [item, setItem, t]
  );

  const publish = useCallback(async () => {
    setBusy(true);
    try {
      const res = await businessApi.catalog.publishItem(itemId);
      if (!res.success) throw new Error(res.error || 'Publish failed');
      const isApproved = res.data?.item?.moderation_status === 'approved';
      setSnack({
        text: isApproved
          ? t('business.items.moderation.publishLiveSuccess', 'Item is now live')
          : t('business.items.moderation.publishSuccess', 'Item submitted for approval'),
      });
      await load({ soft: true });
    } catch (e: unknown) {
      setSnack({ text: e instanceof Error ? e.message : t('business.items.moderation.publishFailed', 'Could not publish item') });
    } finally {
      setBusy(false);
    }
  }, [itemId, load, t]);

  const toggleFavorite = useCallback(async () => {
    if (!item) return;
    try {
      await businessApi.catalog.setFavorite(item.id, !item.is_favorite);
      setSnack({ text: t('business.items.favoriteUpdated', 'Favorites updated') });
      void load({ soft: true });
    } catch (e: unknown) {
      setSnack({ text: e instanceof Error ? e.message : t('business.items.favoriteUpdateError', 'Failed to update favorites') });
    }
  }, [item, load, t]);

  const remove = useCallback(async () => {
    setDeleteOpen(false);
    try {
      await businessApi.catalog.deleteItem(itemId);
      navigation.goBack();
    } catch (e: unknown) {
      setSnack({ text: e instanceof Error ? e.message : t('business.items.deleteError', 'Failed to delete item') });
    }
  }, [itemId, navigation, t]);

  React.useLayoutEffect(() => {
    navigation.setOptions({
      title: t('business.items.detailTitle', 'Item'),
      headerBackVisible: false,
      headerLeft: () => (
        <Pressable
          onPress={() => navigation.goBack()}
          accessibilityRole="button"
          accessibilityLabel={t('common.back', 'Back')}
          hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
          style={styles.headerBtn}
        >
          <MaterialCommunityIcons name="arrow-left" size={24} color={colors.text.primary} />
        </Pressable>
      ),
      headerRight: () => (
        <Menu
          visible={menuOpen}
          onDismiss={() => setMenuOpen(false)}
          anchor={
            <Pressable
              onPress={() => setMenuOpen(true)}
              accessibilityRole="button"
              accessibilityLabel={t('common.more', 'More')}
              hitSlop={12}
              style={styles.headerBtn}
              testID="item-hub-menu"
            >
              <MaterialCommunityIcons name="dots-vertical" size={24} color={colors.text.primary} />
            </Pressable>
          }
        >
          <Menu.Item leadingIcon="folder-multiple-outline" title={t('business.items.collections.title', 'Collections')} onPress={() => { setMenuOpen(false); setCollectionsOpen(true); }} />
          <Menu.Item leadingIcon="auto-fix" title={t('business.items.refineWithAi.title', 'Refine with AI')} onPress={() => { setMenuOpen(false); setRefineOpen(true); }} />
          <Menu.Item leadingIcon={item?.is_favorite ? 'star' : 'star-outline'} title={t('business.items.favorite', 'Favorite')} onPress={() => { setMenuOpen(false); void toggleFavorite(); }} />
          <Menu.Item leadingIcon="delete-outline" title={t('business.items.deleteItem', 'Delete item')} titleStyle={{ color: colors.error.main }} onPress={() => { setMenuOpen(false); setDeleteOpen(true); }} />
        </Menu>
      ),
    });
  }, [colors.error.main, colors.text.primary, item?.is_favorite, menuOpen, navigation, t, toggleFavorite]);

  useEffect(() => {
    if (!item?.id || item.moderation_status !== 'approved') {
      setHasOptionalAiSuggestions(false);
      return;
    }
    let cancelled = false;
    void fetchBusinessItemAiProposal(item.id)
      .then((res) => {
        if (!cancelled) setHasOptionalAiSuggestions(!!res?.proposal);
      })
      .catch(() => {
        if (!cancelled) setHasOptionalAiSuggestions(false);
      });
    return () => {
      cancelled = true;
    };
  }, [item, item?.id, item?.moderation_status]);

  if (loading && !item) return <ActivityIndicator style={{ marginTop: 48 }} />;
  if (!item) {
    return <Text style={{ padding: 16, color: colors.text.secondary }}>{t('business.items.notFound', 'Item not found')}</Text>;
  }

  const readiness = itemReadiness(item);
  const isDraft = item.moderation_status === 'draft';

  return (
    <>
      <ScrollView
        testID="item-hub"
        style={{ flex: 1, backgroundColor: colors.pageBackground }}
        contentContainerStyle={{ padding: spacing.md, paddingBottom: 40 }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              void load({ soft: true }).finally(() => setRefreshing(false));
            }}
            colors={[colors.primary.main]}
            tintColor={colors.primary.main}
          />
        }
      >
        <ItemRecoverySection
          item={item}
          onChanged={() => load({ soft: true })}
          onEdit={(target) => open(target)}
          onMessage={(text) => setSnack({ text })}
        />
        {item.moderation_status === 'proposal_pending' ||
        (item.moderation_status === 'approved' && hasOptionalAiSuggestions) ? (
          <View style={[styles.banner, { backgroundColor: colors.infoTint, borderRadius: borderRadius.lg, padding: spacing.md, marginBottom: spacing.md }]}>
            <Text variant="bodyMedium" style={{ flex: 1, color: colors.text.primary }}>
              {item.moderation_status === 'approved'
                ? t(
                    'business.items.attention.optionalAiSuggestionsHint',
                    'Your item is approved and live. Optional AI suggestions are ready for your review.'
                  )
                : t('business.items.attention.aiProposalHint', 'AI suggestions are ready for your review.')}
            </Text>
            <Button mode="contained-tonal" compact onPress={() => navigation.navigate('BusinessItemAiProposal', { itemId })}>
              {t('business.items.aiProposal.reviewCta', 'Review AI suggestions')}
            </Button>
          </View>
        ) : null}
        <ItemHubHeader item={item} visible={item.is_active !== false} toggling={toggling} onToggleVisible={(next) => void setVisible(next)} />
        {isDraft ? (
          <ItemReadinessCard readiness={readiness} busy={busy} onPublish={() => void publish()} onOpen={open} />
        ) : null}
        <ItemHubSections item={item} onOpen={open} />
        {flags.reels_enabled ? <ItemDetailReelsSection itemId={item.id} onMessage={(text) => setSnack({ text })} /> : null}
      </ScrollView>

      <ManageItemCollectionsDialog
        visible={collectionsOpen}
        itemId={item.id}
        onDismiss={() => setCollectionsOpen(false)}
        onSaved={() => {
          setSnack({ text: t('business.items.collections.saved', 'Collections updated') });
          void load({ soft: true });
        }}
      />
      <RefineItemWithAiDialog
        visible={refineOpen}
        item={item}
        onDismiss={() => setRefineOpen(false)}
        onApplied={() => {
          setSnack({ text: t('business.items.updated', 'Item updated') });
          void load({ soft: true });
        }}
      />
      <ConfirmActionDialog
        visible={deleteOpen}
        title={t('business.itemEdit.delete.title', 'Delete this item?')}
        message={t('business.itemEdit.delete.body', 'Customers will no longer see it and its stock is removed. To only hide it, turn off "Visible to customers".')}
        cancelLabel={t('common.cancel', 'Cancel')}
        confirmLabel={t('common.delete', 'Delete')}
        destructive
        onDismiss={() => setDeleteOpen(false)}
        onConfirm={() => void remove()}
      />
      <Snackbar
        visible={!!snack}
        onDismiss={() => setSnack(null)}
        duration={4000}
        action={snack?.undo ? { label: t('business.itemEdit.undo', 'Undo'), onPress: snack.undo } : undefined}
      >
        {snack?.text}
      </Snackbar>
    </>
  );
}

export default function BusinessItemDetailScreen(props: Props) {
  return <BusinessItemHub {...props} />;
}

const styles = StyleSheet.create({
  headerBtn: { marginHorizontal: 8, paddingVertical: 4, justifyContent: 'center' },
  banner: { flexDirection: 'row', alignItems: 'center', gap: 12 },
});
