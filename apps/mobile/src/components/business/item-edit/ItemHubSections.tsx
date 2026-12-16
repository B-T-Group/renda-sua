import { Image, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useTheme } from '@/contexts/ThemeContext';
import type { BusinessCatalogItem } from '@/types/business/items';
import { orderedItemImages } from '@/utils/itemImages';
import { itemHubSummary } from '@/utils/items/itemHubSummary';
import { itemReadiness, type ReadinessKey } from '@/utils/items/itemReadiness';
import { ItemHubRow } from './ItemHubRow';
import { sectionSummary, sectionTitle, type ItemSection } from './itemEditCopy';

const ICONS: Record<ItemSection, string> = {
  photos: 'image-multiple-outline',
  basics: 'text-box-outline',
  price: 'cash-multiple',
  stock: 'warehouse',
  delivery: 'truck-delivery-outline',
};

export const ITEM_SECTIONS: ItemSection[] = ['photos', 'basics', 'price', 'stock', 'delivery'];

type Props = {
  item: BusinessCatalogItem;
  onOpen: (section: ItemSection) => void;
  selected?: ItemSection | null;
};

/** The five section rows. Each opens one focused editor. */
export function ItemHubSections({ item, onOpen, selected }: Props) {
  const { t, i18n } = useTranslation();
  const currentLanguage = i18n.language ?? 'en';
  const { spacing, borderRadius, colors } = useTheme();
  const summary = itemHubSummary(item);
  const readiness = itemReadiness(item);
  const isDraft = item.moderation_status === 'draft';
  const todo = (section: ItemSection) => {
    if (!isDraft || section === 'delivery') return null;
    const step = readiness.steps.find((s) => s.key === (section as ReadinessKey));
    return step && !step.done ? t('business.itemEdit.todo', 'To do') : null;
  };
  const thumbs = orderedItemImages(item.item_images).slice(0, 5);
  const currency = item.currency ?? 'XAF';

  return (
    <View testID="item-hub-sections">
      {ITEM_SECTIONS.map((section) => (
        <ItemHubRow
          key={section}
          testID={`item-hub-row-${section}`}
          icon={ICONS[section]}
          title={sectionTitle(t, section)}
          summary={sectionSummary(t, section, summary, currency, currentLanguage)}
          todoLabel={todo(section)}
          selected={selected === section}
          badge={
            section === 'stock' && summary.stock.lowCount > 0
              ? {
                  tone: 'error',
                  label: t('business.itemEdit.summary.low', { count: summary.stock.lowCount, defaultValue: '{{count}} low' }),
                }
              : null
          }
          onPress={() => onOpen(section)}
        >
          {section === 'photos' && thumbs.length > 0 ? (
            <View style={[styles.thumbs, { marginTop: spacing.xs }]}>
              {thumbs.map((img) => (
                <Image
                  key={img.id ?? img.image_url}
                  source={{ uri: img.display_url || img.image_url }}
                  style={[styles.thumb, { borderRadius: borderRadius.sm, backgroundColor: colors.surfaceInput }]}
                />
              ))}
            </View>
          ) : null}
        </ItemHubRow>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  thumbs: { flexDirection: 'row', gap: 6 },
  thumb: { width: 36, height: 36 },
});
