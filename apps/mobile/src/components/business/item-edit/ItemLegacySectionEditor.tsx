import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Button } from 'react-native-paper';
import { useState } from 'react';
import { AddInventoryLocationDialog } from '@/components/business/AddInventoryLocationDialog';
import { BusinessItemRowActions } from '@/components/business/BusinessItemRowActions';
import { ItemInventoryLocationCard } from '@/components/business/ItemInventoryLocationCard';
import { ItemTaxCategorySection } from '@/components/business/item-detail/ItemTaxCategorySection';
import { ItemVariantsSection } from '@/components/business/variants/ItemVariantsSection';
import { useTheme } from '@/contexts/ThemeContext';
import type { BusinessCatalogItem } from '@/types/business/items';
import { isCookedFoodItem } from '@/utils/businessFood';
import { ItemEditorFrame } from './ItemEditorFrame';
import { sectionTitle, type ItemSection } from './itemEditCopy';

type Props = {
  item: BusinessCatalogItem;
  businessId: string;
  section: Extract<ItemSection, 'price' | 'stock' | 'delivery'>;
  presentation?: 'screen' | 'pane';
  onClose: () => void;
  onReload: () => void;
  onMessage: (message: string) => void;
  onOpenFulfillment: () => void;
};

/**
 * Interim content for the sections whose new editors land in the next PRs
 * (Price & options, Stock: M3; Delivery & payment: M4). Same components as the
 * old detail screen, now behind their hub row.
 */
export function ItemLegacySectionEditor({
  item,
  businessId,
  section,
  presentation,
  onClose,
  onReload,
  onMessage,
  onOpenFulfillment,
}: Props) {
  const { t } = useTranslation();
  const { spacing } = useTheme();
  const [addOpen, setAddOpen] = useState(false);
  const variants = (item.item_variants ?? []).filter((v) => v.is_active !== false);
  // Unchanged from the old detail screen until the Stock editor (M3) groups option rows.
  const rows = item.business_inventories ?? [];
  const isFood = isCookedFoodItem(item);

  return (
    <ItemEditorFrame title={sectionTitle(t, section)} onClose={onClose} presentation={presentation} testID={`item-legacy-${section}`}>
      {section === 'price' ? (
        <ItemVariantsSection item={item} businessId={businessId} onChanged={onReload} onMessage={onMessage} />
      ) : null}
      {section === 'price' || section === 'stock' ? (
        <View style={{ marginTop: spacing.md }}>
          {rows.map((row) => (
            <ItemInventoryLocationCard
              key={row.id}
              row={row}
              itemId={item.id}
              showFoodHours={isFood}
              currency={item.currency ?? 'XAF'}
              defaultPrice={item.price ?? 0}
              variants={variants}
              onSaved={onReload}
            />
          ))}
          <Button mode="outlined" icon="map-marker-plus" onPress={() => setAddOpen(true)}>
            {t('business.items.addToLocation', 'Add location')}
          </Button>
        </View>
      ) : null}
      {section === 'delivery' ? (
        <View style={{ gap: spacing.sm }}>
          <BusinessItemRowActions item={item} hideViewButton toggleVariant="inline" showIconActions={false} onSuccess={onReload} />
          <Button mode="outlined" icon="truck-delivery-outline" onPress={onOpenFulfillment}>
            {t('business.items.fulfillment.editCta', 'Fulfillment methods')}
          </Button>
          <ItemTaxCategorySection item={item} onChanged={onReload} onMessage={onMessage} />
        </View>
      ) : null}
      <AddInventoryLocationDialog
        visible={addOpen}
        item={item}
        onDismiss={() => setAddOpen(false)}
        onCreated={() => {
          onMessage(t('business.items.addToLocationSuccess', 'Stock added at location'));
          onReload();
        }}
      />
    </ItemEditorFrame>
  );
}
