import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Button } from 'react-native-paper';
import { BusinessItemRowActions } from '@/components/business/BusinessItemRowActions';
import { ItemTaxCategorySection } from '@/components/business/item-detail/ItemTaxCategorySection';
import { useTheme } from '@/contexts/ThemeContext';
import type { BusinessCatalogItem } from '@/types/business/items';
import { ItemEditorFrame } from './ItemEditorFrame';
import { sectionTitle } from './itemEditCopy';

type Props = {
  item: BusinessCatalogItem;
  section: 'delivery';
  presentation?: 'screen' | 'pane';
  onClose: () => void;
  onReload: () => void;
  onMessage: (message: string) => void;
  onOpenFulfillment: () => void;
};

/**
 * Interim Delivery & payment content until its editor lands (M4). Same components as
 * the old detail screen, now behind their hub row.
 */
export function ItemLegacySectionEditor({ item, section, presentation, onClose, onReload, onMessage, onOpenFulfillment }: Props) {
  const { t } = useTranslation();
  const { spacing } = useTheme();
  return (
    <ItemEditorFrame title={sectionTitle(t, section)} onClose={onClose} presentation={presentation} testID={`item-legacy-${section}`}>
      <View style={{ gap: spacing.sm }}>
        <BusinessItemRowActions item={item} hideViewButton toggleVariant="inline" showIconActions={false} onSuccess={onReload} />
        <Button mode="outlined" icon="truck-delivery-outline" onPress={onOpenFulfillment}>
          {t('business.items.fulfillment.editCta', 'Fulfillment methods')}
        </Button>
        <ItemTaxCategorySection item={item} onChanged={onReload} onMessage={onMessage} />
      </View>
    </ItemEditorFrame>
  );
}
