import React, { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Chip, Text, TextInput } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../../contexts/ThemeContext';
import { fontFamily } from '../../../theme/fonts';
import type { UrlImportCandidate } from '../../../types/business/urlImport';
import {
  parseUrlImportWeight,
  URL_IMPORT_WEIGHT_UNITS,
  type UrlImportAttributeForm,
} from '../../../utils/urlImportEnrichment';
import { ItemFormOptionDialog } from '../item-form/ItemFormOptionDialog';

export function UrlImportProductDetails({
  value,
  candidate,
  disabled,
  onChange,
}: {
  value: UrlImportAttributeForm;
  candidate?: UrlImportCandidate;
  disabled: boolean;
  onChange: (value: UrlImportAttributeForm) => void;
}) {
  const { t } = useTranslation();
  const { colors, spacing } = useTheme();
  const [unitOpen, setUnitOpen] = useState(false);
  const patch = (next: Partial<UrlImportAttributeForm>) =>
    onChange({ ...value, ...next });
  const invalidWeight = parseUrlImportWeight(value.weight) === undefined;
  const row = {
    flexDirection: 'row' as const,
    gap: spacing.sm,
    alignItems: 'flex-start' as const,
  };
  const input = { backgroundColor: colors.surface };

  return (
    <View style={{ gap: spacing.sm }} testID="url-import-product-details">
      <Text
        variant="titleSmall"
        style={{
          color: colors.text.primary,
          fontFamily: fontFamily.semibold,
          marginTop: spacing.sm,
        }}
      >
        {t('business.urlImport.autofill.details', 'Product details')}
      </Text>
      <View style={row}>
        <TextInput
          mode="outlined"
          dense
          keyboardType="decimal-pad"
          label={t('business.urlImport.autofill.weight', 'Weight')}
          value={value.weight}
          disabled={disabled}
          error={invalidWeight}
          onChangeText={(weight) => patch({ weight })}
          style={[input, { flex: 2 }]}
          testID="url-import-review-weight"
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t(
            'business.urlImport.autofill.weightUnit',
            'Unit'
          )}
          disabled={disabled}
          onPress={() => setUnitOpen(true)}
          style={{ flex: 1 }}
          testID="url-import-review-weight-unit"
        >
          <TextInput
            mode="outlined"
            dense
            editable={false}
            pointerEvents="none"
            label={t('business.urlImport.autofill.weightUnit', 'Unit')}
            value={value.weightUnit}
            right={<TextInput.Icon icon="chevron-down" />}
            style={input}
          />
        </Pressable>
      </View>
      {invalidWeight ? (
        <Text variant="bodySmall" style={{ color: colors.error.main }}>
          {t(
            'business.urlImport.autofill.invalidWeight',
            'Enter a weight greater than 0, or leave this empty.'
          )}
        </Text>
      ) : null}
      <TextInput
        mode="outlined"
        dense
        label={t('business.urlImport.autofill.dimensions', 'Dimensions')}
        placeholder={t(
          'business.urlImport.autofill.dimensionsPlaceholder',
          'Length × width × height, e.g. 30 × 20 × 10 cm'
        )}
        value={value.dimensions}
        disabled={disabled}
        maxLength={200}
        onChangeText={(dimensions) => patch({ dimensions })}
        style={input}
        testID="url-import-review-dimensions"
      />
      <View style={row}>
        <TextInput
          mode="outlined"
          dense
          label={t('business.urlImport.autofill.color', 'Color')}
          value={value.color}
          disabled={disabled}
          maxLength={80}
          onChangeText={(color) => patch({ color })}
          style={[input, { flex: 1 }]}
          testID="url-import-review-color"
        />
        <TextInput
          mode="outlined"
          dense
          label={t('business.urlImport.autofill.model', 'Model')}
          value={value.model}
          disabled={disabled}
          maxLength={120}
          onChangeText={(model) => patch({ model })}
          style={[input, { flex: 1 }]}
          testID="url-import-review-model"
        />
      </View>
      <Text variant="labelMedium" style={{ color: colors.text.secondary }}>
        {t('business.urlImport.autofill.condition', 'Condition')}
      </Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
        <Chip
          selected={value.isUsed === false}
          showSelectedCheck
          disabled={disabled}
          onPress={() => patch({ isUsed: false })}
          testID="url-import-review-condition-new"
        >
          {t('business.urlImport.autofill.new', 'New')}
        </Chip>
        <Chip
          selected={value.isUsed === true}
          showSelectedCheck
          disabled={disabled}
          onPress={() => patch({ isUsed: true })}
          testID="url-import-review-condition-used"
        >
          {t('business.urlImport.autofill.used', 'Used')}
        </Chip>
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
        {(
          [
            ['isFragile', 'fragile', 'Fragile'],
            ['isPerishable', 'perishable', 'Perishable'],
            [
              'requiresSpecialHandling',
              'specialHandling',
              'Requires special handling',
            ],
          ] as const
        ).map(([field, key, label]) => (
          <Chip
            key={field}
            selected={value[field]}
            showSelectedCheck
            disabled={disabled}
            onPress={() => patch({ [field]: !value[field] })}
            testID={'url-import-review-' + key}
          >
            {t('business.urlImport.autofill.' + key, label)}
          </Chip>
        ))}
      </View>
      {candidate?.barcodeValues?.length ? (
        <Text variant="bodySmall" style={{ color: colors.text.secondary }}>
          {t('business.urlImport.autofill.barcode', 'Barcode: {{barcode}}', {
            barcode: candidate.barcodeValues.join(', '),
          })}
        </Text>
      ) : null}
      <ItemFormOptionDialog
        visible={unitOpen}
        title={t('business.urlImport.autofill.weightUnit', 'Unit')}
        options={URL_IMPORT_WEIGHT_UNITS.map((unit) => ({
          id: unit,
          label: unit,
        }))}
        selectedId={value.weightUnit}
        allowClear={false}
        onDismiss={() => setUnitOpen(false)}
        onSelect={(weightUnit) => {
          patch({ weightUnit });
          setUnitOpen(false);
        }}
      />
    </View>
  );
}
