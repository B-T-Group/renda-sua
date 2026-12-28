import {
  ArrowBack as ArrowBackIcon,
  Visibility as VisibilityIcon,
} from '@mui/icons-material';
import {
  Alert,
  Box,
  Button,
  FormControlLabel,
  Paper,
  Stack,
  Switch,
  TextField,
  Typography,
} from '@mui/material';
import { useSnackbar } from 'notistack';
import React, { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link as RouterLink, useNavigate, useParams } from 'react-router-dom';
import { InspectionOptInCard } from '../rentals/InspectionOptInCard';
import { RentalModeSwitches } from '../rentals/RentalModeSwitches';
import { RentalOperationModeFields, type RentalOperationMode } from '../rentals/RentalOperationModeFields';
import { TakeHomePublishDialog } from '../rentals/TakeHomePublishDialog';
import { useClientFlags } from '../../hooks/useClientFlags';
import { useUserProfileContext } from '../../contexts/UserProfileContext';
import { useBusinessLockedCurrency } from '../../hooks/useBusinessLockedCurrency';
import {
  useRentalApi,
  type BusinessRentalItemDetail,
  type BusinessRentalListingDetail,
  type UpdateBusinessRentalItemBody,
  type UpdateBusinessRentalListingBody,
} from '../../hooks/useRentalApi';
import RentalCategoryAutocomplete from '../business/RentalCategoryAutocomplete';
import ConfirmationModal from '../common/ConfirmationModal';
import { TagsInput } from '../common/TagsInput';
import LoadingPage from '../common/LoadingPage';
import RentalListingModerationStatusChip from '../rentals/RentalListingModerationStatusChip';
import { RichTextEditor } from '../common/RichTextEditor';
import SEOHead from '../seo/SEOHead';
import { depositOnSave, showsCardDeposit } from '../../utils/rentals/cardDeposit';
import { formatConfirmationMoney } from '../../utils/rentals/confirmationFormat';
import { listingReservationFee } from '../../utils/rentals/reservationFee';
import { bufferHoursText, parseBufferHours } from '../../utils/rentals/rentalBufferInputs';
import { ListingBufferOverrideFields } from '../rentals/ListingBufferOverrideFields';

function rentalDeleteErrorMessage(error: unknown, fallback: string): string {
  const err = error as { response?: { data?: { message?: string | string[] } } };
  const m = err?.response?.data?.message;
  if (typeof m === 'string') return m;
  if (Array.isArray(m) && m.length) return String(m[0]);
  return fallback;
}

interface ListingFormState {
  base_price_per_hour: string;
  base_price_per_day: string;
  offers_daily: boolean;
  offers_hourly: boolean;
  security_deposit_amount: string;
  reservation_fee_enabled: boolean;
  min_rental_hours: string;
  max_rental_hours: string;
  units_available: string;
  pickup_window_hours: string;
  return_buffer_hours: string;
  pickup_instructions: string;
  dropoff_instructions: string;
  is_active: boolean;
  weekly_availability: Array<{
    weekday: number;
    is_available: boolean;
    start_time: string | null;
    end_time: string | null;
  }>;
}

function listingFormsFromDetail(
  item: BusinessRentalItemDetail
): Record<string, ListingFormState> {
  const out: Record<string, ListingFormState> = {};
  for (const l of item.rental_location_listings) {
    out[l.id] = {
      base_price_per_hour: String(l.base_price_per_hour),
      base_price_per_day: String(l.base_price_per_day ?? ''),
      offers_daily: l.offers_daily !== false,
      offers_hourly: l.offers_hourly !== false,
      security_deposit_amount:
        l.security_deposit_amount != null ? String(l.security_deposit_amount) : '',
      reservation_fee_enabled: l.reservation_fee_enabled === true,
      min_rental_hours: String(l.min_rental_hours),
      max_rental_hours: l.max_rental_hours != null ? String(l.max_rental_hours) : '',
      units_available: String(l.units_available),
      pickup_window_hours: bufferHoursText(l.pickup_window_hours),
      return_buffer_hours: bufferHoursText(l.return_buffer_hours),
      pickup_instructions: l.pickup_instructions ?? '',
      dropoff_instructions: l.dropoff_instructions ?? '',
      is_active: l.is_active,
      weekly_availability: l.weekly_availability ?? [],
    };
  }
  return out;
}

