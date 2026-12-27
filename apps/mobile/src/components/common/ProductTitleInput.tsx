import React from 'react';
import { HelperText, TextInput, type TextInputProps } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import { PRODUCT_TITLE_MAX_LENGTH, productTitleState } from '@/utils/productTitle';

type Props = Omit<TextInputProps, 'value' | 'onChangeText' | 'maxLength' | 'error'> & {
  value: string;
  onChangeText: (value: string) => void;
  /** The title already saved on the item; a long saved title is left alone until it is edited. */
  savedValue?: string | null;
};

/**
 * The product title input: stops typing at the limit, shows a counter as the title nears it,
 * and flags a new or edited title that is over it. Same Paper TextInput as every other form.
 */
export function ProductTitleInput({
  value,
  onChangeText,
  savedValue,
  testID,
  ref,
  ...rest
}: Props & { ref?: React.Ref<React.ComponentRef<typeof TextInput>> }) {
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
  return (
    <>
      <TextInput
        ref={ref}
        {...rest}
        value={value}
        onChangeText={onChangeText}
        maxLength={max}
        error={state === 'tooLong'}
        testID={testID ?? 'product-title-input'}
      />
      {note ? (
        <HelperText
          type={state === 'tooLong' ? 'error' : 'info'}
          visible
          padding="none"
          testID="product-title-note"
        >
          {note}
        </HelperText>
      ) : null}
    </>
  );
}
