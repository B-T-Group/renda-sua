import {
  Alert,
  Box,
  Button,
  Checkbox,
  FormControlLabel,
  LinearProgress,
  MenuItem,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useGraphQLClient } from '../../../hooks/useGraphQLClient';
import type { UrlImportCandidate } from '../../../utils/urlImport';
import {
  parseUrlImportWeight,
  URL_IMPORT_WEIGHT_UNITS,
  type UrlImportAttributeForm,
} from '../../../utils/urlImportEnrichment';

interface Category {
  id: number;
  name: string;
  item_sub_categories: { id: number; name: string }[];
}

const CATEGORY_QUERY = `
  query GetUrlImportReviewCategories {
    item_categories(order_by: { name: asc }) {
      id
      name
      item_sub_categories(order_by: { name: asc }) {
        id
        name
      }
    }
  }
`;

function CategoryEditor({
  categoryName,
  subCategoryName,
  disabled,
  onChange,
}: {
  categoryName: string;
  subCategoryName: string;
  disabled: boolean;
  onChange: (patch: {
    categoryName?: string;
    subCategoryName?: string;
  }) => void;
}) {
  const { t } = useTranslation();
  const { client, isLoading } = useGraphQLClient();
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!client) {
      if (!isLoading) {
        setLoading(false);
        setFailed(true);
      }
      return;
    }
    let cancelled = false;
    setLoading(true);
    setFailed(false);
    client
      .request<{ item_categories: Category[] }>(CATEGORY_QUERY)
      .then((data) => {
        if (!cancelled) {
          setCategories(data.item_categories || []);
          setLoading(false);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setFailed(true);
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [client, isLoading, attempt]);

  const category = categories.find(
    (c) => c.name.toLowerCase() === categoryName.toLowerCase()
  );
  const categoryOptions = Array.from(
    new Set([
      ...(categoryName && !category ? [categoryName] : []),
      ...categories.map((c) => c.name),
    ])
  );
  const selectedCategory = category?.name || categoryName;
  const subNames = (category?.item_sub_categories || []).map((s) => s.name);
  const matchingSub = subNames.find(
    (s) => s.toLowerCase() === subCategoryName.toLowerCase()
  );
  const selectedSub = matchingSub || subCategoryName;
  const subOptions =
    subCategoryName && !matchingSub ? [subCategoryName, ...subNames] : subNames;

  return (
    <Stack spacing={2}>
      {loading && <LinearProgress />}
      {failed && (
        <Alert
          severity="warning"
          action={
            <Button
              color="inherit"
              size="small"
              onClick={() => setAttempt((n) => n + 1)}
            >
              {t('business.urlImport.autofill.retry', 'Retry')}
            </Button>
          }
        >
          {t(
            'business.urlImport.autofill.categoriesFailed',
            'Could not load categories. Your current category is unchanged.'
          )}
        </Alert>
      )}
      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
        <TextField
          select
          fullWidth
          label={t('business.urlImport.autofill.category', 'Category')}
          value={selectedCategory}
          disabled={disabled || loading}
          onChange={(e) => {
            if (e.target.value !== selectedCategory) {
              onChange({ categoryName: e.target.value, subCategoryName: '' });
            }
          }}
          inputProps={{ 'data-testid': 'url-import-review-category' }}
        >
          {categoryOptions.map((name) => (
            <MenuItem key={name} value={name}>
              {name}
            </MenuItem>
          ))}
        </TextField>
        <TextField
          select
          fullWidth
          label={t('business.urlImport.autofill.subcategory', 'Subcategory')}
          value={selectedSub}
          disabled={disabled || loading || !categoryName}
          error={!subCategoryName}
          helperText={
            !subCategoryName
              ? t(
                  'business.urlImport.autofill.subcategoryRequired',
                  'Choose a subcategory.'
                )
              : undefined
          }
          onChange={(e) => onChange({ subCategoryName: e.target.value })}
          inputProps={{ 'data-testid': 'url-import-review-subcategory' }}
        >
          {subOptions.map((name) => (
            <MenuItem key={name} value={name}>
              {name}
            </MenuItem>
          ))}
        </TextField>
      </Stack>
    </Stack>
  );
}

export interface UrlImportProductDetailsValue {
  brand: string;
  categoryName: string;
  subCategoryName: string;
  attributes: UrlImportAttributeForm;
}

export default function UrlImportProductDetails({
  value,
  candidate,
  disabled,
  onChange,
}: {
  value: UrlImportProductDetailsValue;
  candidate?: UrlImportCandidate;
  disabled: boolean;
  onChange: (patch: Partial<UrlImportProductDetailsValue>) => void;
}) {
  const { t } = useTranslation();
  const [editingCategory, setEditingCategory] = useState(false);
  const attrs = value.attributes;
  const patchAttrs = (patch: Partial<UrlImportAttributeForm>) =>
    onChange({ attributes: { ...attrs, ...patch } });
  const invalidWeight = parseUrlImportWeight(attrs.weight) === undefined;

  return (
    <Stack spacing={2} data-testid="url-import-product-details">
      <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>
        {t('business.urlImport.autofill.details', 'Product details')}
      </Typography>

      {editingCategory ? (
        <CategoryEditor
          categoryName={value.categoryName}
          subCategoryName={value.subCategoryName}
          disabled={disabled}
          onChange={onChange}
        />
      ) : (
        <Stack
          direction="row"
          alignItems="center"
          justifyContent="space-between"
          spacing={1}
        >
          <Box sx={{ minWidth: 0 }}>
            <Typography variant="caption" color="text.secondary">
              {t('business.urlImport.autofill.category', 'Category')}
            </Typography>
            <Typography
              variant="body1"
              data-testid="url-import-review-category-display"
            >
              {[value.categoryName, value.subCategoryName]
                .filter(Boolean)
                .join(' › ') ||
                t('business.urlImport.autofill.notSpecified', 'Not specified')}
            </Typography>
          </Box>
          <Button
            onClick={() => setEditingCategory(true)}
            disabled={disabled}
            data-testid="url-import-change-category"
          >
            {t('business.urlImport.autofill.changeCategory', 'Change category')}
          </Button>
        </Stack>
      )}

      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
        <TextField
          fullWidth
          label={t('business.urlImport.autofill.brand', 'Brand')}
          value={value.brand}
          disabled={disabled}
          onChange={(e) => onChange({ brand: e.target.value })}
          inputProps={{
            maxLength: 120,
            'data-testid': 'url-import-review-brand',
          }}
        />
        <TextField
          fullWidth
          label={t('business.urlImport.autofill.model', 'Model')}
          value={attrs.model}
          disabled={disabled}
          onChange={(e) => patchAttrs({ model: e.target.value })}
          inputProps={{
            maxLength: 120,
            'data-testid': 'url-import-review-model',
          }}
        />
      </Stack>

      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
        <Stack direction="row" spacing={1} sx={{ flex: 1 }}>
          <TextField
            fullWidth
            label={t('business.urlImport.autofill.weight', 'Weight')}
            value={attrs.weight}
            disabled={disabled}
            error={invalidWeight}
            helperText={
              invalidWeight
                ? t(
                    'business.urlImport.autofill.invalidWeight',
                    'Enter a weight greater than 0, or leave this empty.'
                  )
                : undefined
            }
            onChange={(e) => patchAttrs({ weight: e.target.value })}
            inputProps={{
              inputMode: 'decimal',
              'data-testid': 'url-import-review-weight',
            }}
          />
          <TextField
            select
            label={t('business.urlImport.autofill.weightUnit', 'Unit')}
            value={attrs.weightUnit}
            disabled={disabled}
            onChange={(e) => patchAttrs({ weightUnit: e.target.value })}
            sx={{ minWidth: 90 }}
            inputProps={{ 'data-testid': 'url-import-review-weight-unit' }}
          >
            {URL_IMPORT_WEIGHT_UNITS.map((unit) => (
              <MenuItem key={unit} value={unit}>
                {unit}
              </MenuItem>
            ))}
          </TextField>
        </Stack>
        <TextField
          fullWidth
          sx={{ flex: 1 }}
          label={t('business.urlImport.autofill.dimensions', 'Dimensions')}
          placeholder={t(
            'business.urlImport.autofill.dimensionsPlaceholder',
            'Length × width × height, e.g. 30 × 20 × 10 cm'
          )}
          value={attrs.dimensions}
          disabled={disabled}
          onChange={(e) => patchAttrs({ dimensions: e.target.value })}
          inputProps={{
            maxLength: 200,
            'data-testid': 'url-import-review-dimensions',
          }}
        />
      </Stack>

      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
        <TextField
          fullWidth
          label={t('business.urlImport.autofill.color', 'Color')}
          value={attrs.color}
          disabled={disabled}
          onChange={(e) => patchAttrs({ color: e.target.value })}
          inputProps={{
            maxLength: 80,
            'data-testid': 'url-import-review-color',
          }}
        />
        <TextField
          select
          fullWidth
          label={t('business.urlImport.autofill.condition', 'Condition')}
          value={attrs.isUsed == null ? '' : attrs.isUsed ? 'used' : 'new'}
          disabled={disabled}
          onChange={(e) => patchAttrs({ isUsed: e.target.value === 'used' })}
          inputProps={{ 'data-testid': 'url-import-review-condition' }}
        >
          {attrs.isUsed == null && (
            <MenuItem value="" disabled>
              {t('business.urlImport.autofill.notSpecified', 'Not specified')}
            </MenuItem>
          )}
          <MenuItem value="new">
            {t('business.urlImport.autofill.new', 'New')}
          </MenuItem>
          <MenuItem value="used">
            {t('business.urlImport.autofill.used', 'Used')}
          </MenuItem>
        </TextField>
      </Stack>

      <Stack direction="row" flexWrap="wrap" useFlexGap>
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
          <FormControlLabel
            key={field}
            control={
              <Checkbox
                checked={attrs[field]}
                disabled={disabled}
                onChange={(e) => patchAttrs({ [field]: e.target.checked })}
              />
            }
            label={t('business.urlImport.autofill.' + key, label)}
          />
        ))}
      </Stack>

      {candidate?.barcodeValues?.length ? (
        <Typography variant="body2" color="text.secondary">
          {t('business.urlImport.autofill.barcode', 'Barcode: {{barcode}}', {
            barcode: candidate.barcodeValues.join(', '),
          })}
        </Typography>
      ) : null}
    </Stack>
  );
}
