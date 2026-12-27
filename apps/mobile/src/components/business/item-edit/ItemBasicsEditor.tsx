import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { ActivityIndicator, Button, Chip, Text, TextInput } from 'react-native-paper';
import { ItemFormOptionDialog, type FormOption } from '@/components/business/item-form/ItemFormOptionDialog';
import { ITEM_FORM_WEIGHT_UNITS } from '@/constants/businessItemForm';
import { useTheme } from '@/contexts/ThemeContext';
import { useBusinessItemForm } from '@/hooks/business/useBusinessItemForm';
import { ItemEditorFrame } from './ItemEditorFrame';
import { ProductTitleInput } from '@/components/common/ProductTitleInput';
import { isProductTitleBlocked } from '@/utils/productTitle';
import { isFoodCategoryName } from '@/utils/foodAvailability';
import { dishSectionOptions, menuSectionLabel } from '@/utils/restaurantMenuSections';
import { useKeyboardFieldNavigation } from '../../../hooks/useKeyboardFieldNavigation';

type Props = {
  itemId: string;
  presentation?: 'screen' | 'pane';
  note?: string | null;
  onClose: () => void;
  onSaved: (message: string) => void;
};

type Picker = 'category' | 'subCategory' | 'brand' | 'tag' | 'weightUnit' | null;

function PickerField({ label, value, placeholder, disabled, onPress, testID }: {
  label: string;
  value: string | null;
  placeholder: string;
  disabled?: boolean;
  onPress: () => void;
  testID?: string;
}) {
  const { colors, borderRadius, spacing } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      testID={testID}
      style={[
        styles.picker,
        {
          borderColor: colors.borderStrong,
          borderRadius: borderRadius.md,
          paddingHorizontal: spacing.md,
          marginBottom: spacing.sm,
          opacity: disabled ? 0.5 : 1,
          backgroundColor: colors.surface,
        },
      ]}
    >
      <View style={styles.flex}>
        <Text variant="labelSmall" style={{ color: colors.text.secondary }}>
          {label}
        </Text>
        <Text variant="bodyLarge" style={{ color: value ? colors.text.primary : colors.text.secondary }} numberOfLines={1}>
          {value ?? placeholder}
        </Text>
      </View>
      <MaterialCommunityIcons name="chevron-down" size={22} color={colors.text.secondary} />
    </Pressable>
  );
}

