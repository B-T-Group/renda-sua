import React, { useState } from 'react';
import { act, fireEvent, screen } from '@testing-library/react-native';
import { renderWithProviders } from '@/__tests__/test-utils';
import i18n from '@/i18n';
import { ProductTitleInput } from './ProductTitleInput';

function Harness({ initial, saved }: { initial: string; saved?: string }) {
  const [value, setValue] = useState(initial);
  return <ProductTitleInput label="Name" value={value} savedValue={saved} onChangeText={setValue} />;
}

afterEach(async () => {
  await act(async () => {
    await i18n.changeLanguage('en');
  });
});

describe('ProductTitleInput (render)', () => {
  it('limits typing to 80 characters', async () => {
    await renderWithProviders(<Harness initial="" />);
    expect(screen.getByTestId('product-title-input').props.maxLength).toBe(80);
  });

  it('shows nothing for a short title', async () => {
    await renderWithProviders(<Harness initial="Red sneakers" />);
    expect(screen.queryByTestId('product-title-note')).toBeNull();
  });

  it('shows a counter near the limit', async () => {
    await renderWithProviders(<Harness initial={'a'.repeat(72)} />);
    expect(screen.getByText('72/80')).toBeTruthy();
  });

  it('flags an edited title over the limit (EN)', async () => {
    // A saved 91-character title edited down to 85 is still over the limit.
    await renderWithProviders(<Harness initial={'a'.repeat(85)} saved={'b'.repeat(91)} />);
    expect(
      screen.getByText('Too long: 85/80. Shorten the title to 80 characters or fewer.')
    ).toBeTruthy();
  });

  it('does not let typing go past 80 characters', async () => {
    await renderWithProviders(<Harness initial={'a'.repeat(70)} />);
    fireEvent.changeText(screen.getByTestId('product-title-input'), 'a'.repeat(85));
    expect(screen.queryByText(/Too long/)).toBeNull();
  });

  it('flags an edited title over the limit (FR)', async () => {
    await act(async () => {
      await i18n.changeLanguage('fr');
    });
    await renderWithProviders(<Harness initial={'a'.repeat(85)} />);
    expect(
      screen.getByText('Titre trop long\u00a0: 85/80. Raccourcissez-le à 80 caractères ou moins.')
    ).toBeTruthy();
  });

  it('only hints for a saved long title', async () => {
    const legacy = 'L'.repeat(91);
    await renderWithProviders(<Harness initial={legacy} saved={legacy} />);
    expect(screen.getByText(/This title has 91 characters/)).toBeTruthy();
  });
});
