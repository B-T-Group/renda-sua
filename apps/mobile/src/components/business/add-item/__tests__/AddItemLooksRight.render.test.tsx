import React from 'react';
import { fireEvent, screen } from '@testing-library/react-native';
import { renderWithProviders } from '../../../../__tests__/test-utils';
import { ThemeProvider } from '../../../../contexts/ThemeContext';
import {
  AddItemLooksRightStep,
  type AddItemLooksRightStepProps,
} from '../AddItemLooksRightStep';
import { AddItemBuildingStep } from '../AddItemBuildingStep';
import { AddItemPrestepStep } from '../AddItemPrestepStep';
import type { AiReviewFormValues } from '../addItemFormValues';

// The buyer price hint reads the business commission rate and promo status (API calls);
// stub them so this render test never loads the API client / native modules.
jest.mock('../../../../hooks/business/useSellerCommissionRate', () => ({
  useSellerCommissionRate: () => 12,
  useSellerPickupCommissionRate: () => null,
  parsePriceInput: (v: unknown) => {
    const n = Number(String(v ?? '').replace(',', '.'));
    return String(v ?? '').trim() !== '' && Number.isFinite(n) ? n : null;
  },
}));

jest.mock('../../../../hooks/useKeyboardVerticalOffset', () => ({
  ...jest.requireActual('../../../../hooks/useKeyboardVerticalOffset'),
  useKeyboardVerticalOffset: () => 0,
}));
jest.mock('../../../../services/businessItemFormService', () => ({
  fetchItemFormCategories: jest.fn(async () => [
    {
      id: 'c1',
      name: 'Electronics',
      item_sub_categories: [{ id: 's1', name: 'Audio' }],
    },
  ]),
}));

const FORM: AiReviewFormValues = {
  name: 'Bluetooth speaker',
  description: '',
  categoryName: 'Electronics',
  subCategoryName: 'Audio',
  brandName: '',
  price: '45000',
  quantity: '1',
  locationId: 'loc1',
  isUsed: false,
  initialDepositEnabled: false,
  initialDepositPercent: '',
  payAtPickupEnabled: true,
  shippingEnabled: false,
  shippingPrice: '',
};

function props(
  over: Partial<AddItemLooksRightStepProps> = {}
): AddItemLooksRightStepProps {
  return {
    values: FORM,
    currency: 'XAF',
    previewImageUri: 'file:///photo.jpg',
    aiLoading: false,
    aiFilled: true,
    aiFailed: false,
    locations: [{ id: 'loc1', name: 'Marché Mokolo' } as never],
    locationsLoading: false,
    isFoodItem: false,
    busy: false,
    onChange: jest.fn(),
    onFoodItemChange: jest.fn(),
    onUseSuggestedPrice: jest.fn(),
    onRetryAi: jest.fn(),
    onNewLocation: jest.fn(),
    onPublish: jest.fn(),
    onSaveForLater: jest.fn(),
    ...over,
  };
}

function wrap(ui: React.ReactElement) {
  return renderWithProviders(<ThemeProvider>{ui}</ThemeProvider>);
}

describe('AddItemLooksRightStep', () => {
  it('shows the AI draft on one card, in FCFA after the amount, and publishes', async () => {
    const p = props();
    await wrap(<AddItemLooksRightStep {...p} />);
    expect(screen.getByText('Looks right?')).toBeTruthy();
    expect(screen.getByText('Filled from your photo')).toBeTruthy();
    expect(screen.getByText('45,000 FCFA')).toBeTruthy();
    expect(screen.getByText('Electronics › Audio')).toBeTruthy();
    expect(screen.getByText('Marché Mokolo')).toBeTruthy();
    expect(screen.getByText('1 in stock')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('looks-right-publish'));
    expect(p.onPublish).toHaveBeenCalled();
  });

  it('edits stay on the card: name and stock', async () => {
    const p = props();
    await wrap(<AddItemLooksRightStep {...p} />);
    await fireEvent.changeText(
      screen.getByTestId('looks-right-name'),
      'JBL speaker'
    );
    expect(p.onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ name: 'JBL speaker' })
    );
    await fireEvent.press(screen.getByLabelText('One more'));
    expect(p.onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ quantity: '2' })
    );
  });

  it('offers the store’s own price for similar items', async () => {
    const p = props({
      priceHint: { low: 40000, high: 50000, suggested: 42000, count: 2 },
    });
    await wrap(<AddItemLooksRightStep {...p} />);
    expect(
      screen.getByText('Similar in your store: 40,000 FCFA – 50,000 FCFA')
    ).toBeTruthy();
    await fireEvent.press(screen.getByText('Use 42,000 FCFA'));
    expect(p.onUseSuggestedPrice).toHaveBeenCalled();
  });

  it('AI failure: empty, editable card with an honest message and retry', async () => {
    const p = props({
      aiFilled: false,
      aiFailed: true,
      values: {
        ...FORM,
        name: '',
        price: '',
        categoryName: '',
        subCategoryName: '',
      },
    });
    await wrap(<AddItemLooksRightStep {...p} />);
    expect(screen.getByText('We couldn’t read this photo')).toBeTruthy();
    expect(screen.queryByText('Filled from your photo')).toBeNull();
    expect(screen.getByText('Name your product')).toBeTruthy();
    await fireEvent.press(screen.getByText('Try again'));
    expect(p.onRetryAi).toHaveBeenCalled();
  });
});