function buildItemUpdateBody(
  name: string,
  desc: string,
  cat: string,
  tags: string[],
  currency: string,
  itemActive: boolean,
  operationMode: RentalOperationMode,
  takeHomeAck: boolean
): UpdateBusinessRentalItemBody {
  return {
    name: name.trim(),
    description: desc.trim(),
    rental_category_id: cat,
    tags,
    currency: currency.trim() || 'XAF',
    is_active: itemActive,
    operation_mode: operationMode,
    take_home_acknowledged: operationMode === 'take_home' && takeHomeAck,
  };
}

function buildListingUpdateBody(
  f: ListingFormState,
  currency: string
): UpdateBusinessRentalListingBody | null {
  const parsed = parsePriceFields(f, currency);
  const pickupWindow = parseBufferHours(f.pickup_window_hours, 1);
  const returnBuffer = parseBufferHours(f.return_buffer_hours, 0);
  if (!parsed || pickupWindow === undefined || returnBuffer === undefined) return null;
  if (!f.offers_daily && !f.offers_hourly) return null;
  if (f.offers_hourly && !(parsed.base_price_per_hour > 0)) return null;
  if (f.offers_daily && !(parsed.base_price_per_day > 0)) return null;
  return {
    ...parsed,
    offers_daily: f.offers_daily,
    offers_hourly: f.offers_hourly,
    reservation_fee_enabled: f.reservation_fee_enabled,
    pickup_instructions: f.pickup_instructions.trim(),
    dropoff_instructions: f.dropoff_instructions.trim(),
    is_active: f.is_active,
    weekly_availability: f.weekly_availability,
    pickup_window_hours: pickupWindow,
    return_buffer_hours: returnBuffer,
  };
}

function parsePriceFields(f: ListingFormState, currency: string): {
  base_price_per_hour: number;
  base_price_per_day: number;
  security_deposit_amount?: number;
  min_rental_hours: number;
  max_rental_hours: number | null;
  units_available: number;
} | null {
  const base = Number(f.base_price_per_hour);
  const day = Number(f.base_price_per_day);
  const deposit = depositOnSave(currency, f.security_deposit_amount, base, {
    daily: day,
    offersHourly: f.offers_hourly,
  });
  const minD = Number(f.min_rental_hours);
  const maxRaw = f.max_rental_hours.trim();
  const maxD = maxRaw === '' ? null : Number(maxRaw);
  const units = Number(f.units_available);
  if (Number.isNaN(base) || base < 0) return null;
  if (Number.isNaN(day) || day < 0) return null;
  if (deposit !== undefined && (Number.isNaN(deposit) || deposit < 0)) return null;
  if (Number.isNaN(minD) || minD < 1) return null;
  if (maxD !== null && (Number.isNaN(maxD) || maxD < 1)) return null;
  if (maxD !== null && maxD < minD) return null;
  if (Number.isNaN(units) || units < 1) return null;
  return {
    base_price_per_hour: base,
    base_price_per_day: day,
    ...(deposit !== undefined ? { security_deposit_amount: deposit } : {}),
    min_rental_hours: minD,
    max_rental_hours: maxD,
    units_available: units,
  };
}