/** Name, description, category; rarer details under "More details". One Save. */
export function ItemBasicsEditor({ itemId, presentation = 'screen', note, onClose, onSaved }: Props) {
  const { t, i18n } = useTranslation();
  const { colors, spacing } = useTheme();
  const form = useBusinessItemForm(itemId);
  const { values, patch, categories, subCategories, brands, tags, selectedTags } = form;
  const [picker, setPicker] = useState<Picker>(null);
  const [more, setMore] = useState(false);

  const keyboard = useKeyboardFieldNavigation([
    { name: 'name' },
    { name: 'description', multiline: true },
    { name: 'model', available: more },
    { name: 'sku', available: more },
    { name: 'weight', available: more },
    { name: 'dimensions', available: more },
  ]);

  const category = categories.find((c) => c.id === values.categoryId)?.name ?? null;
  const storedSub = subCategories.find((s) => s.id === values.item_sub_category_id)?.name ?? null;
  // Cooked dishes use the fixed restaurant menu sections (EN/FR labels, no free text).
  const isCookedDish = isFoodCategoryName(category);
  const subCategory =
    storedSub && isCookedDish ? menuSectionLabel(storedSub, i18n.language) : storedSub;
  const subFieldLabel = isCookedDish
    ? t('business.addItem.looks.menuSection', 'Menu section')
    : t('business.itemEdit.basics.fields.subCategory', 'Sub-category');
  const brand = brands.find((b) => b.id === values.brand_id)?.name ?? null;

  const config = useMemo((): {
    title: string;
    options: FormOption[];
    selectedId: string | null;
    allowClear?: boolean;
    onSelect: (id: string) => void;
    onCreateNew?: (name: string) => void;
  } | null => {
    switch (picker) {
      case 'category':
        return {
          title: t('business.itemEdit.basics.fields.category', 'Category'),
          options: categories.map((c) => ({ id: String(c.id), label: c.name })),
          selectedId: values.categoryId != null ? String(values.categoryId) : null,
          onSelect: (id) => {
            patch('categoryId', Number(id));
            patch('item_sub_category_id', null);
          },
          onCreateNew: (name) => void form.createAndSelectCategory(name),
        };
      case 'subCategory':
        return {
          title: subFieldLabel,
          options: isCookedDish
            ? dishSectionOptions(subCategories, i18n.language)
            : subCategories.map((s) => ({ id: String(s.id), label: s.name })),
          selectedId: values.item_sub_category_id != null ? String(values.item_sub_category_id) : null,
          onSelect: (id) => patch('item_sub_category_id', Number(id)),
          onCreateNew: values.categoryId && !isCookedDish
            ? (name) => void form.createAndSelectSubCategory(name, values.categoryId as number)
            : undefined,
        };
      case 'brand':
        return {
          title: t('business.itemEdit.basics.fields.brand', 'Brand'),
          options: brands.map((b) => ({ id: b.id, label: b.name })),
          selectedId: values.brand_id,
          allowClear: true,
          onSelect: (id) => patch('brand_id', id || null),
          onCreateNew: (name) => void form.createAndSelectBrand(name),
        };
      case 'tag':
        return {
          title: t('business.items.addTag', 'Add tag'),
          options: tags.filter((tag) => !selectedTags.some((s) => s.id === tag.id)).map((tag) => ({ id: tag.id, label: tag.name })),
          selectedId: null,
          onSelect: (id) => form.addTagById(id),
          onCreateNew: (name) => void form.createAndSelectTag(name),
        };
      case 'weightUnit':
        return {
          title: t('business.itemEdit.basics.fields.weightUnit', 'Unit'),
          options: ITEM_FORM_WEIGHT_UNITS.map((u) => ({ id: u, label: u.toUpperCase() })),
          selectedId: values.weight_unit,
          onSelect: (id) => patch('weight_unit', id),
        };
      default:
        return null;
    }
  }, [
    brands,
    categories,
    form,
    patch,
    picker,
    selectedTags,
    subCategories,
    t,
    tags,
    values,
    isCookedDish,
    subFieldLabel,
    i18n.language,
  ]);

  const save = async () => {
    const ok = await form.saveBasics();
    if (ok) onSaved(t('business.itemEdit.basics.saved', 'Details saved'));
  };

  return (
    <ItemEditorFrame
      title={t('business.itemEdit.sections.basics', 'Basics')}
      onClose={onClose}
      onSave={() => void save()}
      saving={form.saving}
      saveDisabled={form.loading || isProductTitleBlocked(values.name, form.savedName)}
      note={note}
      error={form.error}
      presentation={presentation}
      testID="item-basics-editor"
    >
      {form.loading ? (
        <ActivityIndicator style={{ marginTop: spacing.lg }} />
      ) : (
        <>
          <ProductTitleInput
            {...keyboard('name')}
            label={t('business.itemEdit.basics.fields.name', 'Name')}
            value={values.name}
            savedValue={form.savedName}
            onChangeText={(v) => patch('name', v)}
            mode="outlined"
            style={styles.input}
            testID="item-basics-name"
          />
          <TextInput
            {...keyboard('description')}
            label={t('business.itemEdit.basics.fields.description', 'Description')}
            value={values.description}
            onChangeText={(v) => patch('description', v)}
            mode="outlined"
            multiline
            numberOfLines={4}
            style={[styles.input, styles.desc]}
            testID="item-basics-description"
          />
          <Button
            mode="text"
            icon="auto-fix"
            compact
            loading={form.aiLoading}
            disabled={form.aiLoading || !values.name.trim()}
            onPress={() => void form.runAiDescription()}
            style={styles.aiBtn}
            testID="item-basics-ai"
          >
            {t('business.itemEdit.basics.writeWithAi', 'Write it for me')}
          </Button>
          <PickerField
            label={t('business.itemEdit.basics.fields.category', 'Category')}
            value={category}
            placeholder={t('business.items.selectCategory', 'Select category')}
            onPress={() => setPicker('category')}
            testID="item-basics-category"
          />
          <PickerField
            label={subFieldLabel}
            value={subCategory}
            placeholder={t('business.items.selectSubCategory', 'Select sub category')}
            disabled={!values.categoryId}
            onPress={() => setPicker('subCategory')}
            testID="item-basics-subcategory"
          />

          <Pressable
            onPress={() => setMore((v) => !v)}
            accessibilityRole="button"
            accessibilityState={{ expanded: more }}
            style={[styles.moreRow, { paddingVertical: spacing.sm }]}
            testID="item-basics-more"
          >
            <Text variant="titleSmall" style={{ color: colors.primary.main, fontWeight: '700', flex: 1 }}>
              {t('business.itemEdit.basics.moreDetails', 'More details')}
            </Text>
            <Text variant="bodySmall" style={{ color: colors.text.secondary }}>
              {t('business.itemEdit.basics.moreHint', 'Brand, SKU, tags, size')}
            </Text>
            <MaterialCommunityIcons name={more ? 'chevron-up' : 'chevron-down'} size={22} color={colors.primary.main} />
          </Pressable>

          {more ? (
            <View testID="item-basics-more-fields">
              <PickerField
                label={t('business.itemEdit.basics.fields.brand', 'Brand')}
                value={brand}
                placeholder={t('business.items.selectBrand', 'Select brand (optional)')}
                onPress={() => setPicker('brand')}
              />
              <View style={[styles.row, { gap: spacing.sm }]}>
                <TextInput
                  {...keyboard('model')}
                  label={t('business.itemEdit.basics.fields.model', 'Model')}
                  value={values.model}
                  onChangeText={(v) => patch('model', v)}
                  mode="outlined"
                  style={[styles.input, styles.flex]}
                />
                <TextInput
                  {...keyboard('sku')}
                  label={t('business.itemEdit.basics.fields.sku', 'SKU')}
                  value={values.sku}
                  onChangeText={(v) => patch('sku', v)}
                  mode="outlined"
                  autoCapitalize="characters"
                  style={[styles.input, styles.flex]}
                />
              </View>
              <Text variant="labelMedium" style={{ color: colors.text.secondary, marginBottom: 4 }}>
                {t('business.itemEdit.basics.fields.tags', 'Tags')}
              </Text>
              <View style={[styles.chips, { marginBottom: spacing.sm }]}>
                {selectedTags.map((tag) => (
                  <Chip key={tag.id} onClose={() => form.removeTag(tag.id)} compact>
                    {tag.name}
                  </Chip>
                ))}
                <Chip icon="plus" compact onPress={() => setPicker('tag')} testID="item-basics-add-tag">
                  {t('business.items.addTag', 'Add tag')}
                </Chip>
              </View>
              <View style={[styles.row, { gap: spacing.sm }]}>
                <TextInput
                  {...keyboard('weight')}
                  label={t('business.itemEdit.basics.fields.weight', 'Weight')}
                  value={values.weight}
                  onChangeText={(v) => patch('weight', v)}
                  keyboardType="decimal-pad"
                  mode="outlined"
                  style={[styles.input, styles.flex]}
                />
                <View style={styles.unit}>
                  <PickerField
                    label={t('business.itemEdit.basics.fields.weightUnit', 'Unit')}
                    value={values.weight_unit.toUpperCase()}
                    placeholder=""
                    onPress={() => setPicker('weightUnit')}
                  />
                </View>
              </View>
              <TextInput
                {...keyboard('dimensions')}
                label={t('business.itemEdit.basics.fields.dimensions', 'Size (L × W × H)')}
                value={values.dimensions}
                onChangeText={(v) => patch('dimensions', v)}
                mode="outlined"
                style={styles.input}
              />
            </View>
          ) : null}
        </>
      )}

      {config ? (
        <ItemFormOptionDialog
          visible={picker != null}
          title={config.title}
          options={config.options}
          selectedId={config.selectedId}
          allowClear={config.allowClear}
          onCreateNew={
            config.onCreateNew
              ? (name) => {
                  config.onCreateNew?.(name);
                  setPicker(null);
                }
              : undefined
          }
          onDismiss={() => setPicker(null)}
          onSelect={(id) => {
            config.onSelect(id);
            setPicker(null);
          }}
        />
      ) : null}
      {form.withdrawDialog}
    </ItemEditorFrame>
  );
}

const styles = StyleSheet.create({
  input: { marginBottom: 10 },
  desc: { minHeight: 110 },
  aiBtn: { alignSelf: 'flex-start', marginTop: -6, marginBottom: 6 },
  picker: { minHeight: 56, borderWidth: 1, flexDirection: 'row', alignItems: 'center' },
  flex: { flex: 1 },
  moreRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  row: { flexDirection: 'row', alignItems: 'flex-start' },
  unit: { width: 110, marginTop: 6 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
});
