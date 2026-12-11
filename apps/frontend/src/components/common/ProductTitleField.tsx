import { TextField, type TextFieldProps } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { PRODUCT_TITLE_MAX_LENGTH, productTitleState } from '../../utils/items/productTitle';

type Props = Omit<TextFieldProps, 'value' | 'onChange'> & {
  value: string;
  onChange: (value: string) => void;
  /** The title already saved on the item; a long saved title is left alone until it is edited. */
  savedValue?: string | null;
};

/**
 * The product title input: stops typing at the limit, shows a counter as the title nears it,
 * and flags a new or edited title that is over it. Same MUI TextField as every other form.
 */
export function ProductTitleField({ value, onChange, savedValue, helperText, inputProps, error, ...rest }: Props) {
  const { t } = useTranslation();
  const state = productTitleState(value, savedValue);
  const count = value.trim().length;
  const max = PRODUCT_TITLE_MAX_LENGTH;
  let note: string | null = null;
  if (state === 'counter') {
    note = t('business.titleLimit.counter', '{{count}}/{{max}}', { count, max });
  } else if (state === 'tooLong') {
    note = t(
      'business.titleLimit.tooLong',
      'Too long: {{count}}/{{max}}. Shorten the title to {{max}} characters or fewer.',
      { count, max }
    );
  } else if (state === 'legacyLong') {
    note = t(
      'business.titleLimit.legacyLong',
      'This title has {{count}} characters. Titles are now limited to {{max}}, so shorten it next time you edit it.',
      { count, max }
    );
  }
  const help = note ? (
    <>
      {helperText ? <>{helperText} · </> : null}
      <span data-testid="product-title-note">{note}</span>
    </>
  ) : (
    helperText
  );
  return (
    <TextField
      {...rest}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      error={error || state === 'tooLong'}
      helperText={help}
      inputProps={{ ...inputProps, maxLength: max, 'data-testid': inputProps?.['data-testid'] ?? 'product-title-input' }}
    />
  );
}
