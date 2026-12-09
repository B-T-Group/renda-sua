import React, { useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { useTranslation } from 'react-i18next';
import { IconButton, Text, TextInput } from 'react-native-paper';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../../../contexts/ThemeContext';
import { TABLE_SEATS_MAX, TABLE_ZONE_MAX_LENGTH } from '../../../utils/locationTables';

/** Bottom sheet frame shared by the Tables screen sheets. */
export function TableSheet({
  visible,
  onDismiss,
  title,
  subtitle,
  children,
  footer,
  testID,
}: {
  visible: boolean;
  onDismiss: () => void;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  footer: React.ReactNode;
  testID?: string;
}) {
  const { colors, spacing, shadows } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onDismiss}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <Pressable style={styles.scrim} onPress={onDismiss}>
          <Pressable
            testID={testID}
            style={[
              shadows.md,
              {
                backgroundColor: colors.surface,
                borderTopLeftRadius: 20,
                borderTopRightRadius: 20,
                paddingBottom: Math.max(insets.bottom, spacing.md),
                maxHeight: '92%',
              },
            ]}
            onPress={(e) => e.stopPropagation()}
          >
            <View style={[styles.grabber, { backgroundColor: colors.divider }]} />
            <View style={{ paddingHorizontal: spacing.lg, paddingTop: spacing.sm, gap: 4 }}>
              <Text variant="titleLarge" style={{ fontWeight: '700', color: colors.text.primary }}>
                {title}
              </Text>
              {subtitle ? (
                <Text variant="bodyMedium" style={{ color: colors.text.secondary }}>
                  {subtitle}
                </Text>
              ) : null}
            </View>
            <ScrollView
              contentContainerStyle={{ padding: spacing.lg, gap: spacing.md }}
              keyboardShouldPersistTaps="handled"
            >
              {children}
            </ScrollView>
            <View style={{ paddingHorizontal: spacing.lg, gap: spacing.sm }}>{footer}</View>
          </Pressable>
        </Pressable>
      </KeyboardAvoidingView>
    </Modal>
  );
}

export function FieldLabel({ children }: { children: string }) {
  const { colors } = useTheme();
  return (
    <Text
      variant="labelMedium"
      style={{ color: colors.text.secondary, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.4 }}
    >
      {children}
    </Text>
  );
}

/** Existing zones as chips, "+ New zone" opens a field. Tapping the chosen zone clears it. */
export function ZonePicker({
  zones,
  value,
  onChange,
  disabled,
}: {
  zones: string[];
  value: string | null;
  onChange: (zone: string | null) => void;
  disabled?: boolean;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const known = zones.some((z) => z.toLowerCase() === (value ?? '').toLowerCase());
  const [typing, setTyping] = useState(!!value && !known);
  return (
    <View style={{ gap: 8 }}>
      <FieldLabel>{t('business.tables.zoneOptional', 'Zone (optional)')}</FieldLabel>
      <View style={styles.wrap}>
        {zones.map((zone) => {
          const selected = value?.toLowerCase() === zone.toLowerCase() && !typing;
          return (
            <Pressable
              key={zone}
              testID={`zone-chip-${zone}`}
              accessibilityRole="button"
              accessibilityState={{ selected }}
              disabled={disabled}
              onPress={() => {
                setTyping(false);
                onChange(selected ? null : zone);
              }}
              style={[
                styles.pill,
                {
                  borderColor: selected ? colors.primary.main : colors.divider,
                  backgroundColor: selected ? colors.primarySubtle : colors.surface,
                },
              ]}
            >
              <Text
                variant="labelLarge"
                style={{ color: selected ? colors.primary.main : colors.text.primary, fontWeight: '600' }}
              >
                {zone}
              </Text>
            </Pressable>
          );
        })}
        <Pressable
          testID="zone-new"
          accessibilityRole="button"
          disabled={disabled}
          onPress={() => {
            setTyping(true);
            onChange(known ? null : value);
          }}
          style={[styles.pill, { borderColor: 'transparent' }]}
        >
          <Text variant="labelLarge" style={{ color: colors.primary.main, fontWeight: '700' }}>
            {t('business.tables.newZone', '+ New zone')}
          </Text>
        </Pressable>
      </View>
      {typing ? (
        <TextInput
          testID="zone-input"
          mode="outlined"
          dense
          autoFocus
          label={t('business.tables.zoneName', 'Zone name')}
          placeholder={t('business.tables.zonePlaceholder', 'e.g. Terrace')}
          value={value ?? ''}
          maxLength={TABLE_ZONE_MAX_LENGTH}
          onChangeText={(text) => onChange(text ? text : null)}
          disabled={disabled}
        />
      ) : null}
    </View>
  );
}

/** − n + with an empty state ("Not set"). */
export function SeatsStepper({
  value,
  onChange,
  label,
  disabled,
}: {
  value: number | null;
  onChange: (n: number | null) => void;
  label: string;
  disabled?: boolean;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  return (
    <View style={{ gap: 8 }}>
      <FieldLabel>{label}</FieldLabel>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
        <IconButton
          testID="seats-minus"
          icon="minus"
          mode="outlined"
          size={18}
          disabled={disabled || value == null}
          onPress={() => onChange(value == null || value <= 1 ? null : value - 1)}
          accessibilityLabel={t('business.tables.fewerSeats', 'Fewer seats')}
        />
        <Text
          variant="titleMedium"
          style={{ minWidth: 64, textAlign: 'center', fontWeight: '700', color: value == null ? colors.text.secondary : colors.text.primary }}
        >
          {value == null ? t('business.tables.seatsNotSet', 'Not set') : String(value)}
        </Text>
        <IconButton
          testID="seats-plus"
          icon="plus"
          mode="outlined"
          size={18}
          disabled={disabled || (value ?? 0) >= TABLE_SEATS_MAX}
          onPress={() => onChange(value == null ? 2 : Math.min(TABLE_SEATS_MAX, value + 1))}
          accessibilityLabel={t('business.tables.moreSeats', 'More seats')}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  scrim: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'flex-end' },
  grabber: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, marginTop: 8 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  pill: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999, borderWidth: 1 },
});