const BusinessRentalItemEditPage: React.FC = () => {
  const { t, i18n } = useTranslation();
  const { itemId } = useParams<{ itemId: string }>();
  const navigate = useNavigate();
  const { enqueueSnackbar } = useSnackbar();
  const { profile } = useUserProfileContext();
  const businessId = profile?.business?.id;
  const { lockedCurrency } = useBusinessLockedCurrency(businessId);
  const { flags } = useClientFlags();
  const pilotOn = flags.rentals_v1_pilot_enabled;
  const {
    fetchBusinessRentalItem,
    updateBusinessRentalItem,
    updateBusinessRentalListing,
    publishBusinessRentalListing,
    deleteBusinessRentalListing,
    deleteBusinessRentalItem,
    fetchBusinessAiProposal,
  } = useRentalApi();

  const [item, setItem] = useState<BusinessRentalItemDetail | null>(null);
  const [loading, setLoading] = useState(true);
  // Approved listings can carry optional AI suggestions; ask only for those.
  const [optionalSuggestionListingIds, setOptionalSuggestionListingIds] =
    useState<ReadonlySet<string>>(() => new Set());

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
  const [name, setName] = useState('');
  const [desc, setDesc] = useState('');
  const [cat, setCat] = useState('');
  const [tags, setTags] = useState<string[]>([]);
  const [itemActive, setItemActive] = useState(true);
  const [operationMode, setOperationMode] =
    useState<RentalOperationMode>('business_operated');
  const [takeHomeAck, setTakeHomeAck] = useState(false);
  const [publishTakeHomeId, setPublishTakeHomeId] = useState<string | null>(null);
  const [listingForms, setListingForms] = useState<Record<string, ListingFormState>>(
    {}
  );
  const [savingItem, setSavingItem] = useState(false);
  const [savingListingId, setSavingListingId] = useState<string | null>(null);
  const [publishingListingId, setPublishingListingId] = useState<string | null>(
    null
  );
  const [listingDeleteId, setListingDeleteId] = useState<string | null>(null);
  const [itemDeleteOpen, setItemDeleteOpen] = useState(false);
  const [deleteLoading, setDeleteLoading] = useState(false);

  const reload = useCallback(async () => {
    if (!itemId) return;
    const next = await fetchBusinessRentalItem(itemId);
    setItem(next);
    if (next) {
      setName(next.name);
      setDesc(next.description ?? '');
      setCat(next.rental_category_id);
      setTags(next.tags ?? []);
      setItemActive(next.is_active);
      setOperationMode(
        next.operation_mode === 'take_home' ? 'take_home' : 'business_operated'
      );
      setTakeHomeAck(next.take_home_acknowledged === true);
      setListingForms(listingFormsFromDetail(next));
    }
  }, [fetchBusinessRentalItem, itemId]);

  useEffect(() => {
    if (!businessId || !itemId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    void reload().finally(() => setLoading(false));
  }, [businessId, itemId, reload]);

  const patchListingForm = useCallback(
    (listingId: string, patch: Partial<ListingFormState>) => {
      setListingForms((prev) => ({
        ...prev,
        [listingId]: { ...prev[listingId], ...patch },
      }));
    },
    []
  );

  const saveItem = useCallback(async () => {
    if (!itemId || !name.trim()) {
      enqueueSnackbar(t('business.rentals.nameRequired', 'Name is required'), {
        variant: 'warning',
      });
      return;
    }
    if (operationMode === 'take_home' && !takeHomeAck) {
      enqueueSnackbar(
        t(
          'business.rentals.takeHomeConfirmRequired',
          'Confirm the take-home disclaimer before continuing.'
        ),
        { variant: 'warning' }
      );
      return;
    }
    setSavingItem(true);
    try {
      const body = buildItemUpdateBody(
        name,
        desc,
        cat,
        tags,
        lockedCurrency,
        itemActive,
        operationMode,
        takeHomeAck
      );
      await updateBusinessRentalItem(itemId, body);
      enqueueSnackbar(t('business.rentals.itemSaved', 'Rental item saved'), {
        variant: 'success',
      });
      await reload();
    } catch (error: any) {
      const msg =
        error?.response?.data?.message ??
        t('business.rentals.saveFailed', 'Save failed');
      enqueueSnackbar(msg, { variant: 'error' });
    } finally {
      setSavingItem(false);
    }
  }, [
    cat,
    lockedCurrency,
    desc,
    enqueueSnackbar,
    itemActive,
    itemId,
    name,
    operationMode,
    reload,
    tags,
    takeHomeAck,
    t,
    updateBusinessRentalItem,
  ]);

  const saveListing = useCallback(
    async (listingId: string) => {
      const f = listingForms[listingId];
      if (!f) return;
      const body = buildListingUpdateBody(f, item?.currency || lockedCurrency);
      if (!body) {
        enqueueSnackbar(
          t('business.rentals.rentBy.listingInvalid', 'Check listing numbers, max ≥ min, and a price for each way you rent.'),
          { variant: 'warning' }
        );
        return;
      }
      setSavingListingId(listingId);
      try {
        await updateBusinessRentalListing(
          listingId,
          pilotOn ? { ...body, units_available: 1, reservation_fee_enabled: false, security_deposit_amount: 0 } : body
        );
        enqueueSnackbar(t('business.rentals.listingSaved', 'Listing saved'), {
          variant: 'success',
        });
        await reload();
      } catch (error: any) {
        const msg =
          error?.response?.data?.message ??
          t('business.rentals.saveFailed', 'Save failed');
        enqueueSnackbar(msg, { variant: 'error' });
      } finally {
        setSavingListingId(null);
      }
    },
    [enqueueSnackbar, item?.currency, listingForms, lockedCurrency, pilotOn, reload, t, updateBusinessRentalListing]
  );

  const publishListing = useCallback(
    async (listingId: string, takeHomeAcknowledged?: boolean) => {
      if (operationMode === 'take_home' && takeHomeAcknowledged !== true) {
        setPublishTakeHomeId(listingId);
        return;
      }
      setPublishingListingId(listingId);
      try {
        const res = await publishBusinessRentalListing(
          listingId,
          takeHomeAcknowledged === true
        );
        if (!res?.success) throw new Error('Publish failed');
        enqueueSnackbar(
          t(
            'business.rentals.moderation.publishSuccess',
            'Listing submitted for approval'
          ),
          { variant: 'success' }
        );
        await reload();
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
        setPublishingListingId(null);
      }
    },
    [enqueueSnackbar, operationMode, publishBusinessRentalListing, reload, t]
  );

  const confirmDeleteListing = useCallback(async () => {
    if (!listingDeleteId) return;
    setDeleteLoading(true);
    try {
      await deleteBusinessRentalListing(listingDeleteId);
      enqueueSnackbar(
        t('business.rentals.softDelete.listingRemoved', 'Listing removed'),
        { variant: 'success' }
      );
      setListingDeleteId(null);
      await reload();
    } catch (error: unknown) {
      enqueueSnackbar(
        rentalDeleteErrorMessage(
          error,
          t('business.rentals.softDelete.failed', 'Could not remove')
        ),
        { variant: 'error' }
      );
    } finally {
      setDeleteLoading(false);
    }
  }, [deleteBusinessRentalListing, enqueueSnackbar, listingDeleteId, reload, t]);

  const confirmDeleteItem = useCallback(async () => {
    if (!itemId) return;
    setDeleteLoading(true);
    try {
      await deleteBusinessRentalItem(itemId);
      enqueueSnackbar(
        t('business.rentals.softDelete.itemRemoved', 'Rental removed from catalog'),
        { variant: 'success' }
      );
      setItemDeleteOpen(false);
      navigate('/business/rentals/catalog');
    } catch (error: unknown) {
      enqueueSnackbar(
        rentalDeleteErrorMessage(
          error,
          t('business.rentals.softDelete.failed', 'Could not remove')
        ),
        { variant: 'error' }
      );
    } finally {
      setDeleteLoading(false);
    }
  }, [deleteBusinessRentalItem, enqueueSnackbar, itemId, navigate, t]);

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

  if (item.deleted_at) {
    return (
      <>
        <SEOHead title={t('business.rentals.editItemTitle', 'Edit rental')} />
        <Box sx={{ p: 2, maxWidth: 720, mx: 'auto' }}>
          <Button
            startIcon={<ArrowBackIcon />}
            onClick={() => navigate('/business/rentals/catalog')}
            sx={{ mb: 2 }}
          >
            {t('business.rentals.backToCatalog', 'Back to rentals')}
          </Button>
          <Alert severity="info">
            {t(
              'business.rentals.softDelete.itemRemovedBanner',
              'This rental was removed from the catalog. Editing is disabled.'
            )}
          </Alert>
        </Box>
      </>
    );
  }

  return (
    <>
      <SEOHead title={t('business.rentals.editItemTitle', 'Edit rental')} />
      <Box sx={{ p: 2, maxWidth: 720, mx: 'auto' }}>
        <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 2 }}>
          <Button
            startIcon={<ArrowBackIcon />}
            onClick={() => navigate('/business/rentals/catalog')}
          >
            {t('business.rentals.backToCatalog', 'Back to rentals')}
          </Button>
          <Button component={RouterLink} to="/business/rental-images" variant="text">
            {t('business.rentals.manageImages', 'Manage images')}
          </Button>
          <Button
            component={RouterLink}
            to={`/business/rentals/items/${item.id}`}
            variant="text"
            startIcon={<VisibilityIcon />}
          >
            {t('business.rentals.preview', 'Preview')}
          </Button>
        </Stack>

        <Typography variant="h4" gutterBottom>
          {t('business.rentals.editItemTitle', 'Edit rental')}
        </Typography>

        <Paper sx={{ p: 2, mb: 3 }}>
          <Typography variant="subtitle1" gutterBottom>
            {t('business.rentals.editItemSection', 'Rental details')}
          </Typography>
          <Stack spacing={2}>
            {item.rental_item_images?.[0]?.image_url ? (
              <Box
                component="img"
                src={item.rental_item_images[0].image_url}
                alt={item.name}
                sx={{
                  width: '100%',
                  maxHeight: 260,
                  objectFit: 'cover',
                  borderRadius: 1.5,
                  border: 1,
                  borderColor: 'divider',
                }}
              />
            ) : (
              <Box
                sx={{
                  borderRadius: 1.5,
                  border: 1,
                  borderColor: 'divider',
                  p: 2,
                  textAlign: 'center',
                  bgcolor: 'action.hover',
                }}
              >
                <Typography color="text.secondary">
                  {t('rentals.noImage', 'No image')}
                </Typography>
              </Box>
            )}
            <TextField
              label={t('common.name', 'Name')}
              value={name}
              onChange={(e) => setName(e.target.value)}
              fullWidth
            />
            <Box>
              <Typography variant="body2" sx={{ mb: 0.75 }}>
                {t('common.description', 'Description')}
              </Typography>
              <RichTextEditor
                value={desc}
                onChange={setDesc}
                placeholder={t(
                  'business.rentals.descriptionPlaceholder',
                  'Describe your rental item with highlights, usage notes, and what is included.'
                )}
              />
            </Box>
            <RentalCategoryAutocomplete
              value={cat}
              onChange={setCat}
              required
            />
            <TagsInput
              value={tags}
              onChange={setTags}
              label={t('business.rentals.tagsHint', 'Tags')}
              placeholder={t(
                'business.rentals.tagsPlaceholder',
                'Type a tag and press enter'
              )}
            />
            <TextField
              label={t('business.rentals.currency', 'Currency')}
              value={lockedCurrency}
              disabled
              helperText={t(
                'business.items.currencyLockedToCountry',
                'Locked to your business country'
              )}
              fullWidth
            />
            <RentalOperationModeFields
              mode={operationMode}
              acknowledged={takeHomeAck}
              onModeChange={(mode) => {
                setOperationMode(mode);
                if (mode !== 'take_home') setTakeHomeAck(false);
              }}
              onAcknowledgedChange={setTakeHomeAck}
            />
            <FormControlLabel
              control={
                <Switch
                  checked={itemActive}
                  onChange={(_, v) => setItemActive(v)}
                />
              }
              label={t('business.rentals.itemActive', 'Active in catalog')}
            />
            {itemId && !pilotOn ? <InspectionOptInCard itemId={itemId} itemName={name} /> : null}
            <Button
              variant="contained"
              onClick={() => void saveItem()}
              disabled={savingItem}
            >
              {savingItem
                ? t('business.rentals.saving', 'Saving...')
                : t('common.save', 'Save')}
            </Button>
            <Button
              variant="outlined"
              color="error"
              onClick={() => setItemDeleteOpen(true)}
              sx={{ alignSelf: 'flex-start' }}
            >
              {t('business.rentals.softDelete.removeItem', 'Remove rental from catalog')}
            </Button>
          </Stack>
        </Paper>

        <Typography variant="h6" gutterBottom>
          {t('business.rentals.listingsSection', 'Location listings')}
        </Typography>

        {item.rental_location_listings.map((l: BusinessRentalListingDetail) => {
          const f = listingForms[l.id];
          const locName = l.business_location?.name ?? l.business_location_id;
          if (l.deleted_at) {
            return (
              <Paper key={l.id} sx={{ p: 2, mb: 2 }}>
                <Alert severity="info">
                  {t('business.rentals.softDelete.listingRemovedBanner', 'This listing was removed.')}{' '}
                  ({locName})
                </Alert>
              </Paper>
            );
          }
          if (!f) return null;
          return (
            <Paper key={l.id} sx={{ p: 2, mb: 2 }}>
              <Stack
                direction="row"
                spacing={1}
                alignItems="center"
                flexWrap="wrap"
                sx={{ mb: 1 }}
              >
                <Typography variant="subtitle1">
                  {t('business.rentals.listingAtLocation', {
                    defaultValue: 'Listing: {{location}}',
                    location: locName,
                  })}
                </Typography>
                <RentalListingModerationStatusChip
                  status={l.moderation_status}
                  rentalImageIds={(item.rental_item_images ?? []).map((img) => img.id)}
                />
              </Stack>
              {l.moderation_status === 'rejected' ? (
                <Alert severity="warning" sx={{ mb: 2 }}>
                  {l.rejection_reason ? (
                    <>
                      <Typography variant="subtitle2" sx={{ mb: 0.5 }}>
                        {t(
                          'business.rentals.moderation.rejectionReason',
                          'Why this listing was rejected'
                        )}
                      </Typography>
                      <Typography variant="body2" sx={{ mb: 1 }}>
                        {l.rejection_reason}
                      </Typography>
                    </>
                  ) : null}
                  {t(
                    'business.rentals.moderation.resubmitHint',
                    'If this listing was rejected, saving changes will send it for review again.'
                  )}
                </Alert>
              ) : null}
              {l.moderation_status === 'proposal_pending' ||
              optionalSuggestionListingIds.has(l.id) ? (
                <Alert
                  severity="info"
                  sx={{ mb: 2 }}
                  action={
                    <Button
                      color="inherit"
                      size="small"
                      onClick={() =>
                        navigate(
                          `/business/rentals/listings/${l.id}/ai-proposal`
                        )
                      }
                    >
                      {t(
                        'business.rentals.aiProposal.reviewCta',
                        'Review AI suggestions'
                      )}
                    </Button>
                  }
                >
                  {t(
                    'business.rentals.aiProposal.pendingHint',
                    'AI suggested improvements for this listing.'
                  )}
                </Alert>
              ) : null}
              <Stack spacing={2}>
                <RentalModeSwitches
                  value={{ offersDaily: f.offers_daily, offersHourly: f.offers_hourly }}
                  onChange={(next) =>
                    patchListingForm(l.id, { offers_daily: next.offersDaily, offers_hourly: next.offersHourly })
                  }
                />
                {f.offers_hourly ? (
                  <TextField
                    label={t('business.rentals.pricePerHour', 'Price per hour')}
                    value={f.base_price_per_hour}
                    onChange={(e) =>
                      patchListingForm(l.id, { base_price_per_hour: e.target.value })
                    }
                    type="number"
                    fullWidth
                  />
                ) : null}
                {f.offers_daily ? (
                  <TextField
                    label={
                      t('business.rentals.rentBy.dayPrice', 'Price per day')
                    }
                    value={f.base_price_per_day}
                    onChange={(e) =>
                      patchListingForm(l.id, { base_price_per_day: e.target.value })
                    }
                    type="number"
                    fullWidth
                  />
                ) : null}
                {!pilotOn && showsCardDeposit(item?.currency || lockedCurrency) ? (
                  <TextField
                    label={t('business.rentals.securityDeposit', 'Security deposit')}
                    value={f.security_deposit_amount}
                    onChange={(e) =>
                      patchListingForm(l.id, {
                        security_deposit_amount: e.target.value,
                      })
                    }
                    type="number"
                    fullWidth
                    helperText={
                      !f.offers_hourly
                        ? t(
                            'business.rentals.securityDepositHelperDaily',
                            'Held on card rentals to cover extra time. Default is two-thirds of the day price.'
                          )
                        : t(
                            'business.rentals.securityDepositHelper',
                            'Held on card rentals to cover extra hours. Default is 8× the hourly rate.'
                          )
                    }
                  />
                ) : null}
                <TextField
                  label={t('rentals.minHours', 'Min hours')}
                  value={f.min_rental_hours}
                  onChange={(e) =>
                    patchListingForm(l.id, { min_rental_hours: e.target.value })
                  }
                  type="number"
                  fullWidth
                />
                <TextField
                  label={t('rentals.maxHours', 'Max hours')}
                  value={f.max_rental_hours}
                  onChange={(e) =>
                    patchListingForm(l.id, { max_rental_hours: e.target.value })
                  }
                  type="number"
                  helperText={t('business.rentals.maxHoursHint', 'Leave empty for no maximum')}
                  fullWidth
                />
                <TextField
                  label={t('business.rentals.units', 'Units available')}
                  value={pilotOn ? '1' : f.units_available}
                  disabled={pilotOn}
                  onChange={(e) =>
                    patchListingForm(l.id, { units_available: e.target.value })
                  }
                  type="number"
                  inputProps={{ min: 1, step: 1 }}
                  helperText={t(
                    'business.rentals.unitsHelp',
                    'How many identical units can be rented at once?'
                  )}
                  required
                  fullWidth
                />
                <ListingBufferOverrideFields
                  locationId={l.business_location_id}
                  pickup={f.pickup_window_hours}
                  buffer={f.return_buffer_hours}
                  onChange={(next) =>
                    patchListingForm(l.id, {
                      pickup_window_hours: next.pickup,
                      return_buffer_hours: next.buffer,
                    })
                  }
                />
                <TextField
                  label={t('rentals.pickupInstructions', 'Pickup instructions')}
                  value={f.pickup_instructions}
                  onChange={(e) =>
                    patchListingForm(l.id, { pickup_instructions: e.target.value })
                  }
                  multiline
                  minRows={2}
                  fullWidth
                />
                <TextField
                  label={t('rentals.dropoffInstructions', 'Dropoff instructions')}
                  value={f.dropoff_instructions}
                  onChange={(e) =>
                    patchListingForm(l.id, { dropoff_instructions: e.target.value })
                  }
                  multiline
                  minRows={2}
                  fullWidth
                />
                <Typography variant="subtitle2">
                  {t('business.rentals.weeklyAvailability', 'Weekly availability')}
                </Typography>
                {f.weekly_availability.map((slot, index) => (
                  <Box key={`${l.id}-${slot.weekday}`} sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 1 }}>
                    <Typography variant="body2" sx={{ alignSelf: 'center' }}>
                      {t(`common.days.${['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'][slot.weekday]}`, ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][slot.weekday])}
                    </Typography>
                    <TextField
                      type="time"
                      label={t('rentals.windowStart', 'Start')}
                      value={(slot.start_time ?? '08:00:00').slice(0, 5)}
                      disabled={!slot.is_available}
                      onChange={(e) =>
                        patchListingForm(l.id, {
                          weekly_availability: f.weekly_availability.map((r, i) =>
                            i === index ? { ...r, start_time: `${e.target.value}:00` } : r
                          ),
                        })
                      }
                    />
                    <TextField
                      type="time"
                      label={t('rentals.end', 'End')}
                      value={(slot.end_time ?? '20:00:00').slice(0, 5)}
                      disabled={!slot.is_available}
                      onChange={(e) =>
                        patchListingForm(l.id, {
                          weekly_availability: f.weekly_availability.map((r, i) =>
                            i === index ? { ...r, end_time: `${e.target.value}:00` } : r
                          ),
                        })
                      }
                    />
                    <Button
                      size="small"
                      onClick={() =>
                        patchListingForm(l.id, {
                          weekly_availability: f.weekly_availability.map((r, i) =>
                            i === index
                              ? {
                                  ...r,
                                  is_available: !r.is_available,
                                  start_time: !r.is_available ? '08:00:00' : null,
                                  end_time: !r.is_available ? '20:00:00' : null,
                                }
                              : r
                          ),
                        })
                      }
                    >
                      {slot.is_available ? t('common.disable', 'Disable') : t('common.enable', 'Enable')}
                    </Button>
                  </Box>
                ))}
                {!pilotOn ? (
                <FormControlLabel
                  data-testid={`reservation-fee-${l.id}`}
                  control={
                    <Switch
                      checked={f.reservation_fee_enabled}
                      onChange={(_, v) => patchListingForm(l.id, { reservation_fee_enabled: v })}
                    />
                  }
                  label={
                    <Box>
                      <Typography variant="body2" color="text.primary" fontWeight={600}>{t('business.rentals.reservationFee.label', 'Ask for a reservation fee')}</Typography>
                      <Typography variant="caption" color="text.secondary">
                        {t('business.rentals.reservationFee.help', '{{amount}} when the renter reserves. It counts toward the total.', {
                          amount: formatConfirmationMoney(
                            listingReservationFee(item?.currency || lockedCurrency),
                            item?.currency || lockedCurrency || 'CAD',
                            i18n.language
                          ),
                        })}
                      </Typography>
                    </Box>
                  }
                />
                ) : null}
                <FormControlLabel
                  control={
                    <Switch
                      checked={f.is_active}
                      onChange={(_, v) => patchListingForm(l.id, { is_active: v })}
                    />
                  }
                  label={t('business.rentals.listingActive', 'Listing active')}
                />
                <Stack direction="row" spacing={1} flexWrap="wrap">
                  {l.moderation_status === 'draft' ? (
                    <Button
                      variant="contained"
                      onClick={() => void publishListing(l.id)}
                      disabled={publishingListingId === l.id}
                    >
                      {t('business.rentals.publishListing', 'Publish listing')}
                    </Button>
                  ) : null}
                  <Button
                    variant="outlined"
                    onClick={() => void saveListing(l.id)}
                    disabled={savingListingId === l.id}
                  >
                    {savingListingId === l.id
                      ? t('business.rentals.saving', 'Saving...')
                      : t('business.rentals.saveListing', 'Save listing')}
                  </Button>
                  <Button
                    variant="outlined"
                    color="error"
                    onClick={() => setListingDeleteId(l.id)}
                  >
                    {t('business.rentals.softDelete.removeListing', 'Remove listing')}
                  </Button>
                </Stack>
              </Stack>
            </Paper>
          );
        })}
      </Box>

      <ConfirmationModal
        open={!!listingDeleteId}
        title={t(
          'business.rentals.softDelete.removeListingTitle',
          'Remove this location listing?'
        )}
        message={t(
          'business.rentals.softDelete.removeListingMessage',
          'The listing will be hidden from the catalog. You can only remove it when there are no active bookings or open requests.'
        )}
        confirmText={t('business.rentals.softDelete.removeListing', 'Remove listing')}
        confirmColor="error"
        loading={deleteLoading}
        onCancel={() => setListingDeleteId(null)}
        onConfirm={() => void confirmDeleteListing()}
      />

      <ConfirmationModal
        open={itemDeleteOpen}
        title={t(
          'business.rentals.softDelete.removeItemTitle',
          'Remove this rental from the catalog?'
        )}
        message={t(
          'business.rentals.softDelete.removeItemMessage',
          'This rental and all its location listings will be hidden. You can only remove it when there are no active bookings or open requests.'
        )}
        confirmText={t('business.rentals.softDelete.removeItem', 'Remove rental from catalog')}
        confirmColor="error"
        loading={deleteLoading}
        onCancel={() => setItemDeleteOpen(false)}
        onConfirm={() => void confirmDeleteItem()}
      />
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

export default BusinessRentalItemEditPage;
