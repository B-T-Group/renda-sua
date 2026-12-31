import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from 'react-native-paper';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useTheme } from '../../../contexts/ThemeContext';

export function BusinessChoiceCard({
  icon,
  title,
  description,
  selected,
  disabled,
  onPress,
  testID,
  multiple = false,
}: {
  icon: string;
  title: string;
  description: string;
  selected: boolean;
  disabled?: boolean;
  onPress: () => void;
  testID: string;
  multiple?: boolean;
}) {
  const { colors, spacing, borderRadius, swiftRadius } = useTheme();
  const tint = colors.primaryTint ?? 'rgba(10,79,181,0.1)';
  const indicator = multiple
    ? selected
      ? 'checkbox-marked'
      : 'checkbox-blank-outline'
    : selected
    ? 'radiobox-marked'
    : 'radiobox-blank';
  const iconTile = (
    <View
      style={[
        styles.icon,
        { backgroundColor: tint, borderRadius: borderRadius?.icon ?? 12 },
      ]}
    >
      <MaterialCommunityIcons
        name={icon as never}
        size={24}
        color={colors.primary.main}
      />
    </View>
  );
  const mark = (
    <MaterialCommunityIcons
      name={indicator}
      size={24}
      color={selected ? colors.primary.main : colors.text.disabled}
    />
  );
  const titleText = (
    <Text
      variant="titleMedium"
      style={[
        multiple && styles.flex,
        { color: colors.text.primary, fontWeight: '700' },
      ]}
    >
      {title}
    </Text>
  );
  const descriptionText = (
    <Text
      variant="bodyMedium"
      style={{ color: colors.text.secondary, marginTop: multiple ? 0 : 4 }}
    >
      {description}
    </Text>
  );
  return (
    <Pressable
      accessibilityRole={multiple ? 'checkbox' : 'radio'}
      accessibilityLabel={multiple ? title + '. ' + description : undefined}
      accessibilityState={{ checked: selected, disabled: Boolean(disabled) }}
      testID={testID}
      disabled={disabled}
      onPress={onPress}
      style={[
        styles.option,
        multiple && styles.tall,
        {
          ...(swiftRadius?.card ?? { borderRadius: 16 }),
          borderColor: selected ? colors.primary.main : colors.divider,
          borderWidth: selected ? 2 : 1,
          backgroundColor: selected
            ? multiple
              ? 'rgba(10,79,181,0.08)'
              : tint
            : colors.surface,
          padding: spacing.md - (selected ? 1 : 0),
        },
      ]}
    >
      {multiple ? (
        <>
          <View style={styles.titleRow}>
            {iconTile}
            {titleText}
            {mark}
          </View>
          {descriptionText}
        </>
      ) : (
        <>
          {iconTile}
          <View style={styles.flex}>
            {titleText}
            {descriptionText}
          </View>
          {mark}
        </>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  option: { flexDirection: 'row', alignItems: 'flex-start', gap: 14 },
  tall: {
    minHeight: 112,
    flexDirection: 'column',
    alignItems: 'stretch',
    justifyContent: 'center',
    gap: 8,
  },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  icon: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
