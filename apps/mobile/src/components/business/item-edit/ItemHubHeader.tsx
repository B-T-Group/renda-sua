import { Image, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { Switch, Text } from 'react-native-paper';
import { StatusPill } from '@/components/common/StatusPill';
import { useTheme } from '@/contexts/ThemeContext';
import type { BusinessCatalogItem } from '@/types/business/items';
import { itemThumbUrl } from '@/utils/businessItemUtils';
import { ItemEngagementLine } from '@/components/business/ItemEngagementLine';
import {
  canToggleItemActive,
  itemModerationColors,
  itemModerationDefaultLabel,
  itemModerationLabelKey,
} from '@/utils/items/itemStatusUi';

type Props = {
  item: BusinessCatalogItem;
  visible: boolean;
  toggling?: boolean;
  onToggleVisible: (next: boolean) => void;
};

/** Cover, name, status and the one instant control: "Visible to customers". */
export function ItemHubHeader({ item, visible, toggling = false, onToggleVisible }: Props) {
  const { t } = useTranslation();
  const { colors, spacing, borderRadius, shadows } = useTheme();
  const moderation = item.moderation_status;
  const pendingResubmit = (moderation === 'pending' || moderation === 'ai_reviewing') && Boolean(item.rejection_reason);
  const options = { category: item.rejection_category, pendingResubmit };
  const tone = itemModerationColors(moderation, colors, options);
  const live = moderation === 'approved' && visible;
  const canToggle = canToggleItemActive(moderation);
  const thumb = itemThumbUrl(item);

  return (
    <View
      testID="item-hub-header"
      style={[shadows.sm, { backgroundColor: colors.surface, borderRadius: borderRadius.card, marginBottom: spacing.md }]}
    >
      <View style={[styles.top, { padding: spacing.md, gap: spacing.md }]}>
        <View style={[styles.cover, { borderRadius: borderRadius.md, backgroundColor: colors.surfaceInput }]}>
          {thumb ? (
            <Image source={{ uri: thumb }} style={styles.coverImg} resizeMode="cover" />
          ) : (
            <MaterialCommunityIcons name="image-outline" size={32} color={colors.text.disabled} />
          )}
        </View>
        <View style={styles.flex}>
          <Text variant="titleLarge" numberOfLines={3} style={{ color: colors.text.primary, fontWeight: '700' }}>
            {item.name}
          </Text>
          <View style={[styles.pills, { marginTop: spacing.xs }]}>
            {live ? (
              <StatusPill
                compact
                label={t('business.itemEdit.status.live', 'Live')}
                backgroundColor={colors.success.main + '22'}
                textColor={colors.success.dark ?? colors.success.main}
              />
            ) : moderation ? (
              <StatusPill
                compact
                label={
                  moderation === 'approved'
                    ? t('business.itemEdit.status.hidden', 'Hidden')
                    : t(itemModerationLabelKey(moderation, options), itemModerationDefaultLabel(moderation, options))
                }
                backgroundColor={moderation === 'approved' ? colors.divider : tone.backgroundColor}
                textColor={moderation === 'approved' ? colors.text.secondary : tone.textColor}
              />
            ) : null}
            {item.sku ? (
              <StatusPill compact label={`${t('business.items.sku', 'SKU')} ${item.sku}`} backgroundColor={colors.divider} textColor={colors.text.secondary} />
            ) : null}
          </View>
          <ItemEngagementLine
            likesCount={item.likes_count}
            avgRating={item.avg_rating}
            ratingCount={item.rating_count}
            style={{ marginTop: spacing.xs }}
            testID="item-hub-engagement"
          />
        </View>
      </View>
      <View
        style={[
          styles.visible,
          { borderTopColor: colors.divider, paddingHorizontal: spacing.md, paddingVertical: spacing.sm },
        ]}
      >
        <View style={styles.flex}>
          <Text variant="titleSmall" style={{ color: colors.text.primary, fontWeight: '700' }}>
            {t('business.itemEdit.visible.title', 'Visible to customers')}
          </Text>
          <Text variant="bodySmall" style={{ color: colors.text.secondary }} testID="item-visible-hint">
            {canToggle
              ? t('business.itemEdit.visible.hint', 'Turn off to hide it without deleting.')
              : t('business.itemEdit.visible.locked', 'Available once approved.')}
          </Text>
        </View>
        <Switch
          value={canToggle && visible}
          disabled={!canToggle || toggling}
          onValueChange={onToggleVisible}
          accessibilityLabel={t('business.itemEdit.visible.title', 'Visible to customers')}
          testID="item-visible-switch"
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  top: { flexDirection: 'row', alignItems: 'center' },
  cover: { width: 76, height: 76, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  coverImg: { width: '100%', height: '100%' },
  flex: { flex: 1, minWidth: 0 },
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  visible: { flexDirection: 'row', alignItems: 'center', borderTopWidth: StyleSheet.hairlineWidth, gap: 12 },
});
