import AddPhotoAlternateOutlinedIcon from '@mui/icons-material/AddPhotoAlternateOutlined';
import AutoFixHighIcon from '@mui/icons-material/AutoFixHigh';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import HideImageOutlinedIcon from '@mui/icons-material/HideImageOutlined';
import StarOutlineIcon from '@mui/icons-material/StarOutline';
import UndoIcon from '@mui/icons-material/Undo';
import { Box, Button, CircularProgress, Stack, Typography } from '@mui/material';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useBusinessImages } from '../../../hooks/useBusinessImages';
import { useClientFlags } from '../../../hooks/useClientFlags';
import type { ItemImage } from '../../../types/image';
import { isAiCleanupRunning } from '../../../utils/aiCleanupInProgress';
import { planPhotoSave, type PhotoDraft } from '../../../utils/items/itemEditModel';
import { ItemEditDrawer } from './ItemEditDrawer';

type Props = {
  open: boolean;
  images: ItemImage[];
  itemName: string;
  aiTokens: number;
  cleanupPendingIds: ReadonlySet<string>;
  note?: string | null;
  onClose: () => void;
  onSaved: () => void;
  /** Starts right away (not part of the draft). */
  onCleanup: (image: ItemImage, kind: 'ai' | 'rembg') => void;
  onAddPhotos: () => void;
};

const EMPTY: PhotoDraft = { coverId: null, deleted: [] };