describe('AddItemBuildingStep', () => {
  it('shows three plain lines and, on failure, retry and back', async () => {
    const onRetry = jest.fn();
    const onBack = jest.fn();
    await wrap(
      <AddItemBuildingStep
        stages={[
          { key: 'upload', status: 'done' },
          { key: 'draft', status: 'error' },
          { key: 'cleanup', status: 'skipped' },
          { key: 'analyze', status: 'pending' },
        ]}
        failed
        timedOut={false}
        onRetry={onRetry}
        onBackToPhotos={onBack}
        disableAnimation
      />
    );
    expect(screen.getByText('Uploading your photo')).toBeTruthy();
    expect(screen.getByText('Creating your listing')).toBeTruthy();
    expect(screen.getByText('Reading the photo with AI')).toBeTruthy();
    await fireEvent.press(screen.getByText('Try again'));
    await fireEvent.press(screen.getByText('Back to photos'));
    expect(onRetry).toHaveBeenCalled();
    expect(onBack).toHaveBeenCalled();
  });
});

describe('AddItemLooksRightStep with a seller name', () => {
  it('keeps the seller name, offers the AI name as a chip, and says the price is kept', async () => {
    const onUse = jest.fn();
    await wrap(
      <AddItemLooksRightStep
        {...props({
          values: { ...FORM, name: 'Samsung A15 128 Go', price: '85000' },
          nameSuggestion: 'Samsung Galaxy A15 128 Go',
          onUseNameSuggestion: onUse,
          sellerKept: 'nameAndPrice',
          sellerPriceKept: true,
        })}
      />
    );
    expect(screen.getByText('Your name and price kept')).toBeTruthy();
    expect(screen.queryByText('Filled from your photo')).toBeNull();
    expect(screen.getByText('Your price is kept.')).toBeTruthy();
    await fireEvent.press(screen.getByText('Suggestion: Samsung Galaxy A15 128 Go'));
    expect(onUse).toHaveBeenCalled();
  });

  it('shows no chip without a suggestion', async () => {
    await wrap(<AddItemLooksRightStep {...props({ sellerKept: 'name' })} />);
    expect(screen.getByText('Your name kept')).toBeTruthy();
    expect(screen.queryByTestId('looks-right-name-suggestion')).toBeNull();
  });
});

describe('AddItemPrestepStep', () => {
  function prestepProps(over: Partial<React.ComponentProps<typeof AddItemPrestepStep>> = {}) {
    return {
      name: '',
      price: '',
      currency: 'XAF',
      isFoodItem: false,
      cookedPreset: false,
      hasValues: false,
      onNameChange: jest.fn(),
      onPriceChange: jest.fn(),
      onFoodItemChange: jest.fn(),
      onContinue: jest.fn(),
      ...over,
    };
  }

  it('offers to skip when empty', async () => {
    const p = prestepProps();
    await wrap(<AddItemPrestepStep {...p} />);
    expect(screen.getByText('What are you selling?')).toBeTruthy();
    expect(screen.getByText('For example: Ndolé au poisson, Samsung A15 128 Go')).toBeTruthy();
    expect(screen.getByText('Leave empty and we’ll suggest a price.')).toBeTruthy();
    await fireEvent.press(screen.getByText('Skip, take a photo'));
    expect(p.onContinue).toHaveBeenCalled();
  });

  it('continues to photos once filled, and shows the cooked preset pill', async () => {
    await wrap(
      <AddItemPrestepStep
        {...prestepProps({
          name: 'Ndolé au poisson',
          isFoodItem: true,
          cookedPreset: true,
          hasValues: true,
        })}
      />
    );
    expect(screen.getByText('Continue to photos')).toBeTruthy();
    expect(screen.getByText('On because you sold cooked food before')).toBeTruthy();
    expect(screen.getByText('We’ll keep your name. You can change it later.')).toBeTruthy();
  });

  it('flags an invalid price', async () => {
    await wrap(<AddItemPrestepStep {...prestepProps({ price: '0', hasValues: true })} />);
    expect(screen.getByText('Must be a positive number')).toBeTruthy();
  });
});
