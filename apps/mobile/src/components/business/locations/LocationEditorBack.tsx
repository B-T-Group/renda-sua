import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Button } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import { spacing } from '../../../theme/spacing';

export function LocationEditorBack({ onPress }: { onPress: () => void }) {
  const { t } = useTranslation();
  return (
    <View style={styles.wrap}>
      <Button
        testID="location-editor-back"
        icon="arrow-left"
        mode="text"
        onPress={onPress}
        compact
      >
        {t('common.back', 'Back')}
      </Button>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: 'flex-start', paddingHorizontal: spacing.sm, paddingTop: spacing.xs },
});
