import CollectionsOutlinedIcon from '@mui/icons-material/CollectionsOutlined';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import DescriptionOutlinedIcon from '@mui/icons-material/DescriptionOutlined';
import InventoryOutlinedIcon from '@mui/icons-material/WarehouseOutlined';
import LocalShippingOutlinedIcon from '@mui/icons-material/LocalShippingOutlined';
import MoreVertIcon from '@mui/icons-material/MoreVert';
import PaymentsOutlinedIcon from '@mui/icons-material/PaymentsOutlined';
import PhotoLibraryOutlinedIcon from '@mui/icons-material/PhotoLibraryOutlined';
import StarIcon from '@mui/icons-material/Star';
import StarOutlineIcon from '@mui/icons-material/StarOutline';
import VisibilityOutlinedIcon from '@mui/icons-material/VisibilityOutlined';
import {
  Box,
  Breadcrumbs,
  Button,
  Card,
  Chip,
  Divider,
  IconButton,
  Link,
  ListItemIcon,
  ListItemText,
  Menu,
  MenuItem,
  Stack,
  Switch,
  Typography,
} from '@mui/material';
import React, { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import NoImage from '../../../assets/no-image.svg';
import type { Item } from '../../../hooks/useItems';
import type { ItemImage } from '../../../types/image';
import {
  groupStockByLocation,
  itemHubSummary,
  itemReadiness,
  type ItemEditLike,
  type ReadinessKey,
} from '../../../utils/items/itemEditModel';
import ItemModerationStatusChip from '../ItemModerationStatusChip';
import { ItemEngagementLine } from '../ItemEngagementLine';
import { ItemHubSectionCard } from './ItemHubSectionCard';
import { ItemReadinessPanel } from './ItemReadinessPanel';
import { sectionSummary, sectionTitle, type ItemSection } from './itemEditCopy';

type Props = {
  item: Item;
  images: ItemImage[];
  toggling: boolean;
  publishing: boolean;
  onBack: () => void;
  onToggleVisible: (next: boolean) => void;
  onPublish: () => void;
  onOpen: (section: ItemSection) => void;
  onOpenPhoto: (index: number) => void;
  onPreview: () => void;
  onCollections: () => void;
  onToggleFavorite: () => void;
  onRefine: () => void;
  onDelete: () => void;
  /** Recovery card, AI proposal banner: shown above the sections. */
  topSlot?: React.ReactNode;
  /** Variants/inventory that still live outside the hub (W3/W4). */
  bottomSlot?: React.ReactNode;
};

const ICONS: Record<ItemSection, React.ReactNode> = {
  photos: <PhotoLibraryOutlinedIcon />,
  basics: <DescriptionOutlinedIcon />,
  price: <PaymentsOutlinedIcon />,
  stock: <InventoryOutlinedIcon />,
  delivery: <LocalShippingOutlinedIcon />,
};
const SECTIONS: ItemSection[] = ['photos', 'basics', 'price', 'stock', 'delivery'];

/** The item page: what the item looks like today, one Edit per section. */
export function ItemHub(props: Props) {
  const { item, images, toggling, publishing } = props;
  const { t, i18n } = useTranslation();
  const [menuAnchor, setMenuAnchor] = useState<HTMLElement | null>(null);
  const model = item as unknown as ItemEditLike;
  const summary = useMemo(() => itemHubSummary(model), [model]);
  const readiness = useMemo(() => itemReadiness(model), [model]);
  const groups = useMemo(() => groupStockByLocation(model).filter((g) => g.active), [model]);
  const isDraft = item.moderation_status === 'draft';
  const approved = item.moderation_status === 'approved';
  const cover = images.find((i) => i.image_type === 'main') ?? images[0];
  const todo = (section: ItemSection) =>
    isDraft && readiness.steps.some((s) => s.key === section && !s.done);
  const lang = i18n.language ?? 'en';
  const statusChip =
    approved ? (
      <Chip
        size="small"
        label={item.is_active ? t('business.itemEdit.status.live', 'Live') : t('business.itemEdit.status.hidden', 'Hidden')}
        color={item.is_active ? 'success' : 'default'}
        variant="outlined"
        sx={{ fontWeight: 700 }}
      />
    ) : (
      <ItemModerationStatusChip
        status={item.moderation_status}
        itemId={item.id}
        rejectionCategory={item.rejection_category}
        pendingResubmit={
          (item.moderation_status === 'pending' || item.moderation_status === 'ai_reviewing') && Boolean(item.rejection_reason)
        }
      />
    );

  const visibleCard = (
        <Card variant="outlined" sx={{ p: 2, borderRadius: 2 }} data-testid="item-visible-card">
          <Stack direction="row" alignItems="center" spacing={1}>
            <Box sx={{ flex: 1 }}>
              <Typography variant="subtitle2" sx={{ fontWeight: 700 }}>
                {t('business.itemEdit.visible.title', 'Visible to customers')}
              </Typography>
              <Typography variant="caption" color="text.secondary">
                {approved
                  ? t('business.itemEdit.visible.hint', 'Turn off to hide it without deleting.')
                  : t('business.itemEdit.visible.locked', 'Available once approved.')}
              </Typography>
            </Box>
            <Switch
              checked={Boolean(item.is_active)}
              disabled={!approved || toggling}
              onChange={(_, checked) => props.onToggleVisible(checked)}
              inputProps={{ 'aria-label': t('business.itemEdit.visible.title', 'Visible to customers') }}
              data-testid="item-visible-switch"
            />
          </Stack>
        </Card>
  );

  return (
    <Box sx={{ display: 'grid', gap: 2.5, gridTemplateColumns: { xs: '1fr', md: 'minmax(0, 1fr) 300px' }, alignItems: 'start' }}>
      <Stack spacing={1.5} sx={{ minWidth: 0 }}>
        <Card variant="outlined" sx={{ p: 2, borderRadius: 2 }} data-testid="item-hub-header">
          <Stack direction="row" spacing={2} alignItems="center">
            <Box
              component="img"
              src={cover?.image_url || NoImage}
              alt={item.name}
              sx={{ width: 88, height: 88, borderRadius: 2, objectFit: 'cover', bgcolor: 'grey.100', flexShrink: 0 }}
            />
            <Box sx={{ flex: 1, minWidth: 0 }}>
              <Breadcrumbs sx={{ fontSize: 13 }}>
                <Link component="button" underline="hover" color="inherit" onClick={props.onBack} sx={{ fontSize: 13 }}>
                  {t('business.itemEdit.breadcrumb', 'Items')}
                </Link>
                <Typography color="text.secondary" noWrap sx={{ fontSize: 13, maxWidth: 260 }}>
                  {item.name}
                </Typography>
              </Breadcrumbs>
              <Typography
                variant="h5"
                component="h1"
                sx={{ fontWeight: 700, mt: 0.25, fontSize: { xs: '1.2rem', sm: '1.5rem' }, overflowWrap: 'anywhere' }}
              >
                {item.name}
              </Typography>
              <Stack direction="row" spacing={1} sx={{ mt: 0.75 }} alignItems="center" flexWrap="wrap">
                {statusChip}
                {item.sku ? <Chip size="small" label={`SKU ${item.sku}`} sx={{ fontWeight: 600 }} /> : null}
              </Stack>
              <ItemEngagementLine
                likesCount={item.likes_count}
                avgRating={item.avg_rating}
                ratingCount={item.rating_count}
                sx={{ mt: 0.75 }}
                testId="item-hub-engagement"
              />
            </Box>
            <Stack direction="row" spacing={1} sx={{ alignSelf: 'flex-start' }}>
              {approved ? (
                <Button
                  variant="outlined"
                  startIcon={<VisibilityOutlinedIcon />}
                  onClick={props.onPreview}
                  sx={{ display: { xs: 'none', sm: 'inline-flex' } }}
                  data-testid="item-preview"
                >
                  {t('business.itemEdit.preview', 'Preview as customer')}
                </Button>
              ) : null}
              <IconButton
                aria-label={t('business.itemEdit.more', 'More actions')}
                onClick={(e) => setMenuAnchor(e.currentTarget)}
                sx={{ border: 1, borderColor: 'divider', borderRadius: 1.5 }}
                data-testid="item-hub-menu"
              >
                <MoreVertIcon />
              </IconButton>
            </Stack>
          </Stack>
        </Card>

        <Box sx={{ display: { xs: 'block', md: 'none' } }}>{visibleCard}</Box>
        {props.topSlot}

        {SECTIONS.map((section) => (
          <ItemHubSectionCard
            key={section}
            testId={`item-hub-row-${section}`}
            icon={ICONS[section]}
            title={sectionTitle(t, section)}
            summary={sectionSummary(t, section, summary, item.currency || 'XAF', lang)}
            todo={todo(section)}
            badge={
              section === 'stock' && summary.stock.lowCount > 0
                ? { label: t('business.itemEdit.summary.low', { count: summary.stock.lowCount, defaultValue: '{{count}} low' }), tone: 'error' }
                : null
            }
            onEdit={() => props.onOpen(section)}
          >
            {section === 'photos' && images.length > 0 ? (
              <Stack direction="row" spacing={1} sx={{ overflowX: 'auto' }}>
                {images.slice(0, 8).map((img, index) => (
                  <Box
                    key={img.id}
                    component="img"
                    src={img.image_url}
                    alt={img.alt_text || item.name}
                    onClick={(e: React.MouseEvent) => {
                      e.stopPropagation();
                      props.onOpenPhoto(index);
                    }}
                    sx={{ width: 56, height: 56, borderRadius: 1.5, objectFit: 'cover', cursor: 'zoom-in', flexShrink: 0 }}
                  />
                ))}
              </Stack>
            ) : null}
          </ItemHubSectionCard>
        ))}
        {props.bottomSlot}
      </Stack>

      <Stack spacing={1.5}>
        <Box sx={{ display: { xs: 'none', md: 'block' } }}>{visibleCard}</Box>

        <ItemReadinessPanel
          readiness={readiness}
          draft={isDraft}
          publishing={publishing}
          onPublish={props.onPublish}
          onOpen={(key: ReadinessKey) => props.onOpen(key)}
        />

        <Card variant="outlined" sx={{ p: 2, borderRadius: 2 }} data-testid="item-where">
          <Typography variant="subtitle2" sx={{ fontWeight: 700, mb: 1 }}>
            {t('business.itemEdit.where.title', 'Where it sells')}
          </Typography>
          {groups.length === 0 ? (
            <Typography variant="body2" color="text.secondary">
              {t('business.itemEdit.where.none', 'Not on sale at any location yet.')}
            </Typography>
          ) : (
            groups.map((g, index) => (
              <React.Fragment key={g.locationId}>
                {index > 0 ? <Divider /> : null}
                <Stack direction="row" alignItems="center" spacing={1} sx={{ py: 0.75 }}>
                  <Typography variant="body2" sx={{ flex: 1 }} noWrap>
                    {g.locationName}
                  </Typography>
                  <Typography variant="body2" sx={{ fontWeight: 700 }}>
                    {Math.max(0, g.available)}
                  </Typography>
                  {g.lowCount > 0 ? (
                    <Chip size="small" color="error" variant="outlined" label={t('business.itemEdit.where.low', 'Low')} sx={{ height: 20 }} />
                  ) : null}
                </Stack>
              </React.Fragment>
            ))
          )}
        </Card>

        <Button
          variant="outlined"
          color="error"
          startIcon={<DeleteOutlineIcon />}
          onClick={props.onDelete}
          sx={{ bgcolor: 'background.paper' }}
          data-testid="item-delete"
        >
          {t('business.itemEdit.deleteItem', 'Delete item')}
        </Button>
      </Stack>

      <Menu anchorEl={menuAnchor} open={Boolean(menuAnchor)} onClose={() => setMenuAnchor(null)}>
        {[
          {
            key: 'favorite',
            icon: item.is_favorite ? <StarIcon fontSize="small" /> : <StarOutlineIcon fontSize="small" />,
            label: item.is_favorite ? t('business.itemEdit.unfavorite', 'Remove from favorites') : t('business.itemEdit.favorite', 'Add to favorites'),
            run: props.onToggleFavorite,
          },
          { key: 'collections', icon: <CollectionsOutlinedIcon fontSize="small" />, label: t('business.itemEdit.collections', 'Collections'), run: props.onCollections },
          { key: 'refine', icon: <DescriptionOutlinedIcon fontSize="small" />, label: t('business.itemEdit.refine', 'Refine with AI'), run: props.onRefine },
          ...(approved
            ? [{ key: 'preview', icon: <VisibilityOutlinedIcon fontSize="small" />, label: t('business.itemEdit.preview', 'Preview as customer'), run: props.onPreview }]
            : []),
        ].map((entry) => (
          <MenuItem
            key={entry.key}
            onClick={() => {
              setMenuAnchor(null);
              entry.run();
            }}
          >
            <ListItemIcon>{entry.icon}</ListItemIcon>
            <ListItemText>{entry.label}</ListItemText>
          </MenuItem>
        ))}
      </Menu>
    </Box>
  );
}
