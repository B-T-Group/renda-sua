import React from 'react';
import { fireEvent, screen } from '@testing-library/react-native';
import { renderWithProviders } from '../../../../__tests__/test-utils';
import { ThemeProvider } from '../../../../contexts/ThemeContext';
import {
  AddItemLooksRightStep,
  type AddItemLooksRightStepProps,
} from '../AddItemLooksRightStep';
import { AddItemBuildingStep } from '../AddItemBuildingStep';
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

describe('AddItemLooksRightStep cooked-food toggle removal', () => {
  it('does not render a manual cooked-food checkbox/toggle', async () => {
    await wrap(<AddItemLooksRightStep {...props()} />);
    expect(screen.queryByText('This is a cooked food item')).toBeNull();
  });
});

describe('AddItemBuildingStep extra-details fallback', () => {
  const baseStages = [
    { key: 'upload' as const, status: 'done' as const },
    { key: 'draft' as const, status: 'done' as const },
    { key: 'analyze' as const, status: 'error' as const },
  ];

  it('prompts for extra details and retries with entered name and details', async () => {
    const onRetryWithDetails = jest.fn();
    const onContinueManually = jest.fn();
    await wrap(
      <AddItemBuildingStep
        photoUri="file:///photo.jpg"
        stages={baseStages}
        failed={false}
        timedOut={false}
        needsExtraDetails
        onRetry={jest.fn()}
        onBackToPhotos={jest.fn()}
        onRetryWithDetails={onRetryWithDetails}
        onContinueManually={onContinueManually}
        disableAnimation
      />
    );
    expect(screen.getByText('Tell us a bit more')).toBeTruthy();
    await fireEvent.changeText(
      screen.getByTestId('autofill-extra-name-input'),
      'Samsung Galaxy A15'
    );
    await fireEvent.changeText(
      screen.getByTestId('autofill-extra-details-input'),
      '128GB black'
    );
    await fireEvent.press(screen.getByText('Retry with details'));
    expect(onRetryWithDetails).toHaveBeenCalledWith({
      name: 'Samsung Galaxy A15',
      details: '128GB black',
    });
  });

  it('lets the merchant fall back to filling in manually', async () => {
    const onContinueManually = jest.fn();
    await wrap(
      <AddItemBuildingStep
        photoUri="file:///photo.jpg"
        stages={baseStages}
        failed={false}
        timedOut={false}
        needsExtraDetails
        onRetry={jest.fn()}
        onBackToPhotos={jest.fn()}
        onRetryWithDetails={jest.fn()}
        onContinueManually={onContinueManually}
        disableAnimation
      />
    );
    await fireEvent.press(screen.getByText('Fill in manually'));
    expect(onContinueManually).toHaveBeenCalledWith({ name: '', details: '' });
  });
});

describe('AddItemLooksRightStep review card polish', () => {
  const LONG_NAME = "Palmer's Cocoa Butter Formula Softens Adoucissant 48H";

  it('lets a long name wrap inside the outline (multiline, no fixed height)', async () => {
    await wrap(
      <AddItemLooksRightStep
        {...props({ values: { ...FORM, name: LONG_NAME } })}
      />
    );
    const input = screen.getByTestId('looks-right-name');
    expect(input.props.multiline).toBe(true);
    const flat = [input.props.style].flat(Infinity).filter(Boolean) as Array<
      Record<string, unknown>
    >;
    expect(flat.some((st) => typeof st.height === 'number')).toBe(false);
  });

  it('previews the filled brand, condition and description under More details', async () => {
    await wrap(
      <AddItemLooksRightStep
        {...props({
          values: {
            ...FORM,
            brandName: "Palmer's",
            description: 'Cocoa butter moisturising lotion',
            isUsed: false,
          },
        })}
      />
    );
    expect(
      screen.getByText("Palmer's · New · Cocoa butter moisturising lotion")
    ).toBeTruthy();
    expect(screen.queryByText('Brand, description, condition')).toBeNull();
  });

  it('keeps the placeholder under More details when brand and description are empty', async () => {
    await wrap(<AddItemLooksRightStep {...props()} />);
    expect(screen.getByText('Brand, description, condition')).toBeTruthy();
  });
});