/** Photos: uploads and cleanups start right away; cover and deletions apply on Save. */
export function ItemPhotosDrawer({
  open,
  images,
  itemName,
  aiTokens,
  cleanupPendingIds,
  note,
  onClose,
  onSaved,
  onCleanup,
  onAddPhotos,
}: Props) {
  const { t } = useTranslation();
  const { setImageAsMain, deleteImage } = useBusinessImages();
  const { flags } = useClientFlags();
  const backgroundRemovalEnabled = flags.ai_background_removal_enabled === true;
  const currentCover = useMemo(() => images.find((i) => i.image_type === 'main')?.id ?? images[0]?.id ?? null, [images]);
  const [draft, setDraft] = useState<PhotoDraft>(EMPTY);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setDraft(EMPTY);
    setError(null);
    setSelectedId(currentCover);
  }, [open, currentCover]);

  const coverId = draft.coverId ?? currentCover;
  const selected = images.find((i) => i.id === selectedId) ?? null;
  const selectedIndex = selected ? images.indexOf(selected) + 1 : 0;
  const isDeleted = (id: string) => draft.deleted.includes(id);
  const running = selected ? isAiCleanupRunning(selected, cleanupPendingIds) : false;
  const openKinds = (selected as (ItemImage & { open_cleanup_kinds?: string[] }) | null)?.open_cleanup_kinds ?? [];

  const toggleDelete = (id: string) =>
    setDraft((d) => ({
      coverId: d.coverId === id ? null : d.coverId,
      deleted: d.deleted.includes(id) ? d.deleted.filter((x) => x !== id) : [...d.deleted, id],
    }));

  const save = async () => {
    const steps = planPhotoSave(currentCover, draft);
    if (steps.length === 0) {
      onClose();
      return;
    }
    setSaving(true);
    setError(null);
    try {
      for (const step of steps) {
        if (step.kind === 'cover') await setImageAsMain(step.id);
        else await deleteImage(step.id);
      }
      onSaved();
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : t('common.error', 'Something went wrong'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <ItemEditDrawer
      open={open}
      title={t('business.itemEdit.sections.photos', 'Photos')}
      onClose={onClose}
      onSave={() => void save()}
      saving={saving}
      note={note}
      error={error}
      testId="item-photos-drawer"
    >
      {images.length === 0 ? (
        <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
          {t('business.itemEdit.photos.empty', 'No photos yet. Add at least 2 so customers can see the item.')}
        </Typography>
      ) : null}
      <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 1.5 }}>
        {images.map((image) => {
          const isSel = image.id === selectedId;
          const deleted = isDeleted(image.id);
          const busy = isAiCleanupRunning(image, cleanupPendingIds);
          return (
            <Box
              key={image.id}
              component="button"
              type="button"
              onClick={() => setSelectedId(image.id)}
              data-testid={`item-photo-${image.id}`}
              aria-pressed={isSel}
              sx={{
                all: 'unset',
                cursor: 'pointer',
                position: 'relative',
                aspectRatio: '1 / 1',
                borderRadius: 2,
                overflow: 'hidden',
                border: 3,
                borderColor: isSel ? 'primary.main' : 'transparent',
                bgcolor: 'grey.100',
                '&:focus-visible': { outline: '2px solid', outlineColor: 'primary.main' },
              }}
            >
              <Box
                component="img"
                src={image.image_url}
                alt={image.alt_text || itemName}
                sx={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block', opacity: deleted ? 0.3 : 1 }}
              />
              {image.id === coverId && !deleted ? (
                <Box
                  sx={{
                    position: 'absolute',
                    top: 6,
                    left: 6,
                    px: 0.75,
                    py: 0.25,
                    borderRadius: 1,
                    bgcolor: 'primary.main',
                    color: 'primary.contrastText',
                    fontSize: 12,
                    fontWeight: 700,
                  }}
                  data-testid="item-photo-cover"
                >
                  {t('business.itemEdit.photos.cover', 'Cover')}
                </Box>
              ) : null}
              {deleted ? (
                <DeleteOutlineIcon color="error" sx={{ position: 'absolute', inset: 0, m: 'auto', fontSize: 36 }} />
              ) : null}
              {busy ? (
                <CircularProgress size={28} sx={{ position: 'absolute', inset: 0, m: 'auto' }} />
              ) : null}
            </Box>
          );
        })}
        <Box
          component="button"
          type="button"
          onClick={onAddPhotos}
          data-testid="item-photo-add"
          sx={{
            all: 'unset',
            cursor: 'pointer',
            aspectRatio: '1 / 1',
            borderRadius: 2,
            border: '2px dashed',
            borderColor: 'primary.main',
            bgcolor: 'rgba(10,79,181,0.06)',
            color: 'primary.main',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 0.5,
            textAlign: 'center',
            fontWeight: 700,
            fontSize: 14,
          }}
        >
          <AddPhotoAlternateOutlinedIcon />
          {t('business.itemEdit.photos.add', 'Add photos')}
        </Box>
      </Box>

      {selected ? (
        <Box sx={{ mt: 2.5 }} data-testid="item-photo-actions">
          <Typography variant="overline" color="text.secondary">
            {t('business.itemEdit.photos.selected', 'Selected photo ({{n}} of {{total}})', {
              n: selectedIndex,
              total: images.length,
            })}
          </Typography>
          {isDeleted(selected.id) ? (
            <Button fullWidth variant="outlined" startIcon={<UndoIcon />} onClick={() => toggleDelete(selected.id)} sx={{ mt: 1 }} data-testid="item-photo-keep">
              {t('business.itemEdit.photos.keep', 'Keep this photo')}
            </Button>
          ) : (
            <Stack direction="row" flexWrap="wrap" gap={1} sx={{ mt: 1 }}>
              <Button
                variant="outlined"
                startIcon={<StarOutlineIcon />}
                disabled={selected.id === coverId}
                onClick={() => setDraft((d) => ({ ...d, coverId: selected.id }))}
                data-testid="item-photo-make-cover"
              >
                {selected.id === coverId
                  ? t('business.itemEdit.photos.isCover', 'This is the cover')
                  : t('business.itemEdit.photos.makeCover', 'Make cover')}
              </Button>
              {!selected.is_url_imported && backgroundRemovalEnabled ? (
                <Button
                  variant="outlined"
                  startIcon={<HideImageOutlinedIcon />}
                  disabled={running || openKinds.includes('rembg')}
                  onClick={() => onCleanup(selected, 'rembg')}
                  data-testid="item-photo-rembg"
                >
                  {t('business.itemEdit.photos.removeBg', 'Remove background · Free')}
                </Button>
              ) : null}
              {!selected.is_url_imported ? (
                <Button
                  variant="outlined"
                  startIcon={<AutoFixHighIcon />}
                  disabled={running || Boolean(selected.is_ai_cleaned) || aiTokens <= 0 || openKinds.includes('ai')}
                  onClick={() => onCleanup(selected, 'ai')}
                  data-testid="item-photo-ai"
                >
                  {t('business.itemEdit.photos.aiCleanup', 'AI cleanup · 1 token')}
                </Button>
              ) : (
                <Typography variant="caption" color="text.secondary" data-testid="item-photo-no-ai-cleanup">
                  {t(
                    'business.urlImport.noAiCleanupNote',
                    'Original product photos are kept as-is — AI cleanup isn’t available for URL imports'
                  )}
                </Typography>
              )}
              <Button
                variant="outlined"
                color="error"
                startIcon={<DeleteOutlineIcon />}
                onClick={() => toggleDelete(selected.id)}
                data-testid="item-photo-delete"
              >
                {t('business.itemEdit.photos.delete', 'Delete photo')}
              </Button>
            </Stack>
          )}
        </Box>
      ) : null}

      <Typography variant="body2" color="text.secondary" sx={{ mt: 2 }}>
        {t('business.itemEdit.photos.hint', {
          count: aiTokens,
          defaultValue: '{{count}} AI tokens left. New photos and cleanups start right away. Cover and deletions apply when you save.',
        })}
      </Typography>
    </ItemEditDrawer>
  );
}
