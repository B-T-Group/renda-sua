import { Box, Button, Typography } from '@mui/material';
import React from 'react';
import { useTranslation } from 'react-i18next';
import type { InventoryItem } from '../../hooks/useInventoryItems';
import DashboardItemCard from '../common/DashboardItemCard';
import type { CategoryShelf } from '../../utils/categoryShelves';

export interface CategoryShelvesProps {
  shelves: Array<CategoryShelf<InventoryItem>>;
  moreItems: InventoryItem[];
  onSeeAll: (categoryName: string) => void;
  formatCurrency: (amount: number, currency?: string) => string;
  onOrderClick: (item: InventoryItem, selectionId?: string | null) => void;
  onAddToCart: (item: InventoryItem, selectionId?: string | null) => void;
  isPublicView: boolean;
  canOrder: boolean;
  showCartButtons: boolean;
  loginButtonText: string;
  orderButtonText: string;
  addToCartButtonText: string;
  buyNowButtonText: string;
  /** Renders the "More items" grid (the page owns grid layout and the promo tile). */
  renderMoreGrid: (items: InventoryItem[]) => React.ReactNode;
}

const SHELF_CARD_WIDTH = { xs: 168, sm: 200, md: 230 } as const;

/** Titled category shelves with horizontal item rows for the default shop browse view. */
export function CategoryShelves({
  shelves,
  moreItems,
  onSeeAll,
  renderMoreGrid,
  ...cardProps
}: CategoryShelvesProps) {
  const { t } = useTranslation();
  const seeAll = t('public.items.shelves.seeAll', 'See all');

  return (
    <Box data-testid="category-shelves" sx={{ width: '100%', minWidth: 0 }}>
      {shelves.map((shelf) => (
        <Box
          component="section"
          key={shelf.key}
          aria-label={shelf.name}
          data-testid="category-shelf"
          sx={{ mb: 3, width: '100%', minWidth: 0 }}
        >
          <Box
            sx={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 1,
              mb: 1,
            }}
          >
            <Typography
              variant="subtitle1"
              component="h3"
              fontWeight={800}
              sx={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
            >
              {shelf.name}
            </Typography>
            <Button
              size="small"
              onClick={() => onSeeAll(shelf.name)}
              aria-label={`${seeAll} ${shelf.name}`}
              sx={{ flexShrink: 0, fontWeight: 700, textTransform: 'none' }}
            >
              {seeAll}
            </Button>
          </Box>
          <Box
            sx={{
              display: 'flex',
              gap: { xs: 1.5, sm: 2 },
              overflowX: 'auto',
              pb: 1,
              scrollSnapType: 'x proximity',
              WebkitOverflowScrolling: 'touch',
              scrollbarWidth: 'thin',
            }}
          >
            {shelf.items.map((inventoryItem) => (
              <Box
                key={inventoryItem.id}
                sx={{
                  flex: '0 0 auto',
                  width: SHELF_CARD_WIDTH,
                  minWidth: SHELF_CARD_WIDTH,
                  scrollSnapAlign: 'start',
                }}
              >
                <DashboardItemCard
                  item={inventoryItem}
                  viewsCount={inventoryItem.viewsCount}
                  estimatedDistance={inventoryItem.distance_text}
                  {...cardProps}
                />
              </Box>
            ))}
          </Box>
        </Box>
      ))}

      {moreItems.length > 0 ? (
        <Box component="section" sx={{ mt: 1 }} data-testid="category-shelves-more">
          <Typography variant="subtitle1" component="h3" fontWeight={800} sx={{ mb: 1.5 }}>
            {t('public.items.shelves.moreItems', 'More items')}
          </Typography>
          {renderMoreGrid(moreItems)}
        </Box>
      ) : null}
    </Box>
  );
}
