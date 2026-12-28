import { ArrowBack as ArrowBackIcon } from '@mui/icons-material';
import { Alert, Button, Container, Grid, Skeleton, Typography } from '@mui/material';
import { useSnackbar } from 'notistack';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { useUserProfileContext } from '../../contexts/UserProfileContext';
import { useBusinessCatalogScope } from '../../hooks/useBusinessCatalogScope';
import { useBusinessImages } from '../../hooks/useBusinessImages';
import {
  BusinessInventoryItem,
  useBusinessInventory,
} from '../../hooks/useBusinessInventory';
import { useImageEnhancements } from '../../hooks/useImageEnhancements';
import { Item, useItems } from '../../hooks/useItems';
import { ItemImage } from '../../types/image';
import {
  handoffOpenCleanupPending,
  isAiCleanupRunning,
  releaseFinishedCleanupPending,
} from '../../utils/aiCleanupInProgress';
import { orderedItemImages } from '../../utils/orderedItemImages';
import ImageUploadDialog from '../business/ImageUploadDialog';
import ManageDealsDialog from '../business/ManageDealsDialog';
import UpdateInventoryDialog from '../business/UpdateInventoryDialog';
import ItemImageLightbox from '../business/item-view/ItemImageLightbox';
import { ItemRecoverySection } from '../business/item-recovery/ItemRecoverySection';
import { AnyInventory } from '../business/item-view/itemViewHelpers';
import { ItemBasicsDrawer } from '../business/item-edit/ItemBasicsDrawer';
import { ItemDeliveryDrawer } from '../business/item-edit/ItemDeliveryDrawer';
import { ItemHub } from '../business/item-edit/ItemHub';
import { ItemPhotosDrawer } from '../business/item-edit/ItemPhotosDrawer';
import { ItemPriceDrawer } from '../business/item-edit/ItemPriceDrawer';
import { ItemStockDrawer } from '../business/item-edit/ItemStockDrawer';
import { resubmitNote, type ItemSection } from '../business/item-edit/itemEditCopy';
import ConfirmationModal from '../common/ConfirmationModal';
import { useApiClient } from '../../hooks/useApiClient';
import { businessItemsApiParams } from '../../utils/businessItemsApiParams';
import { ManageItemCollectionsDialog } from '../dialogs/ManageItemCollectionsDialog';
import RefineItemWithAiDialog from '../dialogs/RefineItemWithAiDialog';
import SEOHead from '../seo/SEOHead';

