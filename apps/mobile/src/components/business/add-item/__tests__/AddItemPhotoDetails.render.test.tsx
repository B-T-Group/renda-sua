import React from 'react';
import { cleanup, fireEvent, screen } from '@testing-library/react-native';
import i18n from '@/i18n';
import { renderWithProviders } from '../../../../__tests__/test-utils';
import { ThemeProvider } from '../../../../contexts/ThemeContext';

jest.mock('../../../../hooks/useKeyboardVerticalOffset', () => ({
  ...jest.requireActual('../../../../hooks/useKeyboardVerticalOffset'),
  useKeyboardVerticalOffset: () => 0,
}));
jest.mock('../../../illustrations/ProductPhotoTipsIllustration', () => ({
  ProductPhotoTipsIllustration: () => null,
}));
jest.mock('../../images/ImageCleanupKindChips', () => ({
  ImageCleanupKindChips: () => null,
  ImageCleanupKindLegend: () => null,
}));

import { AddItemUploadStep } from '../AddItemUploadStep';
import { AddItemExtraDetailsForm } from '../AddItemExtraDetailsForm';

function wrap(ui: React.ReactElement) {
  return renderWithProviders(<ThemeProvider>{ui}</ThemeProvider>);
}

describe('Add item photo details', () => {
  afterEach(async () => {
    await cleanup();
    await i18n.changeLanguage('en');
  });

  it.each([
    {
      lang: 'en',
      tip: 'Clear, well-lit photos of the product work best. Want to help our AI?',
      action: 'Add details →',
    },
    {
      lang: 'fr',
      tip: 'Des photos nettes et bien éclairées du produit donnent les meilleurs résultats. Vous voulez aider notre IA ?',
      action: 'Ajouter des détails →',
    },
  ])(
    'renders the $lang tip and opens details',
    async ({ lang, tip, action }) => {
      await i18n.changeLanguage(lang);
      const onAddDetails = jest.fn();
      await wrap(
        <AddItemUploadStep
          assets={[]}
          busy={false}
          profileLoading={false}
          canContinue={false}
          onPick={jest.fn()}
          onTakePhoto={jest.fn()}
          onRemove={jest.fn()}
          onSetMain={jest.fn()}
          onContinue={jest.fn()}
          onAddDetails={onAddDetails}
        />
      );
      expect(screen.getByText(tip)).toBeTruthy();
      await fireEvent.press(screen.getByText(action));
      expect(onAddDetails).toHaveBeenCalledTimes(1);
    }
  );

  it('saves details or returns to photos when no photo has been added', async () => {
    await i18n.changeLanguage('fr');
    const onSave = jest.fn();
    const onBack = jest.fn();
    await wrap(
      <AddItemExtraDetailsForm
        fromPhotos
        onRetryWithDetails={onSave}
        onBackToPhotos={onBack}
      />
    );
    expect(screen.getByText('Donnez-nous un peu plus de détails')).toBeTruthy();
    await fireEvent.changeText(
      screen.getByTestId('autofill-extra-name-input'),
      'Samsung Galaxy A15'
    );
    await fireEvent.changeText(
      screen.getByTestId('autofill-extra-details-input'),
      '128 Go, noir'
    );
    await fireEvent.press(screen.getByText('Enregistrer les détails'));
    expect(onSave).toHaveBeenCalledWith({
      name: 'Samsung Galaxy A15',
      details: '128 Go, noir',
    });
    await fireEvent.press(screen.getByText('Revenir aux photos'));
    expect(onBack).toHaveBeenCalledTimes(1);
  });
});
