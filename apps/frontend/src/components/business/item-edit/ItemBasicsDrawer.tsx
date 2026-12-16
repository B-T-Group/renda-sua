import AutoAwesomeIcon from '@mui/icons-material/AutoAwesome';
import ExpandLessIcon from '@mui/icons-material/ExpandLess';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import { Autocomplete, Box, Button, Chip, Collapse, MenuItem, Stack, TextField, Typography } from '@mui/material';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { WEIGHT_UNITS } from '../../../constants/enums';
import { useAi } from '../../../hooks/useAi';
import { useAppealWithdrawConfirm } from '../../../hooks/useAppealWithdrawConfirm';
import { useCategories, type ItemCategory, type ItemSubCategory } from '../../../hooks/useCategory';
import type { Brand, CreateItemData, Item } from '../../../hooks/useItems';
import { useTags, type Tag } from '../../../hooks/useTags';
import { patchItemWithAppealConfirm } from '../../../utils/itemEditSave';
import { basicsPayload, type BasicsValues } from '../../../utils/items/itemEditModel';
import {
  filterWithCreateOption,
  isCreateNamedOption,
  type CreateNamedOption,
} from '../../../utils/namedCreateOption';
import { ProductTitleField } from '../../common/ProductTitleField';
import { isProductTitleBlocked } from '../../../utils/items/productTitle';
import { ItemEditDrawer } from './ItemEditDrawer';

type Props = {
  open: boolean;
  item: Item;
  brands: Brand[];
  note?: string | null;
  onClose: () => void;
  onSaved: () => void;
  updateItem: (id: string, data: Partial<CreateItemData>) => Promise<unknown>;
};

function valuesOf(item: Item): BasicsValues {
  return {
    name: item.name ?? '',
    description: item.description ?? '',
    item_sub_category_id: item.item_sub_category_id ?? item.item_sub_category?.id ?? null,
    brand_id: item.brand_id ?? null,
    model: item.model ?? '',
    sku: item.sku ?? '',
    weight: item.weight != null ? String(item.weight) : '',
    weight_unit: item.weight_unit ?? 'g',
    dimensions: item.dimensions ?? '',
    color: item.color ?? '',
  };
}