export default function ItemViewPage() {
  const { t } = useTranslation();
  const { itemId } = useParams<{ itemId: string }>();
  const location = useLocation();
  const navigate = useNavigate();
  const { profile, updateBusinessAiTokens } = useUserProfileContext();
  const { effectiveBusinessId, canSuperUserActions } = useBusinessCatalogScope();
  const listItem = (location.state as { item?: Item } | null)?.item;

  const [item, setItem] = useState<Item | null>(
    listItem && listItem.id === itemId ? listItem : null
  );
  const [loading, setLoading] = useState(!listItem || listItem.id !== itemId);
  const [error, setError] = useState<string | null>(null);
  const [section, setSection] = useState<ItemSection | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [hasOptionalAiSuggestions, setHasOptionalAiSuggestions] = useState(false);
  const [showUpdateInventoryDialog, setShowUpdateInventoryDialog] =
    useState(false);
  const [selectedInventory, setSelectedInventory] =
    useState<AnyInventory | null>(null);
  const [showImageUploadDialog, setShowImageUploadDialog] = useState(false);
  const [manageDealsInventory, setManageDealsInventory] =
    useState<AnyInventory | null>(null);
  const [showRefineAiDialog, setShowRefineAiDialog] = useState(false);
  const [showCollectionsDialog, setShowCollectionsDialog] = useState(false);
  const [imageLightboxIndex, setImageLightboxIndex] = useState<number | null>(
    null
  );
  const [itemActiveToggling, setItemActiveToggling] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [cleanupPendingIds, setCleanupPendingIds] = useState<ReadonlySet<string>>(
    () => new Set()
  );

  const { enqueueSnackbar } = useSnackbar();
  const apiClient = useApiClient();
  const { cleanupImage } = useBusinessImages();
  const { trackJob, inFlightJobIds } = useImageEnhancements();
  const prevInFlightCountRef = useRef(0);
  const { fetchItemAiProposal,
    fetchSingleItem,
    brands,
    itemSubCategories,
    fetchBrands,
    fetchItemSubCategories,
    updateItem,
    publishItem,
  } = useItems(effectiveBusinessId);
  const { fetchBusinessLocations } = useBusinessInventory(effectiveBusinessId);

  const fetchItemDetails = useCallback(
    async (options?: { silent?: boolean }) => {
      if (!itemId) return;
      if (!options?.silent) setLoading(true);
      setError(null);
      try {
        const foundItem = await fetchSingleItem(itemId);
        if (foundItem) {
          setItem(foundItem);
          return foundItem;
        }
        setError(t('business.inventory.itemNotFound'));
        return null;
      } catch (err) {
        setError(
          err instanceof Error ? err.message : 'Failed to fetch item details'
        );
      } finally {
        setLoading(false);
      }
      return null;
    },
    [itemId, fetchSingleItem, t]
  );

  useEffect(() => {
    if (!itemId) return;
    const hasListPreview = listItem?.id === itemId;
    void fetchItemDetails({ silent: hasListPreview });
  }, [itemId, listItem?.id, fetchItemDetails]);

  useEffect(() => {
    const prev = prevInFlightCountRef.current;
    prevInFlightCountRef.current = inFlightJobIds.length;
    if (prev > 0 && inFlightJobIds.length === 0) {
      void fetchItemDetails({ silent: true }).then((found) => {
        const images = found?.item_images;
        if (!images) return;
        setCleanupPendingIds((pending) =>
          releaseFinishedCleanupPending(pending, images)
        );
      });
    }
  }, [inFlightJobIds.length, fetchItemDetails]);

  useEffect(() => {
    const images = item?.item_images;
    if (!images) return;
    setCleanupPendingIds((pending) => handoffOpenCleanupPending(pending, images));
  }, [item]);

  useEffect(() => {
    if (effectiveBusinessId) {
      fetchBusinessLocations();
    }
  }, [effectiveBusinessId, fetchBusinessLocations]);

  useEffect(() => {
    if (effectiveBusinessId) {
      fetchBrands().catch(() => undefined);
      fetchItemSubCategories().catch(() => undefined);
    }
  }, [effectiveBusinessId, fetchBrands, fetchItemSubCategories]);

  const handleUpdateInventory = (inventory?: AnyInventory) => {
    setSelectedInventory(inventory || null);
    setShowUpdateInventoryDialog(true);
  };

  const handleBack = () => {
    navigate('/business/items');
  };

  const sortedItemImages = useMemo(
    () => orderedItemImages(item?.item_images),
    [item?.item_images]
  );

  const openImageLightbox = useCallback((index: number) => {
    setImageLightboxIndex(index);
  }, []);

  const closeImageLightbox = useCallback(() => {
    setImageLightboxIndex(null);
  }, []);

  const goLightbox = useCallback(
    (delta: number) => {
      setImageLightboxIndex((prev) => {
        if (prev === null || sortedItemImages.length === 0) return prev;
        const n = sortedItemImages.length;
        return (prev + delta + n) % n;
      });
    },
    [sortedItemImages.length]
  );

  const handleToggleItemActive = useCallback(
    async (nextActive: boolean) => {
      if (!item?.id) return;
      if (nextActive && item.moderation_status !== 'approved') {
        enqueueSnackbar(
          t(
            'business.items.moderation.activateRequiresApproval',
            'Item must be approved before it can be activated.'
          ),
          { variant: 'warning' }
        );
        return;
      }
      if (nextActive && sortedItemImages.length < 2) {
        enqueueSnackbar(
          t(
            'business.images.validation.activateMinPhotos',
            'At least {{count}} photos are required to activate this listing.',
            { count: 2 }
          ),
          { variant: 'warning' }
        );
        return;
      }
      setItemActiveToggling(true);
      try {
        await updateItem(item.id, { is_active: nextActive }, { skipRefetch: true });
        setItem((prev) => (prev ? { ...prev, is_active: nextActive } : prev));
        enqueueSnackbar(
          t('business.items.activeStatusUpdated', 'Listing status updated'),
          { variant: 'success' }
        );
      } catch (error: any) {
        enqueueSnackbar(error?.message || t('common.error', 'Something went wrong'), {
          variant: 'error',
        });
      } finally {
        setItemActiveToggling(false);
      }
    },
    [
      sortedItemImages.length,
      enqueueSnackbar,
      item?.id,
      item?.moderation_status,
      t,
      updateItem,
    ]
  );

  const handlePublishItem = useCallback(async () => {
    if (!item?.id) return;
    setPublishing(true);
    try {
      const published = await publishItem(item.id);
      const isApproved = published?.moderation_status === 'approved';
      setItem((prev) =>
        prev
          ? {
              ...prev,
              moderation_status: published?.moderation_status ?? 'pending',
              is_active: isApproved,
            }
          : prev
      );
      enqueueSnackbar(
        isApproved
          ? t('business.items.moderation.publishLiveSuccess', 'Item is now live')
          : t(
              'business.items.moderation.publishSuccess',
              'Item submitted for approval'
            ),
        { variant: 'success' }
      );
    } catch (error: any) {
      enqueueSnackbar(
        error?.message ||
          t('business.items.moderation.publishFailed', 'Could not publish item'),
        { variant: 'error' }
      );
    } finally {
      setPublishing(false);
    }
  }, [enqueueSnackbar, item?.id, publishItem, t]);

  const handleOpenItemImageCleanup = useCallback(
    async (img: ItemImage, kind: 'ai' | 'rembg' = 'ai') => {
      if (img.is_url_imported) {
        enqueueSnackbar(
          t(
            'business.urlImport.noAiCleanupNote',
            'Original product photos are kept as-is — AI cleanup isn’t available for URL imports'
          ),
          { variant: 'info' }
        );
        return;
      }
      if (kind === 'ai' && img.is_ai_cleaned) {
        enqueueSnackbar(
          t('business.images.cleanup.alreadyCleaned', 'Image was already cleaned with AI'),
          { variant: 'info' }
        );
        return;
      }
      if (isAiCleanupRunning(img, cleanupPendingIds)) {
        enqueueSnackbar(
          t(
            'business.images.cleanup.inProgress',
            'Cleanup is already running for this photo'
          ),
          { variant: 'info' }
        );
        return;
      }
      enqueueSnackbar(
        t('business.aiImageCleanup.enhancing', 'Enhancing…'),
        { variant: 'info' }
      );
      const result = await cleanupImage(img.id, kind);
      if (!result?.jobId) {
        enqueueSnackbar(
          t('business.images.cleanup.error', 'Failed to cleanup image'),
          { variant: 'error' }
        );
        return;
      }
      setCleanupPendingIds((prev) => new Set(prev).add(img.id));
      if (typeof result.ai_tokens_remaining === 'number') {
        updateBusinessAiTokens(result.ai_tokens_remaining);
      }
      trackJob(result.jobId);
      void fetchItemDetails();
    },
    [
      cleanupImage,
      cleanupPendingIds,
      enqueueSnackbar,
      fetchItemDetails,
      t,
      trackJob,
      updateBusinessAiTokens,
    ]
  );

  useEffect(() => {
    if (imageLightboxIndex === null) return undefined;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft') goLightbox(-1);
      if (e.key === 'ArrowRight') goLightbox(1);
      if (e.key === 'Escape') closeImageLightbox();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [imageLightboxIndex, goLightbox, closeImageLightbox]);

  const handleDelete = async () => {
    if (!item?.id) return;
    setDeleting(true);
    try {
      await apiClient.delete('/business-items/' + item.id, businessItemsApiParams(effectiveBusinessId));
      enqueueSnackbar(t('business.itemEdit.deleted', 'Item deleted'), { variant: 'success' });
      navigate('/business/items');
    } catch (error: any) {
      enqueueSnackbar(error?.message || t('common.error', 'Something went wrong'), { variant: 'error' });
    } finally {
      setDeleting(false);
      setDeleteOpen(false);
    }
  };

  const handleToggleFavorite = async () => {
    if (!item?.id) return;
    const favorited = !item.is_favorite;
    try {
      await apiClient.put(
        `/business-items/items/${item.id}/favorite`,
        { favorited },
        businessItemsApiParams(effectiveBusinessId)
      );
      setItem((prev) => (prev ? { ...prev, is_favorite: favorited } : prev));
      enqueueSnackbar(t('business.items.favoriteUpdated', 'Favorites updated'), { variant: 'success' });
    } catch {
      enqueueSnackbar(t('business.items.favoriteUpdateError', 'Failed to update favorites'), { variant: 'error' });
    }
  };

  const closeSection = () => setSection(null);
  const savedSection = (message: string) => {
    setSection(null);
    enqueueSnackbar(message, { variant: 'success' });
    void fetchItemDetails({ silent: true });
  };
  const openSection = (next: ItemSection) => setSection(next);

  useEffect(() => {
    if (!item?.id || item.moderation_status !== 'approved') {
      setHasOptionalAiSuggestions(false);
      return;
    }
    let cancelled = false;
    void fetchItemAiProposal(item.id)
      .then((res) => {
        if (!cancelled) setHasOptionalAiSuggestions(!!res?.proposal);
      })
      .catch(() => {
        if (!cancelled) setHasOptionalAiSuggestions(false);
      });
    return () => {
      cancelled = true;
    };
  }, [item?.id, item?.moderation_status, fetchItemAiProposal]);

  if (loading) {
    return (
      <Container maxWidth="lg" sx={{ py: { xs: 2, md: 4 } }}>
        <Grid container spacing={3}>
          <Grid size={{ xs: 12, md: 8 }}>
            <Skeleton variant="rectangular" height={120} sx={{ borderRadius: 2, mb: 2 }} />
            <Skeleton variant="rectangular" height={360} sx={{ borderRadius: 2 }} />
          </Grid>
          <Grid size={{ xs: 12, md: 4 }}>
            <Skeleton variant="rectangular" height={300} sx={{ borderRadius: 2 }} />
          </Grid>
        </Grid>
      </Container>
    );
  }

  if (error || !item) {
    return (
      <Container maxWidth="lg" sx={{ py: { xs: 2, md: 4 } }}>
        <Alert severity="error" sx={{ mb: 2 }}>
          {error || t('business.inventory.itemNotFound')}
        </Alert>
        <Button variant="outlined" startIcon={<ArrowBackIcon />} onClick={handleBack}>
          {t('common.back')}
        </Button>
      </Container>
    );
  }

  const note = resubmitNote(t, item);

  return (
    <Container maxWidth="lg" sx={{ py: { xs: 2, md: 3 } }}>
      <SEOHead
        title={item.name}
        description={item.description}
        keywords={`${item.name}, ${item.brand?.name || ''}, ${item.item_sub_category?.name || ''}`}
      />

      <ItemHub
        item={item}
        images={sortedItemImages}
        toggling={itemActiveToggling}
        publishing={publishing}
        onBack={handleBack}
        onToggleVisible={(next) => void handleToggleItemActive(next)}
        onPublish={() => void handlePublishItem()}
        onOpen={openSection}
        onOpenPhoto={openImageLightbox}
        onPreview={() => window.open(`/items/${item.id}`, '_blank', 'noopener')}
        onCollections={() => setShowCollectionsDialog(true)}
        onToggleFavorite={() => void handleToggleFavorite()}
        onRefine={() => setShowRefineAiDialog(true)}
        onDelete={() => setDeleteOpen(true)}
        topSlot={
          <>
            <ItemRecoverySection
              item={item}
              onItemUpdated={() => fetchItemDetails({ silent: true })}
              onEdit={() => setSection('basics')}
            />
            {item.moderation_status === 'proposal_pending' ||
            (item.moderation_status === 'approved' && hasOptionalAiSuggestions) ? (
              <Alert
                severity="info"
                action={
                  <Button color="inherit" size="small" onClick={() => navigate(`/business/items/${item.id}/ai-proposal`)}>
                    {t('business.items.aiProposal.reviewCta', 'Review AI suggestions')}
                  </Button>
                }
              >
                <Typography variant="body2">
                  {item.moderation_status === 'approved'
                    ? t(
                        'business.items.attention.optionalAiSuggestionsHint',
                        'Your item is approved and live. Optional AI suggestions are ready for your review.'
                      )
                    : t('business.items.attention.aiProposalHint', 'AI suggestions are ready for your review.')}
                </Typography>
              </Alert>
            ) : null}
          </>
        }
      />

      <ItemPhotosDrawer
        open={section === 'photos'}
        images={sortedItemImages}
        itemName={item.name}
        aiTokens={profile?.business?.ai_tokens ?? 0}
        cleanupPendingIds={cleanupPendingIds}
        note={note}
        onClose={closeSection}
        onSaved={() => savedSection(t('business.itemEdit.photosSaved', 'Photos saved'))}
        onCleanup={(img, kind) => void handleOpenItemImageCleanup(img, kind)}
        onAddPhotos={() => setShowImageUploadDialog(true)}
      />

      <ItemBasicsDrawer
        open={section === 'basics'}
        item={item}
        brands={brands}
        note={note}
        onClose={closeSection}
        onSaved={() => savedSection(t('business.itemEdit.detailsSaved', 'Details saved'))}
        updateItem={(id, data) => updateItem(id, data, { skipRefetch: true })}
      />

      <ItemDeliveryDrawer
        open={section === 'delivery'}
        item={item}
        note={note}
        homeCountry={profile?.country ?? null}
        onClose={closeSection}
        onSaved={() => savedSection(t('business.itemEdit.delivery.saved', 'Delivery & payment saved'))}
        updateItem={(id, data) => updateItem(id, data, { skipRefetch: true })}
      />

      <ItemPriceDrawer
        open={section === 'price'}
        item={item}
        businessId={effectiveBusinessId}
        note={note}
        onClose={closeSection}
        onSaved={() => savedSection(t('business.itemEdit.price.saved', 'Prices saved'))}
        onReload={() => void fetchItemDetails({ silent: true })}
        onMessage={(message, variant = 'success') => enqueueSnackbar(message, { variant })}
        updateItem={(id, data) => updateItem(id, data, { skipRefetch: true })}
      />

      <ItemStockDrawer
        open={section === 'stock'}
        item={item}
        businessId={effectiveBusinessId}
        canSuperUserActions={canSuperUserActions}
        onClose={closeSection}
        onSaved={() => savedSection(t('business.itemEdit.stock.saved', 'Stock saved'))}
        onReload={() => void fetchItemDetails({ silent: true })}
        onMessage={(message, variant = 'success') => enqueueSnackbar(message, { variant })}
        onAddLocation={() => handleUpdateInventory()}
        onMoreSettings={(id) => {
          const row = item.business_inventories?.find((inv) => inv.id === id);
          if (row) handleUpdateInventory(row as AnyInventory);
        }}
        onManageDeals={(id) => {
          const row = item.business_inventories?.find((inv) => inv.id === id);
          if (row) setManageDealsInventory(row as AnyInventory);
        }}
      />

      <ConfirmationModal
        open={deleteOpen}
        title={t('business.itemEdit.delete.title', 'Delete this item?')}
        message={t(
          'business.itemEdit.delete.body',
          'Customers will no longer see it and its stock is removed. To only hide it, turn off “Visible to customers”.'
        )}
        confirmText={t('business.itemEdit.deleteItem', 'Delete item')}
        cancelText={t('business.itemEdit.cancel', 'Cancel')}
        confirmColor="error"
        loading={deleting}
        onConfirm={() => void handleDelete()}
        onCancel={() => setDeleteOpen(false)}
      />

      <ItemImageLightbox
        images={sortedItemImages}
        index={imageLightboxIndex}
        itemName={item.name}
        onClose={closeImageLightbox}
        onNavigate={goLightbox}
      />

      <UpdateInventoryDialog
        open={showUpdateInventoryDialog}
        onClose={() => setShowUpdateInventoryDialog(false)}
        businessId={effectiveBusinessId}
        item={item}
        selectedInventory={selectedInventory}
        onInventoryUpdated={() => {
          void fetchItemDetails({ silent: true });
        }}
      />

      <ImageUploadDialog
        open={showImageUploadDialog}
        onClose={(refresh) => {
          setShowImageUploadDialog(false);
          if (refresh) {
            void fetchItemDetails({ silent: true });
          }
        }}
        itemId={itemId || ''}
        itemName={item?.name || ''}
      />

      <ManageDealsDialog
        open={Boolean(manageDealsInventory)}
        onClose={() => setManageDealsInventory(null)}
        inventoryItem={(manageDealsInventory as unknown as BusinessInventoryItem) || null}
        businessId={effectiveBusinessId}
      />

      <RefineItemWithAiDialog
        open={showRefineAiDialog}
        item={item}
        brands={brands}
        itemSubCategories={itemSubCategories}
        onClose={() => setShowRefineAiDialog(false)}
        onApplied={() => {
          void fetchItemDetails({ silent: true });
        }}
        updateItem={updateItem}
      />

      <ManageItemCollectionsDialog
        open={showCollectionsDialog}
        itemId={itemId ?? null}
        businessId={effectiveBusinessId}
        onClose={() => setShowCollectionsDialog(false)}
        onSaved={() => {
          void fetchItemDetails({ silent: true });
        }}
      />
    </Container>
  );
}
