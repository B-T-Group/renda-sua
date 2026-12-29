import ChevronRightIcon from '@mui/icons-material/ChevronRight';
import HideImageOutlinedIcon from '@mui/icons-material/HideImageOutlined';
import Inventory2OutlinedIcon from '@mui/icons-material/Inventory2Outlined';
import TrendingUpIcon from '@mui/icons-material/TrendingUp';
import { Box, ButtonBase, Chip, IconButton, Paper, Stack, Switch, Tooltip, Typography } from '@mui/material';
import React, { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import type { Item } from '../../hooks/useItems';
import { earnMoney } from '../../utils/agentHomeMode';
import { isMarkedUnavailableToday } from '../../utils/foodAvailability';
import { getPrimaryOrFirstItemImage, itemImageDisplayUrl } from '../../utils/orderedItemImages';
import { isCookedFood, itemListPrice, itemListStatus, itemListStock, type ItemListStatus, type ListItemLike } from '../../utils/items/itemListRow';
import FoodSoldOutToggle from './food/FoodSoldOutToggle';
import { ItemEngagementLine } from './ItemEngagementLine';
import { swiftRadius } from '../../theme/themeUtils';

type Props = {
  item: Item;
  onOpen: (item: Item) => void;
  onToggleVisible: (item: Item, visible: boolean) => void;
  toggling?: boolean;
  /** Super users only: promote the listing. */
  onPromote?: (item: Item) => void;
};

const PILL: Record<Exclude<ItemListStatus, 'live'>, { bg: string; fg: string; fallback: string }> = {
  hidden: { bg: 'grey.200', fg: 'text.secondary', fallback: 'Hidden' },
  draft: { bg: 'grey.200', fg: 'text.secondary', fallback: 'Draft' },
  review: { bg: '#FFF4E5', fg: '#8A4B00', fallback: 'In review' },
  needsChanges: { bg: '#FDECEC', fg: 'error.dark', fallback: 'Needs changes' },
  suggestions: { bg: '#E8F0FC', fg: 'primary.dark', fallback: 'AI suggestions' },
};

/** One item in the list: photo, name, price, stock and state at a glance. Everything else is on the item page. */
export function BusinessItemListRow({ item, onOpen, onToggleVisible, toggling = false, onPromote }: Props) {
  const { t, i18n } = useTranslation();
  const like = item as unknown as ListItemLike;
  const status = itemListStatus(like);
  const stock = itemListStock(like);
  const price = itemListPrice(like);
  const language = i18n.language?.startsWith('fr') ? 'fr' : 'en';
  const thumb = itemImageDisplayUrl(getPrimaryOrFirstItemImage(item.item_images ?? []));
  const canToggle = item.moderation_status === 'approved';

  const money = price.amount != null ? earnMoney(price.amount, item.currency || 'XAF', language) : null;
  const priceText =
    money == null
      ? t('business.itemList.noPrice', 'No price yet')
      : price.from
        ? t('business.itemList.priceFrom', 'From {{price}}', { price: money })
        : money;

  const stockChip =
    stock.kind === 'none'
      ? null
      : stock.kind === 'out'
        ? { label: t('business.itemList.stock.out', 'Out of stock'), color: 'error' as const }
        : stock.kind === 'low'
          ? { label: t('business.itemList.stock.low', { count: stock.count, defaultValue: '{{count}} left' }), color: 'error' as const }
          : { label: t('business.itemList.stock.in', { count: stock.count, defaultValue: '{{count}} in stock' }), color: 'primary' as const };
  const pill = status === 'live' ? null : PILL[status];
  // Why a declined item was turned down, so the seller knows what to change before opening it.
  const declinedReason = status === 'needsChanges' ? item.rejection_reason?.trim() || null : null;

  // Cooked food at a single location keeps its "sold out today" switch on the list.
  const foodToggle = useMemo(() => {
    if (!isCookedFood(like)) return null;
    const ids = [...new Set((item.business_inventories ?? []).map((inv) => inv.business_location_id))];
    if (ids.length !== 1) return null;
    const settings = (item.food_item_settings ?? []).find((row) => row.business_location_id === ids[0]);
    return {
      businessLocationId: ids[0],
      soldOut: isMarkedUnavailableToday(settings?.marked_unavailable_at, settings?.availability_slots ?? []),
    };
  }, [like, item.business_inventories, item.food_item_settings]);

  return (
    <Paper variant="outlined" sx={{ borderRadius: swiftRadius.card, overflow: 'hidden' }} data-testid={`item-list-row-${item.id}`}>
      <Stack direction="row" alignItems="center" sx={{ pr: 1 }}>
        <ButtonBase
          onClick={() => onOpen(item)}
          aria-label={item.name}
          sx={{ flex: 1, minWidth: 0, justifyContent: 'flex-start', textAlign: 'left', p: 1.5, gap: 1.5 }}
          data-testid={`item-list-open-${item.id}`}
        >
          <Box
            sx={{
              width: 64,
              height: 64,
              borderRadius: 1.5,
              flexShrink: 0,
              overflow: 'hidden',
              bgcolor: 'grey.100',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            {thumb ? (
              <Box component="img" src={thumb} alt="" sx={{ width: '100%', height: '100%', objectFit: 'cover' }} />
            ) : (
              <HideImageOutlinedIcon color="disabled" />
            )}
          </Box>
          <Box sx={{ flex: 1, minWidth: 0 }}>
            <Typography variant="subtitle2" sx={{ fontWeight: 700, color: 'text.primary' }} noWrap title={item.name}>
              {item.name}
            </Typography>
            <Typography variant="body2" sx={{ fontWeight: 600, color: money == null ? 'text.secondary' : 'text.primary' }}>
              {priceText}
            </Typography>
            {stockChip || pill ? (
              <Stack direction="row" spacing={0.75} useFlexGap flexWrap="wrap" sx={{ mt: 0.5 }}>
                {stockChip ? (
                  <Chip
                    size="small"
                    variant="outlined"
                    color={stockChip.color}
                    icon={<Inventory2OutlinedIcon />}
                    label={stockChip.label}
                    sx={{ fontWeight: 600 }}
                  />
                ) : null}
                {pill ? (
                  <Chip
                    size="small"
                    label={t(`business.itemList.status.${status}`, pill.fallback)}
                    sx={{ bgcolor: pill.bg, color: pill.fg, fontWeight: 600 }}
                  />
                ) : null}
              </Stack>
            ) : null}
            <ItemEngagementLine
              likesCount={item.likes_count}
              avgRating={item.avg_rating}
              ratingCount={item.rating_count}
              sx={{ mt: 0.5 }}
              testId={`business-item-engagement-${item.id}`}
            />
            {declinedReason ? (
              <Typography
                variant="caption"
                color="text.secondary"
                data-testid={`item-list-reason-${item.id}`}
                sx={{ mt: 0.5, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}
              >
                {t('business.itemList.rejectedReason', 'Reason: {{reason}}', { reason: declinedReason })}
              </Typography>
            ) : null}
          </Box>
        </ButtonBase>
        {onPromote ? (
          <Tooltip title={t('business.items.promotion.tooltip', 'Promote listing')}>
            <span>
              <IconButton size="small" onClick={() => onPromote(item)} disabled={!item.business_inventories?.length}>
                <TrendingUpIcon fontSize="small" />
              </IconButton>
            </span>
          </Tooltip>
        ) : null}
        {canToggle ? (
          <Tooltip title={t('business.itemList.visible', 'Visible to customers')}>
            <Switch
              checked={status === 'live'}
              disabled={toggling}
              onChange={(e) => onToggleVisible(item, e.target.checked)}
              inputProps={{ 'aria-label': t('business.itemList.visible', 'Visible to customers'), 'data-testid': `item-list-visible-${item.id}` } as React.InputHTMLAttributes<HTMLInputElement>}
            />
          </Tooltip>
        ) : null}
        <IconButton size="small" onClick={() => onOpen(item)} tabIndex={-1} aria-hidden>
          <ChevronRightIcon />
        </IconButton>
      </Stack>
      {foodToggle ? (
        <Box sx={{ px: 1.5, pb: 1.5 }}>
          <FoodSoldOutToggle itemId={item.id} businessLocationId={foodToggle.businessLocationId} initialSoldOut={foodToggle.soldOut} />
        </Box>
      ) : null}
    </Paper>
  );
}

export default BusinessItemListRow;
