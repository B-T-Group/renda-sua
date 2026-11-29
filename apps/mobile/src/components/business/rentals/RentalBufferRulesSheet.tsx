import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { Button, Divider, Text, TextInput } from 'react-native-paper';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../../contexts/ThemeContext';
import {
  bufferErrorText,
  type RentalBufferColumns,
  type RentalBufferLocationSettings,
  type RentalBufferSettings,
  useRentalBufferSettings,
} from '../../../hooks/useRentalBufferSettings';
import { parseBufferHours } from '../../../utils/rentals/rentalBufferInputs';
import { RentalBufferTimelineIllustration } from '../../rentals/RentalBufferTimelineIllustration';

type Pair = { pickup: string; buffer: string };
type Hours = { pickup: number; buffer: number };

function pairFrom(columns: RentalBufferColumns): Pair {
  return {
    pickup: columns.rental_pickup_window_hours == null ? '' : String(columns.rental_pickup_window_hours),
    buffer: columns.rental_return_buffer_hours == null ? '' : String(columns.rental_return_buffer_hours),
  };
}

function columnsFrom(pair: Pair): RentalBufferColumns | null {
  const pickup = parseBufferHours(pair.pickup, 1);
  const buffer = parseBufferHours(pair.buffer, 0);
  if (pickup === undefined || buffer === undefined) return null;
  return { rental_pickup_window_hours: pickup, rental_return_buffer_hours: buffer };
}

function locationDefaults(loc: RentalBufferLocationSettings, fallback: Hours): Hours {
  const inherits = loc.rental_pickup_window_hours == null && loc.rental_return_buffer_hours == null;
  if (!inherits) return fallback;
  return { pickup: loc.effective.pickup_window_hours, buffer: loc.effective.return_buffer_hours };
}

function HoursInputs({ pair, defaults, onChange }: { pair: Pair; defaults: Hours; onChange: (next: Pair) => void }) {
  const { t } = useTranslation();
  return (
    <View style={styles.inputs}>
      <TextInput
        mode="outlined"
        dense
        style={styles.input}
        keyboardType="number-pad"
        label={t('business.rentals.buffers.pickupLabel', 'Pickup window (hours after start)')}
        placeholder={t('business.rentals.buffers.defaultHours', 'Default ({{hours}}h)', { hours: defaults.pickup })}
        value={pair.pickup}
        onChangeText={(pickup) => onChange({ ...pair, pickup })}
      />
      <TextInput
        mode="outlined"
        dense
        style={styles.input}
        keyboardType="number-pad"
        label={t('business.rentals.buffers.bufferLabel', 'Return grace (hours after end)')}
        placeholder={t('business.rentals.buffers.defaultHours', 'Default ({{hours}}h)', { hours: defaults.buffer })}
        value={pair.buffer}
        onChangeText={(buffer) => onChange({ ...pair, buffer })}
      />
    </View>
  );
}

interface SectionProps {
  title: string;
  hint: string;
  initial: RentalBufferColumns;
  defaults: Hours;
  onSave: (columns: RentalBufferColumns) => Promise<void>;
  testID: string;
}

function useSectionSave(onSave: SectionProps['onSave']) {
  const { t } = useTranslation();
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const save = async (pair: Pair) => {
    const columns = columnsFrom(pair);
    if (!columns) {
      setStatus({ ok: false, text: t('business.rentals.buffers.invalid', 'Pickup window is 1–24 hours and return grace is 0–24 hours.') });
      return;
    }
    setSaving(true);
    try {
      await onSave(columns);
      setStatus({ ok: true, text: t('business.rentals.buffers.saved', 'Rental rules saved') });
    } catch (error: any) {
      setStatus({ ok: false, text: bufferErrorText(error, t('business.rentals.saveFailed', 'Save failed')) });
    } finally {
      setSaving(false);
    }
  };
  return { saving, status, save };
}

function HoursSection({ title, hint, initial, defaults, onSave, testID }: SectionProps) {
  const { t } = useTranslation();
  const { colors, typography } = useTheme();
  const [pair, setPair] = useState(pairFrom(initial));
  const { saving, status, save } = useSectionSave(onSave);
  useEffect(() => setPair(pairFrom(initial)), [initial]);
  return (
    <View testID={testID} style={styles.section}>
      <Text style={[typography.subtitle2, { color: colors.text.primary }]}>{title}</Text>
      <Text style={[typography.caption, { color: colors.text.secondary }]}>{hint}</Text>
      <HoursInputs pair={pair} defaults={defaults} onChange={setPair} />
      {status ? (
        <Text style={[typography.caption, { color: status.ok ? colors.success.main : colors.error.main }]}>{status.text}</Text>
      ) : null}
      <Button mode="outlined" compact disabled={saving} loading={saving} onPress={() => void save(pair)} style={styles.save}>
        {t('common.save', 'Save')}
      </Button>
    </View>
  );
}

function hoursOf(settings: RentalBufferSettings): { platform: Hours; business: Hours } {
  const platform = {
    pickup: settings.platform_defaults.pickup_window_hours,
    buffer: settings.platform_defaults.return_buffer_hours,
  };
  const business = {
    pickup: settings.business.rental_pickup_window_hours ?? platform.pickup,
    buffer: settings.business.rental_return_buffer_hours ?? platform.buffer,
  };
  return { platform, business };
}

