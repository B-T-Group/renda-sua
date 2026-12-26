import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { Button, Text } from 'react-native-paper';
import { BottomSheet } from '../common/BottomSheet';
import { useTheme } from '../../contexts/ThemeContext';
import { fontFamily } from '../../theme/fonts';

export interface AddItemMethodSheetProps {
  visible: boolean;
  onDismiss: () => void;
  onSelectPhotos: () => void;
  onSelectUrl: () => void;
}

export function AddItemMethodSheet({
  visible,
  onDismiss,
  onSelectPhotos,
  onSelectUrl,
}: AddItemMethodSheetProps) {
  const { t } = useTranslation();
  const { colors, spacing, borderRadius } = useTheme();

  return (
    <BottomSheet
      visible={visible}
      onClose={onDismiss}
      title={t('business.addItem.title', 'Add an item')}
      snapPoints={['44%']}
      footer={
        <Button
          mode="contained-tonal"
          onPress={onDismiss}
          style={{ borderRadius: borderRadius.md }}
          contentStyle={{ height: 46 }}
          testID="add-item-method-cancel"
        >
          {t('common.cancel', 'Cancel')}
        </Button>
      }
    >
      <View style={{ gap: spacing.sm, paddingBottom: spacing.sm }}>
        <Pressable
          onPress={() => {
            onDismiss();
            onSelectPhotos();
          }}
          accessibilityRole="button"
          testID="add-item-method-photos"
          style={({ pressed }) => [
            styles.optionCard,
            {
              backgroundColor: colors.surface,
              borderColor: colors.divider,
              borderRadius: borderRadius.md,
              padding: spacing.md,
              opacity: pressed ? 0.85 : 1,
            },
          ]}
        >
          <View
            style={[
              styles.iconBox,
              {
                backgroundColor: colors.primarySubtle,
                borderRadius: borderRadius.sm,
              },
            ]}
          >
            <MaterialCommunityIcons
              name="camera-outline"
              size={22}
              color={colors.primary.main}
            />
          </View>
          <View style={styles.optionText}>
            <Text
              variant="titleSmall"
              style={{ color: colors.text.primary, fontFamily: fontFamily.semibold }}
            >
              {t('business.urlImport.chooser.photosTitle', 'Add from photos')}
            </Text>
            <Text
              variant="bodySmall"
              style={{ color: colors.text.secondary, marginTop: 2 }}
            >
              {t(
                'business.urlImport.chooser.photosSubtitle',
                'Take a photo or choose one from your gallery. We’ll fill in the details.'
              )}
            </Text>
          </View>
          <MaterialCommunityIcons
            name="chevron-right"
            size={20}
            color={colors.text.secondary}
          />
        </Pressable>

        <Pressable
          onPress={() => {
            onDismiss();
            onSelectUrl();
          }}
          accessibilityRole="button"
          testID="add-item-method-url"
          style={({ pressed }) => [
            styles.optionCard,
            {
              backgroundColor: colors.surface,
              borderColor: colors.primary.main,
              borderRadius: borderRadius.md,
              padding: spacing.md,
              opacity: pressed ? 0.85 : 1,
            },
          ]}
        >
          <View
            style={[
              styles.iconBox,
              {
                backgroundColor: colors.primarySubtle,
                borderRadius: borderRadius.sm,
              },
            ]}
          >
            <MaterialCommunityIcons
              name="link-variant"
              size={22}
              color={colors.primary.main}
            />
          </View>
          <View style={styles.optionText}>
            <Text
              variant="titleSmall"
              style={{ color: colors.text.primary, fontFamily: fontFamily.semibold }}
            >
              {t('business.urlImport.chooser.urlTitle', 'Import from URL')}
            </Text>
            <Text
              variant="bodySmall"
              style={{ color: colors.text.secondary, marginTop: 2 }}
            >
              {t(
                'business.urlImport.chooser.urlSubtitle',
                'Paste a link to a product or store page, then choose what to add.'
              )}
            </Text>
          </View>
          <MaterialCommunityIcons
            name="chevron-right"
            size={20}
            color={colors.text.secondary}
          />
        </Pressable>
      </View>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  optionCard: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    gap: 12,
  },
  iconBox: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  optionText: {
    flex: 1,
  },
});
