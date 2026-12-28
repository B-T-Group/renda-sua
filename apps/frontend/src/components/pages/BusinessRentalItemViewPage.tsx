import { ArrowBack as ArrowBackIcon, Edit as EditIcon } from '@mui/icons-material';
import {
  Alert,
  Box,
  Button,
  Chip,
  Divider,
  Paper,
  Stack,
  Typography,
} from '@mui/material';
import { useSnackbar } from 'notistack';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useParams } from 'react-router-dom';
import { useUserProfileContext } from '../../contexts/UserProfileContext';
import {
  useRentalApi,
  type BusinessRentalItemActivityStats,
  type BusinessRentalItemDetail,
} from '../../hooks/useRentalApi';
import { renderRichTextToHtml } from '../../utils/richText';
import LoadingPage from '../common/LoadingPage';
import { RentalItemActivityStatsStrip } from '../rentals/RentalItemActivityStatsStrip';
import RentalListingModerationStatusChip from '../rentals/RentalListingModerationStatusChip';
import { TakeHomePublishDialog } from '../rentals/TakeHomePublishDialog';
import SEOHead from '../seo/SEOHead';

const BusinessRentalItemViewPage: React.FC = () => {
  const { t } = useTranslation();
  const { enqueueSnackbar } = useSnackbar();
  const { itemId } = useParams<{ itemId: string }>();
  const navigate = useNavigate();
  const { profile } = useUserProfileContext();
  const businessId = profile?.business?.id;
  const {
    fetchBusinessRentalItem,
    fetchBusinessRentalItemActivity,
    publishBusinessRentalListing,
    fetchBusinessAiProposal,
  } = useRentalApi();
  const [item, setItem] = useState<BusinessRentalItemDetail | null>(null);
  const [stats, setStats] = useState<BusinessRentalItemActivityStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [publishingId, setPublishingId] = useState<string | null>(null);
  const [publishTakeHomeId, setPublishTakeHomeId] = useState<string | null>(null);
  // Approved listings can carry optional AI suggestions; ask only for those.
  const [optionalSuggestionListingIds, setOptionalSuggestionListingIds] =
    useState<ReadonlySet<string>>(() => new Set());

  const load = useCallback(async () => {
    if (!itemId) return;
    const [next, activity] = await Promise.all([
      fetchBusinessRentalItem(itemId),
      fetchBusinessRentalItemActivity(itemId, { scope: 'all', limit: 1 }),
    ]);
    setItem(next);
    setStats(activity?.stats ?? null);
  }, [fetchBusinessRentalItem, fetchBusinessRentalItemActivity, itemId]);

  useEffect(() => {
    if (!businessId || !itemId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    void load().finally(() => setLoading(false));
  }, [businessId, itemId, load]);

  const approvedListingIdsKey = (item?.rental_location_listings ?? [])
    .filter((l) => !l.deleted_at && l.moderation_status === 'approved')
    .map((l) => l.id)
    .join(',');

  useEffect(() => {
    const ids = approvedListingIdsKey ? approvedListingIdsKey.split(',') : [];
    if (ids.length === 0) {
      setOptionalSuggestionListingIds(new Set());
      return;
    }
    let cancelled = false;
    void Promise.all(
      ids.map((id) =>
        fetchBusinessAiProposal(id)
          .then((res) => (res?.proposal ? id : null))
          .catch(() => null)
      )
    ).then((found) => {
      if (!cancelled) {
        setOptionalSuggestionListingIds(
          new Set(found.filter((id): id is string => !!id))
        );
      }
    });
    return () => {
      cancelled = true;
    };
  }, [approvedListingIdsKey, fetchBusinessAiProposal]);

  const publishListing = useCallback(
    async (listingId: string, takeHomeAcknowledged?: boolean) => {
      if (item?.operation_mode === 'take_home' && takeHomeAcknowledged !== true) {
        setPublishTakeHomeId(listingId);
        return;
      }
      setPublishingId(listingId);
      try {
        const res = await publishBusinessRentalListing(
          listingId,
          takeHomeAcknowledged === true
        );
        if (!res?.success) {
          throw new Error('Publish failed');
        }
        enqueueSnackbar(
          t(
            'business.rentals.moderation.publishSuccess',
            'Listing submitted for approval'
          ),
          { variant: 'success' }
        );
        await load();
      } catch (e: any) {
        enqueueSnackbar(
          e?.message ||
            t(
              'business.rentals.moderation.publishFailed',
              'Could not publish listing'
            ),
          { variant: 'error' }
        );
      } finally {
        setPublishingId(null);
      }
    },
    [enqueueSnackbar, item?.operation_mode, load, publishBusinessRentalListing, t]
  );

  const coverImage = item?.rental_item_images?.[0]?.image_url ?? '';
  const renderedDescription = useMemo(
    () => renderRichTextToHtml(item?.description ?? ''),
    [item?.description]
  );

  if (!businessId) {
    return (
      <Typography sx={{ p: 3 }}>
        {t('business.dashboard.noBusinessProfile')}
      </Typography>
    );
  }

  if (loading) {
    return <LoadingPage message={t('common.loading', 'Loading...')} showProgress />;
  }

  if (!item) {
    return (
      <Box sx={{ p: 2 }}>
        <Button
          startIcon={<ArrowBackIcon />}
          onClick={() => navigate('/business/rentals/catalog')}
          sx={{ mb: 2 }}
        >
          {t('business.rentals.backToCatalog', 'Back to rentals')}
        </Button>
        <Typography>{t('business.rentals.loadError', 'Could not load this rental.')}</Typography>
      </Box>
    );
  }

  return (
    <>
      <SEOHead title={t('business.rentals.previewItemTitle', 'Preview rental')} />
      <Box sx={{ p: 2, maxWidth: 900, mx: 'auto' }}>
        <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 2 }}>
          <Button
            startIcon={<ArrowBackIcon />}
            onClick={() => navigate('/business/rentals/catalog')}
          >
            {t('business.rentals.backToCatalog', 'Back to rentals')}
          </Button>
          <Button
            variant="outlined"
            onClick={() => navigate(`/business/rentals/items/${item.id}/activity`)}
          >
            {t('business.rentals.activity.seeRentals', 'See rentals')}
          </Button>
          <Button
            variant="contained"
            startIcon={<EditIcon />}
            disabled={!!item.deleted_at}
            onClick={() => navigate(`/business/rentals/items/${item.id}/edit`)}
          >
            {t('business.rentals.edit', 'Edit')}
          </Button>
        </Stack>

        {item.deleted_at ? (
          <Alert severity="info" sx={{ mb: 2 }}>
            {t(
              'business.rentals.softDelete.itemRemovedBanner',
              'This rental was removed from the catalog. Editing is disabled.'
            )}
          </Alert>
        ) : null}

        <Paper sx={{ overflow: 'hidden', borderRadius: 2 }}>
          {coverImage ? (
            <Box
              sx={{
                width: '100%',
                bgcolor: 'action.hover',
                display: 'flex',
                justifyContent: 'center',
                alignItems: 'center',
                py: { xs: 1, md: 1.5 },
              }}
            >
              <Box
                component="img"
                src={coverImage}
                alt={item.name}
                sx={{
                  maxWidth: '100%',
                  maxHeight: 'min(85vh, 1400px)',
                  width: 'auto',
                  height: 'auto',
                  objectFit: 'contain',
                  display: 'block',
                }}
              />
            </Box>
          ) : (
            <Box
              sx={{
                width: '100%',
                minHeight: { xs: 180, md: 220 },
                bgcolor: 'action.hover',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Typography color="text.secondary">
                {t('rentals.noImage', 'No image')}
              </Typography>
            </Box>
          )}
          <Box sx={{ p: { xs: 2, md: 3 } }}>
            <Typography variant="h4" sx={{ fontWeight: 700 }}>
              {item.name}
            </Typography>
            <Stack direction="row" spacing={1} sx={{ mt: 1.25, mb: 2 }} flexWrap="wrap">
              <Chip
                size="small"
                label={t('business.rentals.imageCount', 'Images: {{count}}', {
                  count: item.rental_item_images.length,
                })}
              />
              <Chip
                size="small"
                label={item.is_active ? t('common.active', 'Active') : t('common.inactive', 'Inactive')}
                color={item.is_active ? 'success' : 'default'}
              />
            </Stack>
            {item.operation_mode === 'take_home' ? (
              <Alert severity="warning" sx={{ mb: 2 }}>
                {t(
                  'business.rentals.takeHomeDisclaimer',
                  'Only list items you’re comfortable letting someone take away and use without you. Choose safe, working items that are easy to replace. If the item needs a trained operator, choose “With an operator.” Payment does not guarantee compensation for loss or damage.'
                )}
              </Alert>
            ) : null}

            {stats ? (
              <Box sx={{ mb: 2 }}>
                <RentalItemActivityStatsStrip stats={stats} />
                <Button
                  sx={{ mt: 1 }}
                  onClick={() => navigate(`/business/rentals/items/${item.id}/activity`)}
                >
                  {t('business.rentals.activity.seeRentals', 'See rentals')}
                </Button>
              </Box>
            ) : null}

            <Typography variant="subtitle1" sx={{ fontWeight: 600, mb: 1 }}>
              {t('common.description', 'Description')}
            </Typography>
            <Box
              sx={{
                '& code': { bgcolor: 'action.hover', px: 0.5, borderRadius: 0.5 },
                '& blockquote': {
                  borderLeft: '3px solid',
                  borderColor: 'divider',
                  pl: 1.5,
                  m: 0,
                  color: 'text.secondary',
                },
              }}
              dangerouslySetInnerHTML={{ __html: renderedDescription }}
            />

            <Divider sx={{ my: 2 }} />
            <Typography variant="subtitle1" sx={{ fontWeight: 600, mb: 1 }}>
              {t('business.rentals.listingsSection', 'Location listings')}
            </Typography>
            <Stack spacing={1.5}>
              {item.rental_location_listings.map((listing) => (
                <Paper key={listing.id} variant="outlined" sx={{ p: 1.5 }}>
                  <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap">
                    <Typography sx={{ fontWeight: 600 }}>
                      {listing.business_location?.name ??
                        t('business.rentals.location', 'Location')}
                    </Typography>
                    {!listing.deleted_at ? (
                      <RentalListingModerationStatusChip
                        status={listing.moderation_status}
                        rentalImageIds={item.rental_item_images.map((img) => img.id)}
                      />
                    ) : null}
                  </Stack>
                  {listing.deleted_at ? (
                    <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
                      {t(
                        'business.rentals.softDelete.listingRemovedBanner',
                        'This listing was removed.'
                      )}
                    </Typography>
                  ) : (
                    <>
                      <Typography variant="body2" color="text.secondary">
                        {t('business.rentals.pricePerHour', 'Price per hour')}:{' '}
                        {listing.base_price_per_hour} {item.currency}
                      </Typography>
                      <Typography variant="body2" color="text.secondary">
                        {t('business.rentals.pricePerDay', 'Full day price (daily rate)')}:{' '}
                        {listing.base_price_per_day} {item.currency}
                      </Typography>
                      {listing.moderation_status === 'draft' ? (
                        <Button
                          size="small"
                          variant="contained"
                          sx={{ mt: 1 }}
                          disabled={publishingId === listing.id}
                          onClick={() => void publishListing(listing.id)}
                        >
                          {t('business.rentals.publishListing', 'Publish listing')}
                        </Button>
                      ) : null}
                      {listing.moderation_status === 'proposal_pending' ||
                      optionalSuggestionListingIds.has(listing.id) ? (
                        <Button
                          size="small"
                          variant="contained"
                          sx={{ mt: 1 }}
                          onClick={() =>
                            navigate(
                              `/business/rentals/listings/${listing.id}/ai-proposal`
                            )
                          }
                        >
                          {t(
                            'business.rentals.aiProposal.reviewCta',
                            'Review AI suggestions'
                          )}
                        </Button>
                      ) : null}
                    </>
                  )}
                </Paper>
              ))}
            </Stack>
          </Box>
        </Paper>
      </Box>
      <TakeHomePublishDialog
        open={!!publishTakeHomeId}
        onClose={() => setPublishTakeHomeId(null)}
        onConfirm={() => {
          const id = publishTakeHomeId;
          setPublishTakeHomeId(null);
          if (id) void publishListing(id, true);
        }}
      />
    </>
  );
};

export default BusinessRentalItemViewPage;