function RulesExplainer({ hours }: { hours: Hours }) {
  const { t } = useTranslation();
  const { colors, typography } = useTheme();
  return (
    <>
      <RentalBufferTimelineIllustration
        pickupHours={hours.pickup}
        bufferHours={hours.buffer}
        label={t('business.rentals.buffers.illustration', 'Timeline: the renter picks up within {{pickup}} hours of the start, and the item is free again {{buffer}} hours after the return is due.', { pickup: hours.pickup, buffer: hours.buffer })}
        pickupCaption={t('business.rentals.buffers.pickupCaption', 'Pickup window')}
        rentalCaption={t('business.rentals.buffers.rentalCaption', 'Rental')}
        bufferCaption={t('business.rentals.buffers.bufferCaption', 'Grace & turnaround')}
      />
      <Text style={[typography.body2, { color: colors.text.secondary }]}>
        {t('business.rentals.buffers.body', 'A booking not picked up in the pickup window is cancelled; a paid reservation fee stays with you. Late fees apply to hourly listings only, after the return grace. Between two rentals the item stays unavailable for the return grace, so you can receive and check it. If an earlier rental comes back late, the next pickup window starts when the item is back.')}
      </Text>
    </>
  );
}

function RulesBody({ settings, saveBusiness, saveLocation }: {
  settings: RentalBufferSettings;
  saveBusiness: (columns: RentalBufferColumns) => Promise<void>;
  saveLocation: (id: string, columns: RentalBufferColumns) => Promise<void>;
}) {
  const { t } = useTranslation();
  const { platform, business } = hoursOf(settings);
  return (
    <View style={styles.body}>
      <RulesExplainer hours={business} />
      <HoursSection
        testID="rental-buffer-business"
        title={t('business.rentals.buffers.businessTitle', 'All locations')}
        hint={t('business.rentals.buffers.businessHint', 'Leave empty to use the platform default ({{pickup}}h pickup, {{buffer}}h grace).', { pickup: platform.pickup, buffer: platform.buffer })}
        initial={settings.business}
        defaults={platform}
        onSave={saveBusiness}
      />
      {settings.locations.map((loc) => (
        <View key={loc.id} style={styles.body}>
          <Divider />
          <HoursSection
            testID={`rental-buffer-location-${loc.id}`}
            title={loc.name}
            hint={t('business.rentals.buffers.locationHint', 'Overrides the business default for this location. A listing can override it again.')}
            initial={loc}
            defaults={locationDefaults(loc, business)}
            onSave={(columns) => saveLocation(loc.id, columns)}
          />
        </View>
      ))}
    </View>
  );
}

/**
 * Catalog header entry for the pickup window and return grace;
 * opens a sheet with business defaults and per-location overrides.
 */
export function RentalBufferRulesEntry() {
  const { t } = useTranslation();
  const { colors, typography, spacing, borderRadius, shadows } = useTheme();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const [open, setOpen] = useState(false);
  const { settings, saveBusiness, saveLocation } = useRentalBufferSettings();
  if (!settings) return null;
  return (
    <>
      <Pressable
        testID="rental-buffer-rules-entry"
        accessibilityRole="button"
        onPress={() => setOpen(true)}
        style={[styles.entry, { backgroundColor: colors.surface, borderColor: colors.divider, borderRadius: borderRadius.card, padding: spacing.sm }]}
      >
        <MaterialCommunityIcons name="clock-outline" size={20} color={colors.primary.main} />
        <Text style={[typography.subtitle2, styles.grow, { color: colors.text.primary }]}>
          {t('business.rentals.buffers.title', 'Pickup & return rules')}
        </Text>
        <MaterialCommunityIcons name="chevron-right" size={20} color={colors.text.secondary} />
      </Pressable>
      <Modal visible={open} transparent animationType="slide" onRequestClose={() => setOpen(false)} statusBarTranslucent>
        <Pressable style={styles.scrim} onPress={() => setOpen(false)}>
          <Pressable
            onPress={(e) => e.stopPropagation()}
            style={[styles.sheet, shadows.md, { maxHeight: height * 0.85, backgroundColor: colors.surface, borderTopLeftRadius: borderRadius.xl, borderTopRightRadius: borderRadius.xl, paddingBottom: insets.bottom + spacing.md }]}
          >
            <Text variant="titleLarge" style={{ color: colors.text.primary, marginBottom: spacing.sm }}>
              {t('business.rentals.buffers.title', 'Pickup & return rules')}
            </Text>
            <ScrollView keyboardShouldPersistTaps="handled">
              <RulesBody settings={settings} saveBusiness={saveBusiness} saveLocation={saveLocation} />
            </ScrollView>
            <Button mode="contained" onPress={() => setOpen(false)} style={{ marginTop: spacing.sm }}>
              {t('common.done', 'Done')}
            </Button>
          </Pressable>
        </Pressable>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  entry: { flexDirection: 'row', alignItems: 'center', gap: 8, borderWidth: 1, minHeight: 44 },
  grow: { flex: 1 },
  scrim: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.4)' },
  sheet: { padding: 16 },
  body: { gap: 12 },
  section: { gap: 6 },
  inputs: { gap: 8 },
  input: { backgroundColor: 'transparent' },
  save: { alignSelf: 'flex-start' },
});
