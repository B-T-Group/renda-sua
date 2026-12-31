import React, { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Text } from 'react-native-paper';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useTheme } from '../../../contexts/ThemeContext';

export interface SelectableLocation {
  id: string;
  name?: string | null;
  is_restaurant?: boolean | null;
  addressLine?: string | null;
}

export function useLocationTypeLabel() {
  const { t } = useTranslation();
  return (isRestaurant?: boolean | null) =>
    isRestaurant
      ? t('locationPicker.restaurant', 'Restaurant')
      : t('locationPicker.store', 'Store');
}

export function LocationTypeChip({
  isRestaurant,
}: {
  isRestaurant?: boolean | null;
}) {
  const { colors } = useTheme();
  const label = useLocationTypeLabel();
  return (
    <View
      style={[
        styles.chip,
        {
          backgroundColor: isRestaurant
            ? colors.warning.main + '20'
            : colors.primaryTint,
        },
      ]}
    >
      <Text
        style={{
          fontSize: 12,
          fontWeight: '600',
          color: isRestaurant ? colors.warning.dark : colors.primary.main,
        }}
      >
        {label(isRestaurant)}
      </Text>
    </View>
  );
}

/** Shared location picker, originally used by the business Orders screen. */
export function LocationPickerModal({
  open,
  locations,
  selectedId,
  onClose,
  onSelect,
  allLabel,
  details,
}: {
  open: boolean;
  locations: SelectableLocation[];
  selectedId?: string;
  onClose: () => void;
  onSelect: (id: string | null) => void;
  allLabel?: string;
  details?: Record<string, string>;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const typeLabel = useLocationTypeLabel();
  if (!open) return null;
  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.scrim}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel={t('common.cancel', 'Cancel')}
        />
        <View style={[styles.sheet, { backgroundColor: colors.surface }]}>
          <Text
            variant="titleMedium"
            style={[styles.sheetTitle, { color: colors.text.primary }]}
          >
            {t('locationPicker.choose', 'Choose a location')}
          </Text>
          <ScrollView>
            {allLabel ? (
              <PickerRow
                label={allLabel}
                selected={!selectedId}
                onPress={() => onSelect(null)}
              />
            ) : null}
            {locations.map((location) => {
              const name =
                location.name?.trim() ||
                t('locationPicker.unnamed', 'Location');
              const detail = details?.[location.id] || location.addressLine;
              return (
                <PickerRow
                  key={location.id}
                  testID={'location-picker-option-' + location.id}
                  label={name}
                  detail={detail || undefined}
                  type={typeLabel(location.is_restaurant)}
                  isRestaurant={location.is_restaurant === true}
                  selected={selectedId === location.id}
                  onPress={() => onSelect(location.id)}
                />
              );
            })}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

function PickerRow({
  label,
  detail,
  type,
  isRestaurant,
  selected,
  onPress,
  testID,
}: {
  label: string;
  detail?: string;
  type?: string;
  isRestaurant?: boolean;
  selected: boolean;
  onPress: () => void;
  testID?: string;
}) {
  const { colors } = useTheme();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={[label, type, detail].filter(Boolean).join(', ')}
      accessibilityState={{ selected }}
      onPress={onPress}
      style={[
        styles.pickerRow,
        {
          borderBottomColor: colors.divider,
          backgroundColor: selected ? colors.primaryTint : colors.surface,
        },
      ]}
    >
      <View style={styles.flex}>
        <Text
          numberOfLines={2}
          style={{
            color: selected ? colors.primary.main : colors.text.primary,
            fontWeight: selected ? '700' : '500',
          }}
        >
          {label}
        </Text>
        {detail ? (
          <Text
            numberOfLines={1}
            style={{ fontSize: 12, color: colors.text.secondary, marginTop: 2 }}
          >
            {detail}
          </Text>
        ) : null}
      </View>
      {type ? <LocationTypeChip isRestaurant={isRestaurant} /> : null}
      {selected ? (
        <MaterialCommunityIcons
          name="check"
          size={20}
          color={colors.primary.main}
        />
      ) : null}
    </Pressable>
  );
}

export function BusinessLocationSelector({
  locations,
  selectedId,
  onSelect,
  disabled = false,
  details,
  testID = 'business-location-selector',
}: {
  locations: SelectableLocation[];
  selectedId?: string;
  onSelect: (id: string) => void;
  disabled?: boolean;
  details?: Record<string, string>;
  testID?: string;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const [open, setOpen] = useState(false);
  const typeLabel = useLocationTypeLabel();
  const selected = locations.find((l) => l.id === selectedId);
  if (locations.length === 0) return null;
  const canSwitch = locations.length > 1 && !disabled;
  const name =
    selected?.name?.trim() || t('locationPicker.choose', 'Choose a location');
  return (
    <View style={styles.wrap}>
      <Pressable
        testID={testID}
        accessibilityRole={locations.length > 1 ? 'button' : undefined}
        accessibilityLabel={[
          t('locationPicker.label', 'Location'),
          name,
          selected ? typeLabel(selected.is_restaurant) : '',
        ]
          .filter(Boolean)
          .join(', ')}
        accessibilityState={{
          disabled: locations.length > 1 ? disabled : false,
          expanded: open,
        }}
        disabled={!canSwitch}
        onPress={() => setOpen(true)}
        style={[
          styles.field,
          {
            backgroundColor: colors.surface,
            borderColor: colors.primary.main,
            opacity: disabled ? 0.6 : 1,
          },
        ]}
      >
        <MaterialCommunityIcons
          name={
            selected?.is_restaurant
              ? 'silverware-fork-knife'
              : 'storefront-outline'
          }
          size={22}
          color={colors.primary.main}
        />
        <View style={styles.flex}>
          <Text style={{ fontSize: 12, color: colors.text.secondary }}>
            {locations.length > 1
              ? t('locationPicker.change', 'Switch location')
              : t('locationPicker.label', 'Location')}
          </Text>
          <Text
            numberOfLines={2}
            style={{
              fontSize: 16,
              fontWeight: '700',
              color: colors.text.primary,
            }}
          >
            {name}
          </Text>
        </View>
        {selected ? (
          <LocationTypeChip isRestaurant={selected.is_restaurant} />
        ) : null}
        {locations.length > 1 ? (
          <MaterialCommunityIcons
            name="chevron-down"
            size={22}
            color={colors.text.secondary}
          />
        ) : null}
      </Pressable>
      {locations.length > 1 ? (
        <LocationPickerModal
          open={open}
          locations={locations}
          selectedId={selectedId}
          details={details}
          onClose={() => setOpen(false)}
          onSelect={(id) => {
            setOpen(false);
            if (id && id !== selectedId) onSelect(id);
          }}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginBottom: 12 },
  flex: { flex: 1, minWidth: 0 },
  field: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 60,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  chip: {
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 3,
    flexShrink: 0,
  },
  scrim: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.35)',
    justifyContent: 'center',
    padding: 24,
  },
  sheet: { borderRadius: 12, overflow: 'hidden', maxHeight: '75%' },
  sheetTitle: { fontWeight: '700', padding: 16 },
  pickerRow: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
});