/** Basics: what the item is. Saves only these fields (never price, stock or visibility). */
export function ItemBasicsDrawer({ open, item, brands, note, onClose, onSaved, updateItem }: Props) {
  const { t, i18n } = useTranslation();
  const { categories, getSubCategoriesByCategory, createCategory, createSubcategory } = useCategories();
  const { tags, fetchTags, createTag, setItemTags } = useTags();
  const { generateDescription, loading: aiLoading } = useAi();
  const { confirmWithdraw, dialog: withdrawDialog } = useAppealWithdrawConfirm();
  const [values, setValues] = useState<BasicsValues>(() => valuesOf(item));
  const [categoryId, setCategoryId] = useState<number | null>(item.item_sub_category?.item_category?.id ?? null);
  const [selectedTags, setSelectedTags] = useState<Tag[]>([]);
  const [more, setMore] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setValues(valuesOf(item));
    setCategoryId(item.item_sub_category?.item_category?.id ?? null);
    setSelectedTags((item.item_tags ?? []).map((it) => it.tag));
    setError(null);
    setMore(false);
    void fetchTags();
  }, [open, item, fetchTags]);

  const patch = (next: Partial<BasicsValues>) => setValues((v) => ({ ...v, ...next }));
  const subCategories = useMemo(
    () => (categoryId ? getSubCategoriesByCategory(categoryId) : []),
    [categoryId, getSubCategoriesByCategory]
  );
  const category = categories.find((c) => c.id === categoryId) ?? null;
  const subCategory = subCategories.find((s) => s.id === values.item_sub_category_id) ?? null;
  const brand = brands.find((b) => b.id === values.brand_id) ?? null;
  const addLabel = (name: string) => t('business.itemEdit.addOption', 'Add “{{name}}”', { name });

  const writeWithAi = async () => {
    if (!values.name.trim()) {
      setError(t('business.itemEdit.basics.aiNeedsName', 'Add a name first.'));
      return;
    }
    setError(null);
    try {
      const res = await generateDescription({
        name: values.name.trim(),
        sku: values.sku || undefined,
        category: category?.name,
        subCategory: subCategory?.name,
        brand: brand?.name,
        weight: Number(values.weight) || undefined,
        weightUnit: values.weight_unit || undefined,
        language: i18n.language?.startsWith('fr') ? 'fr' : 'en',
      });
      if (res.success) patch({ description: res.description });
    } catch {
      setError(t('business.itemEdit.basics.aiFailed', 'Couldn’t write a description. Please try again.'));
    }
  };

  const save = async () => {
    if (!values.name.trim()) {
      setError(t('business.itemEdit.basics.nameRequired', 'Enter a name.'));
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const saved = await patchItemWithAppealConfirm(
        updateItem,
        item.id,
        basicsPayload(values) as Partial<CreateItemData>,
        confirmWithdraw
      );
      if (!saved.ok) return;
      await setItemTags(item.id, selectedTags.map((tag) => tag.id));
      onSaved();
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : t('business.items.updateError', 'Failed to update item'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <ItemEditDrawer
      open={open}
      title={t('business.itemEdit.sections.basics', 'Basics')}
      onClose={onClose}
      onSave={() => void save()}
      saving={saving}
      saveDisabled={isProductTitleBlocked(values.name, item.name)}
      note={note}
      error={error}
      testId="item-basics-drawer"
    >
      <Stack spacing={2}>
        <ProductTitleField
          label={t('business.itemEdit.basics.fields.name', 'Name')}
          value={values.name}
          savedValue={item.name}
          onChange={(name) => patch({ name })}
          inputProps={{ 'data-testid': 'item-basics-name' }}
          fullWidth
        />
        <Box>
          <TextField
            label={t('business.itemEdit.basics.fields.description', 'Description')}
            value={values.description}
            onChange={(e) => patch({ description: e.target.value })}
            multiline
            minRows={3}
            fullWidth
            inputProps={{ 'data-testid': 'item-basics-description' }}
          />
          <Button
            size="small"
            startIcon={<AutoAwesomeIcon />}
            onClick={() => void writeWithAi()}
            disabled={aiLoading}
            sx={{ mt: 0.5 }}
            data-testid="item-basics-ai"
          >
            {t('business.itemEdit.basics.writeWithAi', 'Write it for me')}
          </Button>
        </Box>
        <Autocomplete<ItemCategory | CreateNamedOption>
          options={categories}
          value={category}
          getOptionLabel={(o) => o.name}
          isOptionEqualToValue={(o, v) => o.id === v.id}
          filterOptions={(options, state) => filterWithCreateOption(options, state.inputValue, addLabel)}
          onChange={async (_, value) => {
            if (!value) return;
            const id = isCreateNamedOption(value) ? (await createCategory(value.createValue)).id : value.id;
            setCategoryId(id);
            patch({ item_sub_category_id: null });
          }}
          renderInput={(params) => (
            <TextField
              {...params}
              label={t('business.itemEdit.basics.fields.category', 'Category')}
              placeholder={t('business.itemEdit.basics.selectCategory', 'Choose a category')}
            />
          )}
          data-testid="item-basics-category"
        />
        <Autocomplete<ItemSubCategory | CreateNamedOption>
          options={subCategories}
          value={subCategory}
          disabled={categoryId == null}
          getOptionLabel={(o) => o.name}
          isOptionEqualToValue={(o, v) => o.id === v.id}
          filterOptions={(options, state) => filterWithCreateOption(options, state.inputValue, addLabel)}
          onChange={async (_, value) => {
            if (!value || !categoryId) return;
            const id = isCreateNamedOption(value)
              ? (await createSubcategory(value.createValue, categoryId)).id
              : value.id;
            patch({ item_sub_category_id: id });
          }}
          renderInput={(params) => (
            <TextField
              {...params}
              label={t('business.itemEdit.basics.fields.subCategory', 'Sub-category')}
              placeholder={t('business.itemEdit.basics.selectSubCategory', 'Choose a sub-category')}
            />
          )}
          data-testid="item-basics-subcategory"
        />

        <Button
          onClick={() => setMore((m) => !m)}
          endIcon={more ? <ExpandLessIcon /> : <ExpandMoreIcon />}
          sx={{ justifyContent: 'space-between', px: 0 }}
          data-testid="item-basics-more"
        >
          <span>{t('business.itemEdit.basics.moreDetails', 'More details')}</span>
          <Typography component="span" variant="caption" color="text.secondary" sx={{ ml: 'auto', mr: 1 }}>
            {t('business.itemEdit.basics.moreHint', 'Brand, SKU, tags, size')}
          </Typography>
        </Button>
        <Collapse in={more} unmountOnExit>
          <Stack spacing={2} data-testid="item-basics-more-fields">
            <Autocomplete<Brand>
              options={brands}
              value={brand}
              getOptionLabel={(o) => o.name}
              isOptionEqualToValue={(o, v) => o.id === v.id}
              onChange={(_, value) => patch({ brand_id: value?.id ?? null })}
              renderInput={(params) => (
                <TextField {...params} label={t('business.itemEdit.basics.fields.brand', 'Brand')} />
              )}
            />
            <Stack direction="row" spacing={2}>
              <TextField
                label={t('business.itemEdit.basics.fields.model', 'Model')}
                value={values.model}
                onChange={(e) => patch({ model: e.target.value })}
                fullWidth
              />
              <TextField
                label={t('business.itemEdit.basics.fields.sku', 'SKU')}
                value={values.sku}
                onChange={(e) => patch({ sku: e.target.value })}
                fullWidth
                inputProps={{ 'data-testid': 'item-basics-sku' }}
              />
            </Stack>
            <Autocomplete<Tag | CreateNamedOption, true>
              multiple
              options={tags}
              value={selectedTags}
              getOptionLabel={(o) => o.name}
              isOptionEqualToValue={(o, v) => o.id === v.id}
              filterOptions={(options, state) => filterWithCreateOption(options, state.inputValue, addLabel)}
              onChange={async (_, value) => {
                const next: Tag[] = [];
                for (const v of value) {
                  if (isCreateNamedOption(v)) {
                    const created = await createTag(v.createValue);
                    if (created) next.push(created);
                  } else next.push(v);
                }
                setSelectedTags(next);
              }}
              renderTags={(value, getTagProps) =>
                value.map((tag, index) => <Chip {...getTagProps({ index })} key={tag.id} label={tag.name} size="small" />)
              }
              renderInput={(params) => (
                <TextField
                  {...params}
                  label={t('business.itemEdit.basics.fields.tags', 'Tags')}
                  placeholder={t('business.itemEdit.basics.addTag', 'Add a tag')}
                />
              )}
            />
            <Stack direction="row" spacing={2}>
              <TextField
                label={t('business.itemEdit.basics.fields.weight', 'Weight')}
                value={values.weight}
                onChange={(e) => patch({ weight: e.target.value.replace(/[^0-9.,]/g, '').replace(',', '.') })}
                inputProps={{ inputMode: 'decimal' }}
                fullWidth
              />
              <TextField
                select
                label={t('business.itemEdit.basics.fields.weightUnit', 'Unit')}
                value={values.weight_unit}
                onChange={(e) => patch({ weight_unit: e.target.value })}
                sx={{ minWidth: 110 }}
              >
                {WEIGHT_UNITS.map((unit) => (
                  <MenuItem key={unit} value={unit}>
                    {unit}
                  </MenuItem>
                ))}
              </TextField>
            </Stack>
            <TextField
              label={t('business.itemEdit.basics.fields.dimensions', 'Size (L × W × H)')}
              value={values.dimensions}
              onChange={(e) => patch({ dimensions: e.target.value })}
              fullWidth
            />
            <Box>
              <Stack direction="row" spacing={1.5} alignItems="center">
                <TextField
                  type="color"
                  label={t('business.itemEdit.basics.color', 'Color')}
                  value={values.color || '#000000'}
                  onChange={(e) => patch({ color: e.target.value })}
                  sx={{ width: 120, '& input[type="color"]': { height: 40, cursor: 'pointer', opacity: values.color ? 1 : 0.35 } }}
                  inputProps={{ 'data-testid': 'item-basics-color' }}
                />
                {values.color ? (
                  <Button size="small" onClick={() => patch({ color: '' })} data-testid="item-basics-color-clear">
                    {t('business.itemEdit.basics.colorClear', 'No color')}
                  </Button>
                ) : (
                  <Typography variant="body2" color="text.secondary">
                    {t('business.itemEdit.basics.colorClear', 'No color')}
                  </Typography>
                )}
              </Stack>
              <Typography variant="caption" color="text.secondary" display="block" sx={{ mt: 0.5 }}>
                {t('business.itemEdit.basics.colorHint', 'Only if the color sets this item apart.')}
              </Typography>
            </Box>
          </Stack>
        </Collapse>
      </Stack>
      {withdrawDialog}
    </ItemEditDrawer>
  );
}
