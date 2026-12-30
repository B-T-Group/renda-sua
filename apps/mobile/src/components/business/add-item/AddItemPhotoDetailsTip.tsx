import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Icon, Text } from 'react-native-paper';
import { useTheme } from '../../../contexts/ThemeContext';

export interface SavedPhotoDetails {
  name: string;
  details?: string;
}

export function AddItemPhotoDetailsTip({
  onAddDetails,
  savedDetails,
  disabled = false,
}: {
  onAddDetails: () => void;
  savedDetails?: SavedPhotoDetails;
  disabled?: boolean;
}) {
  const { t } = useTranslation();
  const { colors, spacing } = useTheme();
  const saved = savedDetails?.name.trim() ? savedDetails : null;
  const action = saved
    ? t('business.addItem.photos.editDetails', 'Edit details →')
    : t('business.addItem.photos.addDetails', 'Add details →');

  return (
    <View
      testID="add-item-photo-details-tip"
      style={[
        styles.strip,
        {
          backgroundColor: colors.primaryHover,
          borderColor: colors.primary.main + '33',
          marginBottom: spacing.md,
        },
      ]}
    >
      <View style={styles.icon}>
        <Icon
          source={saved ? 'check-circle-outline' : 'lightbulb-outline'}
          size={20}
          color={colors.primary.main}
        />
      </View>
      <View style={styles.text}>
        <Text variant="bodyMedium" style={{ color: colors.text.primary }}>
          {saved
            ? t(
                'business.addItem.photos.detailsSaved',
                'Details saved: {{details}}',
                {
                  details: [saved.name.trim(), saved.details?.trim()]
                    .filter(Boolean)
                    .join(' — '),
                }
              )
            : t(
                'business.addItem.photos.detailsTip',
                'Clear, well-lit photos of the product work best. Want to help our AI?'
              )}
        </Text>
        <Pressable
          testID="add-item-photo-add-details"
          accessibilityRole="button"
          accessibilityLabel={action.replace(/\s*→$/, '')}
          accessibilityState={{ disabled }}
          disabled={disabled}
          onPress={onAddDetails}
          hitSlop={{ top: 4, bottom: 4, left: 8, right: 8 }}
          style={({ pressed }) => [
            styles.action,
            (pressed || disabled) && styles.dimmed,
          ]}
        >
          <Text
            variant="labelLarge"
            style={[styles.actionText, { color: colors.primary.main }]}
          >
            {action}
          </Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  strip: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingTop: 12,
  },
  icon: { paddingTop: 1 },
  text: { flex: 1, minWidth: 0 },
  action: {
    alignSelf: 'flex-start',
    minHeight: 44,
    justifyContent: 'center',
  },
  actionText: { fontWeight: '700' },
  dimmed: { opacity: 0.6 },
});
