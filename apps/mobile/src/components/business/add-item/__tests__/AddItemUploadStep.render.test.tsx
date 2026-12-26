import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import type { ImagePickerAsset } from 'expo-image-picker';
import i18n from '@/i18n';
import { I18nextProvider } from 'react-i18next';
import { PaperProvider } from 'react-native-paper';
import { paperTheme } from '../../../../theme/paperTheme';
import { ThemeProvider } from '../../../../contexts/ThemeContext';
// The cleanup chips read a remote flag through the API client (native secure store).
jest.mock('../../../../hooks/useKeyboardVerticalOffset', () => ({
  ...jest.requireActual('../../../../hooks/useKeyboardVerticalOffset'),
  useKeyboardVerticalOffset: () => 0,
}));
// The hero illustration runs an infinite Animated loop, which overlaps act() across tests.
jest.mock('../../../illustrations/ProductPhotoTipsIllustration', () => ({
  ProductPhotoTipsIllustration: () => null,
}));
jest.mock('../../images/ImageCleanupKindChips', () => ({
  ImageCleanupKindChips: () => null,
  ImageCleanupKindLegend: () => null,
}));

import {
  AddItemUploadStep,
  type AddItemUploadStepProps,
} from '../AddItemUploadStep';

async function renderStep(overrides: Partial<AddItemUploadStepProps> = {}) {
  const props: AddItemUploadStepProps = {
    assets: [],
    busy: false,
    profileLoading: false,
    canContinue: false,
    onPick: jest.fn(),
    onTakePhoto: jest.fn(),
    onRemove: jest.fn(),
    onSetMain: jest.fn(),
    onContinue: jest.fn(),
    ...overrides,
  };
  return { props, ...(await render(
    <PaperProvider theme={paperTheme}>
      <I18nextProvider i18n={i18n}>
        <ThemeProvider>
          <AddItemUploadStep {...props} />
        </ThemeProvider>
      </I18nextProvider>
    </PaperProvider>
  )) };
}

const photo = (n: number): ImagePickerAsset =>
  ({ uri: `file:///photo-${n}.jpg`, width: 100, height: 100 }) as ImagePickerAsset;

describe('AddItemUploadStep simplified photo step', () => {
  afterEach(async () => {
    await cleanup();
    await i18n.changeLanguage('en');
  });

  it('shows the short English title, subtitle, 3 tiles and both actions when empty', async () => {
    await i18n.changeLanguage('en');
    const { props } = await renderStep({ intro: 'We’ll fill in the listing for you.' });

    expect(screen.getByText('Add a photo')).toBeTruthy();
    expect(screen.getByText('We’ll fill in the listing for you.')).toBeTruthy();
    expect(screen.getByText('Front')).toBeTruthy();
    expect(screen.getByText('Side')).toBeTruthy();
    expect(screen.getByText('Good light')).toBeTruthy();

    // Verbose tips card and redundant minimum line are gone.
    expect(screen.queryByText('Photo tips for a great listing')).toBeNull();
    expect(screen.queryByText('Front view')).toBeNull();
    expect(screen.queryByText('At least 1 photo is required to continue.')).toBeNull();

    await fireEvent.press(screen.getByText('Take a photo'));
    expect(props.onTakePhoto).toHaveBeenCalledTimes(1);
    await fireEvent.press(screen.getByText('Choose images'));
    expect(props.onPick).toHaveBeenCalledTimes(1);
  });

  it('shows the French copy with typographic apostrophes', async () => {
    await i18n.changeLanguage('fr');
    await renderStep({ intro: i18n.t('business.addItem.photos.intro') });

    expect(screen.getByText('Ajoutez une photo')).toBeTruthy();
    expect(screen.getByText('Nous remplissons la fiche pour vous.')).toBeTruthy();
    expect(screen.getByText('Face')).toBeTruthy();
    expect(screen.getByText('Côté')).toBeTruthy();
    expect(screen.getByText('Bonne lumière')).toBeTruthy();
    expect(screen.getByText('Prendre une photo')).toBeTruthy();
    expect(screen.getByText('Choisir des images')).toBeTruthy();
    expect(screen.queryByText('Conseils photo pour une belle fiche')).toBeNull();
    expect(screen.queryByText('Au moins 1 photo est requise pour continuer.')).toBeNull();
  });

  it('keeps the minimum line when a flow needs more than one photo (rentals)', async () => {
    await i18n.changeLanguage('fr');
    await renderStep({ minPhotos: 2, intro: i18n.t('business.rentals.wizard.upload.intro') });

    expect(screen.getByText('Montrez l’article à louer.')).toBeTruthy();
    expect(screen.getByText('Au moins 2 photos sont requises pour continuer.')).toBeTruthy();
    expect(screen.getByText('Face')).toBeTruthy();
  });

  it('keeps the selected-photos state: grid, compact tip, add buttons and Continue', async () => {
    await i18n.changeLanguage('en');
    const { props } = await renderStep({ assets: [photo(1), photo(2)], canContinue: true });

    expect(screen.queryByText('Add a photo')).toBeNull();
    expect(screen.queryByText('Front')).toBeNull();
    expect(
      screen.getByText('Add more angles if you can. The main photo is used for your listing cover.')
    ).toBeTruthy();
    expect(
      screen.getByText('Tip: front, side, and back shots help buyers trust your listing.')
    ).toBeTruthy();
    expect(screen.getByText('Main')).toBeTruthy();

    await fireEvent.press(screen.getByText('Continue'));
    expect(props.onContinue).toHaveBeenCalledTimes(1);
    await fireEvent.press(screen.getByText('Take a photo'));
    expect(props.onTakePhoto).toHaveBeenCalledTimes(1);
  });

  it.each([
    { name: 'empty', assets: [] as ImagePickerAsset[] },
    { name: 'with photos', assets: [photo(1)] },
  ])('centers the icon and label inside photo actions ($name)', async ({ assets }) => {
    await i18n.changeLanguage('en');
    await renderStep({ assets, canContinue: assets.length > 0 });

    const labels = ['Take a photo', 'Choose images'];
    if (assets.length > 0) labels.push('Continue');
    for (const label of labels) {
      const text = screen.getByText(label);
      const content = text.parent;
      expect(content).toBeTruthy();
      expect(StyleSheet.flatten(content!.props.style)).toMatchObject({
        flexDirection: 'row',
        minHeight: 48,
        alignItems: 'center',
        justifyContent: 'center',
      });
    }
  });
});
