import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Button, HelperText, Text, TextInput } from 'react-native-paper';
import { useTheme } from '../../../contexts/ThemeContext';
import type { LocationTable } from '../../../types/locationTables';
import { TABLE_NAME_MAX_LENGTH } from '../../../utils/locationTables';
import { FieldLabel, SeatsStepper, TableSheet, ZonePicker } from './TableSheetParts';

export type EditTableValues = { name: string; zone: string | null; seats: number | null };

/** Add one table (table = null) or edit/archive one. */
export function EditTableSheet({
  visible,
  table,
  zones,
  busy,
  error,
  onDismiss,
  onSave,
  onArchive,
}: {
  visible: boolean;
  table: LocationTable | null;
  zones: string[];
  busy: boolean;
  error: string | null;
  onDismiss: () => void;
  onSave: (values: EditTableValues) => void;
  onArchive: () => void;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const [name, setName] = useState('');
  const [zone, setZone] = useState<string | null>(null);
  const [seats, setSeats] = useState<number | null>(null);
  const [confirmArchive, setConfirmArchive] = useState(false);

  useEffect(() => {
    if (!visible) return;
    setName(table?.name ?? '');
    setZone(table?.zone ?? null);
    setSeats(table?.seats ?? null);
    setConfirmArchive(false);
  }, [visible, table]);

  const trimmed = name.trim().replace(/\s+/g, ' ');
  const inUse = (table?.active_orders?.length ?? 0) > 0;

  return (
    <TableSheet
      testID="tables-edit"
      visible={visible}
      onDismiss={onDismiss}
      title={table ? t('business.tables.editTitle', 'Edit table') : t('business.tables.addOneTitle', 'Add a table')}
      footer={
        <>
          <Button
            testID="tables-edit-save"
            mode="contained"
            loading={busy}
            disabled={busy || !trimmed}
            contentStyle={{ minHeight: 48 }}
            onPress={() => onSave({ name: trimmed, zone: zone?.trim() || null, seats })}
          >
            {table ? t('business.tables.save', 'Save') : t('business.tables.addOne', 'Add table')}
          </Button>
          {table ? (
            <>
              <Button
                testID="tables-edit-archive"
                mode="text"
                textColor={colors.error.main}
                disabled={busy}
                onPress={() => (confirmArchive ? onArchive() : setConfirmArchive(true))}
              >
                {confirmArchive
                  ? t('business.tables.deleteConfirm', 'Tap again to delete {{name}}', { name: table.name })
                  : t('business.tables.delete', 'Delete table')}
              </Button>
              <Text variant="bodySmall" style={{ color: colors.text.secondary, textAlign: 'center' }}>
                {inUse
                  ? t('business.tables.deleteInUse', 'An order is at this table now. It keeps the table.')
                  : t('business.tables.deleteKeeps', 'Orders that already have this table keep it.')}
              </Text>
            </>
          ) : null}
        </>
      }
    >
      <View style={{ gap: 6 }}>
        <FieldLabel>{t('business.tables.name', 'Name')}</FieldLabel>
        <TextInput
          testID="table-name-input"
          mode="outlined"
          dense
          autoFocus={!table}
          placeholder={t('business.tables.namePlaceholder', 'e.g. 5 or Terrace 2')}
          value={name}
          onChangeText={setName}
          maxLength={TABLE_NAME_MAX_LENGTH}
          disabled={busy}
          right={<TextInput.Affix text={`${name.length}/${TABLE_NAME_MAX_LENGTH}`} />}
        />
      </View>
      <ZonePicker zones={zones} value={zone} onChange={setZone} disabled={busy} />
      <SeatsStepper
        label={t('business.tables.seatsOptional', 'Seats (optional)')}
        value={seats}
        onChange={setSeats}
        disabled={busy}
      />
      {error ? (
        <HelperText type="error" visible>
          {error}
        </HelperText>
      ) : null}
    </TableSheet>
  );
}
