import type { TFunction } from 'i18next';
import { earnMoney } from '../../../utils/agentHomeMode';
import type { ItemHubSummary } from '../../../utils/items/itemHubSummary';
import type { ReadinessKey } from '../../../utils/items/itemReadiness';

export type ItemSection = 'photos' | 'basics' | 'price' | 'stock' | 'delivery';

export function sectionTitle(t: TFunction, section: ItemSection): string {
  switch (section) {
    case 'photos':
      return t('business.itemEdit.sections.photos', 'Photos');
    case 'basics':
      return t('business.itemEdit.sections.basics', 'Basics');
    case 'price':
      return t('business.itemEdit.sections.price', 'Price & options');
    case 'stock':
      return t('business.itemEdit.sections.stock', 'Stock by location');
    default:
      return t('business.itemEdit.sections.delivery', 'Delivery & payment');
  }
}

export function readinessLabel(t: TFunction, key: ReadinessKey): string {
  switch (key) {
    case 'photos':
      return t('business.itemEdit.readiness.photos', 'Add a photo');
    case 'basics':
      return t('business.itemEdit.readiness.basics', 'Name and category');
    case 'price':
      return t('business.itemEdit.readiness.price', 'Set a price');
    default:
      return t('business.itemEdit.readiness.stock', 'Add stock at a location');
  }
}

export function sectionSummary(
  t: TFunction,
  section: ItemSection,
  s: ItemHubSummary,
  currency: string,
  language: string
): string {
  const dot = ' · ';
  if (section === 'photos') {
    if (s.photos.count === 0) return t('business.itemEdit.summary.noPhotos', 'No photos yet');
    const count = t('business.itemEdit.summary.photos', { count: s.photos.count, defaultValue: '{{count}} photos' });
    return s.photos.coverSet ? count + dot + t('business.itemEdit.summary.coverSet', 'cover set') : count;
  }
  if (section === 'basics') {
    const path = [s.basics.category, s.basics.subCategory].filter(Boolean).join(' › ');
    const parts = [path || t('business.itemEdit.summary.noCategory', 'No category yet')];
    if (s.basics.tagCount > 0) {
      parts.push(t('business.itemEdit.summary.tags', { count: s.basics.tagCount, defaultValue: '{{count}} tags' }));
    }
    return parts.join(dot);
  }
  if (section === 'price') {
    if (s.price.from == null) return t('business.itemEdit.summary.noPrice', 'No price yet');
    const money = earnMoney(s.price.from, currency, language);
    const parts = [
      s.price.optionCount > 0
        ? t('business.itemEdit.summary.priceFrom', { price: money, defaultValue: 'From {{price}}' })
        : money,
    ];
    if (s.price.optionCount > 0) {
      parts.push(t('business.itemEdit.summary.options', { count: s.price.optionCount, defaultValue: '{{count}} options' }));
    }
    if (s.price.hasLocationPrice) parts.push(t('business.itemEdit.summary.locationPrice', 'price varies by location'));
    return parts.join(dot);
  }
  if (section === 'stock') {
    if (s.stock.locations === 0) return t('business.itemEdit.summary.noStock', 'Not on sale at any location');
    return [
      t('business.itemEdit.summary.inStock', { count: s.stock.available, defaultValue: '{{count}} in stock' }),
      t('business.itemEdit.summary.locations', { count: s.stock.locations, defaultValue: '{{count}} locations' }),
    ].join(dot);
  }
  const parts = [t('business.itemEdit.summary.delivery', 'Delivery')];
  if (s.delivery.pickup) parts.push(t('business.itemEdit.summary.pickup', 'Store pickup'));
  if (s.delivery.shipping) parts.push(t('business.itemEdit.summary.shipping', 'Shipping'));
  if (s.delivery.payAtDelivery) parts.push(t('business.itemEdit.summary.payAtDelivery', 'Pay at delivery'));
  return parts.join(dot);
}

/** Editors on a rejected item say up front that a save sends it back for review. */
export function resubmitNote(
  t: TFunction,
  item: { moderation_status?: string | null }
): string | null {
  return item.moderation_status === 'rejected'
    ? t('business.itemEdit.resubmitNote', 'Saving a change sends this item back for review.')
    : null;
}
