import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Button, HelperText, Text, TextInput } from 'react-native-paper';
import { useTheme } from '../../../contexts/ThemeContext';
import {
  bulkPreviewText,
  checkBulk,
  parseWholeNumber,
} from '../../../utils/locationTables';
import { FieldLabel, SeatsStepper, TableSheet, ZonePicker } from './TableSheetParts';

export type AddManyValues = {
  prefix: string;
  from: number;
  to: number;
  zone: string | null;
  seats: number | null;
};

/** "Add many": prefix + from–to, zone and seats, with a live preview. */
export function AddManyTablesSheet({
  visible,
  zones,
  defaultFrom = 1,
  busy,
  error,
  onDismiss,
  onSubmit,
}: {
  visible: boolean;
  zones: string[];
  defaultFrom?: number;
  busy: boolean;
  error: string | null;
  onDismiss: () => void;
  onSubmit: (values: AddManyValues) => void;
}) {
  const { t } = useTranslation();
  const { colors, spacing, borderRadius } = useTheme();
  const [prefix, setPrefix] = useState('T');
  const [from, setFrom] = useState(String(defaultFrom));
  const [to, setTo] = useState(String(defaultFrom + 3));
  const [zone, setZone] = useState<string | null>(null);
  const [seats, setSeats] = useState<number | null>(null);

  useEffect(() => {
    if (!visible) return;
    setPrefix('T');
    setFrom(String(defaultFrom));
    setTo(String(defaultFrom + 3));
    setZone(null);
    setSeats(null);
  }, [visible, defaultFrom]);

  const check = checkBulk(prefix, parseWholeNumber(from), parseWholeNumber(to));
  const problem = check.ok
    ? null
    : check.reason === 'tooMany'
      ? t('business.tables.errors.tooMany', 'Add up to 100 tables at a time.')
      : check.reason === 'tooLong'
        ? t('business.tables.errors.nameTooLong', 'Use 40 characters or fewer.')
        : t('business.tables.errors.range', 'Check the numbers: "From" can’t be bigger than "To".');
  const details = [
    zone?.trim() || null,
    seats ? t('business.tables.seats', '{{count}} seats', { count: seats }) : null,
  ].filter(Boolean);

  return (
    <TableSheet
      testID="tables-add-many"
      visible={visible}
      onDismiss={onDismiss}
      title={t('business.tables.addManyTitle', 'Add many tables')}
      subtitle={t('business.tables.addManyHint', 'We number them for you. You can rename any table later.')}
      footer={
        <Button
          testID="tables-add-many-submit"
          mode="contained"
          loading={busy}
          disabled={busy || !check.ok}
          contentStyle={{ minHeight: 48 }}
          onPress={() =>
            check.ok &&
            onSubmit({
              prefix,
              from: parseWholeNumber(from) as number,
              to: parseWholeNumber(to) as number,
              zone: zone?.trim() || null,
              seats,
            })
          }
        >
          {check.ok
            ? t('business.tables.addCount', 'Add {{count}} tables', { count: check.count })
            : t('business.tables.addManyCta', 'Add tables')}
        </Button>
      }
    >
      <View style={{ flexDirection: 'row', gap: spacing.sm, alignItems: 'flex-end' }}>
        <View style={{ flex: 1.4, gap: 6 }}>
          <FieldLabel>{t('business.tables.prefixOptional', 'Prefix (optional)')}</FieldLabel>
          <TextInput testID="bulk-prefix" mode="outlined" dense value={prefix} onChangeText={setPrefix} maxLength={30} disabled={busy} />
        </View>
        <View style={{ flex: 1, gap: 6 }}>
          <FieldLabel>{t('business.tables.from', 'From')}</FieldLabel>
          <TextInput testID="bulk-from" mode="outlined" dense keyboardType="number-pad" value={from} onChangeText={(v) => setFrom(v.replace(/\D/g, ''))} maxLength={4} disabled={busy} />
        </View>
        <View style={{ flex: 1, gap: 6 }}>
          <FieldLabel>{t('business.tables.to', 'To')}</FieldLabel>
          <TextInput testID="bulk-to" mode="outlined" dense keyboardType="number-pad" value={to} onChangeText={(v) => setTo(v.replace(/\D/g, ''))} maxLength={4} disabled={busy} />
        </View>
      </View>
      <ZonePicker zones={zones} value={zone} onChange={setZone} disabled={busy} />
      <SeatsStepper
        label={t('business.tables.seatsPerTable', 'Seats per table (optional)')}
        value={seats}
        onChange={setSeats}
        disabled={busy}
      />
      <View
        testID="bulk-preview"
        style={{ padding: spacing.sm, borderRadius: borderRadius.md, backgroundColor: colors.pageBackground }}
      >
        <Text variant="bodySmall" style={{ color: colors.text.secondary }}>
          {check.ok
            ? [t('business.tables.preview', 'Preview'), bulkPreviewText(check.names), ...details].join(' · ')
            : problem}
        </Text>
      </View>
      {error ? (
        <HelperText type="error" visible>
          {error}
        </HelperText>
      ) : null}
    </TableSheet>
  );
}
