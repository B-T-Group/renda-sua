import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Text } from 'react-native-paper';
import { useTheme } from '../../../contexts/ThemeContext';
import { fontFamily } from '../../../theme/fonts';

export type UrlImportStepIndex = 0 | 1 | 2;

export function UrlImportStepHeader({ step }: { step: UrlImportStepIndex }) {
  const { t } = useTranslation();
  const { colors, spacing } = useTheme();

  const labels = [
    t('business.urlImport.steps.pasteLink', '1. Paste link'),
    t('business.urlImport.steps.chooseProducts', '2. Choose products'),
    t('business.urlImport.steps.reviewPublish', '3. Review and publish'),
  ];

  return (
    <View
      style={[
        styles.wrap,
        {
          paddingHorizontal: spacing.md,
          paddingVertical: spacing.sm,
          borderBottomColor: colors.divider,
          backgroundColor: colors.surface,
        },
      ]}
      testID="url-import-step-header"
    >
      <View style={styles.bars}>
        {labels.map((label, idx) => {
          const active = idx <= step;
          return (
            <View
              key={label}
              style={[
                styles.bar,
                {
                  backgroundColor: active ? colors.primary.main : colors.divider,
                },
              ]}
            />
          );
        })}
      </View>
      <View style={styles.labels}>
        {labels.map((label, idx) => {
          const isCurrent = idx === step;
          return (
            <Text
              key={label}
              variant="labelSmall"
              numberOfLines={1}
              style={[
                styles.label,
                {
                  color: isCurrent ? colors.primary.main : colors.text.secondary,
                  fontFamily: isCurrent ? fontFamily.semibold : fontFamily.regular,
                },
              ]}
            >
              {label}
            </Text>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  bars: {
    flexDirection: 'row',
    gap: 6,
  },
  bar: {
    flex: 1,
    height: 3,
    borderRadius: 2,
  },
  labels: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 6,
    gap: 4,
  },
  label: {
    flex: 1,
    fontSize: 11,
  },
});
