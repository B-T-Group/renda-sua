import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Button, Modal, Portal, Text } from 'react-native-paper';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../../../contexts/ThemeContext';
import { BUSINESS_FOCUS_VALUES, type BusinessFocus } from '../../../types/businessFocus';

const TITLE_KEY: Record<BusinessFocus, string> = {
  sell_items: 'business.focus.choice.sellTitle',
  rent_items: 'business.focus.choice.rentTitle',
  both: 'business.focus.choice.bothTitle',
};

type Props = {
  visible: boolean;
  current: BusinessFocus;
  saving: boolean;
  error: string | null;
  onDismiss: () => void;
  onSave: (focus: BusinessFocus) => void;
};

/** Bottom sheet behind the Home "Change what my business does" link. */
export function BusinessFocusSwitchSheet({ visible, current, saving, error, onDismiss, onSave }: Props) {
  const { t } = useTranslation();
  const { colors, spacing, borderRadius } = useTheme();
  const insets = useSafeAreaInsets();
  const [value, setValue] = useState<BusinessFocus>(current);

  useEffect(() => {
    if (visible) setValue(current);
  }, [visible, current]);

  return (
    <Portal>
      <Modal
        visible={visible}
        onDismiss={onDismiss}
        style={styles.modal}
        contentContainerStyle={[
          styles.sheet,
          {
            backgroundColor: colors.surface,
            borderTopLeftRadius: 24,
            borderTopRightRadius: 24,
            padding: spacing.lg,
            paddingTop: spacing.sm,
            paddingBottom: spacing.lg + insets.bottom,
          },
        ]}
      >
        <View style={[styles.grabber, { backgroundColor: colors.borderStrong ?? colors.divider }]} />
        <Text variant="titleLarge" style={{ color: colors.text.primary, fontWeight: '700' }}>
          {t('business.focus.switchSheet.title', 'What does your business do?')}
        </Text>
        <Text variant="bodyMedium" style={{ color: colors.text.secondary, marginTop: 4, marginBottom: spacing.xs }}>
          {t(
            'business.focus.switchSheet.subtitle',
            'Your Home adapts. Nothing is lost: items, rentals and orders stay as they are.'
          )}
        </Text>
        {BUSINESS_FOCUS_VALUES.map((focus, index) => {
          const selected = value === focus;
          return (
            <Pressable
              key={focus}
              testID={`business-focus-switch-${focus}`}
              accessibilityRole="radio"
              accessibilityState={{ checked: selected }}
              onPress={() => setValue(focus)}
              style={[
                styles.row,
                {
                  borderBottomColor: colors.divider,
                  borderBottomWidth: index < BUSINESS_FOCUS_VALUES.length - 1 ? StyleSheet.hairlineWidth : 0,
                },
              ]}
            >
              <MaterialCommunityIcons
                name={selected ? 'radiobox-marked' : 'radiobox-blank'}
                size={24}
                color={selected ? colors.primary.main : colors.text.disabled}
              />
              <Text variant="titleMedium" style={{ color: colors.text.primary, fontWeight: '600' }}>
                {t(TITLE_KEY[focus])}
              </Text>
            </Pressable>
          );
        })}
        {error ? (
          <Text variant="bodySmall" style={{ color: colors.error.main, marginTop: spacing.xs }}>
            {error}
          </Text>
        ) : null}
        <Button
          mode="contained"
          testID="business-focus-switch-save"
          loading={saving}
          disabled={saving}
          onPress={() => (value === current ? onDismiss() : onSave(value))}
          style={{ marginTop: spacing.sm, borderRadius: borderRadius.button }}
          contentStyle={{ height: 48 }}
          labelStyle={{ fontWeight: '700' }}
        >
          {t('business.focus.switchSheet.save', 'Save')}
        </Button>
      </Modal>
    </Portal>
  );
}

const styles = StyleSheet.create({
  modal: { justifyContent: 'flex-end', margin: 0 },
  sheet: { width: '100%' },
  grabber: { width: 40, height: 4, borderRadius: 2, alignSelf: 'center', marginBottom: 16 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 14 },
});
