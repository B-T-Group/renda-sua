import { ThemeProvider } from '@mui/material/styles';
import { cleanup, render, screen } from '@testing-library/react';
import i18n from 'i18next';
import { initReactI18next, I18nextProvider } from 'react-i18next';
import en from '../../../../public/locales/en.json';
import { theme } from '../../../theme/theme';
import type { ItemImage } from '../../../types/image';
import { ItemPhotosDrawer } from './ItemPhotosDrawer';

const mockFlags = { ai_background_removal_enabled: false };
jest.mock('../../../hooks/useClientFlags', () => ({
  useClientFlags: () => ({ flags: mockFlags, loaded: true }),
}));
jest.mock('../../../hooks/useBusinessImages', () => ({
  useBusinessImages: () => ({ setImageAsMain: jest.fn(), deleteImage: jest.fn() }),
}));

if (!i18n.isInitialized) {
  void i18n.use(initReactI18next).init({
    lng: 'en',
    fallbackLng: 'en',
    resources: { en: { translation: en } },
    interpolation: { escapeValue: false },
  });
}

const image: ItemImage = {
  id: 'img-1',
  image_url: 'https://cdn.example/a.jpg',
  image_type: 'main',
  created_at: '2026-12-12T00:00:00Z',
};

function renderDrawer() {
  return render(
    <ThemeProvider theme={theme}>
      <I18nextProvider i18n={i18n}>
        <ItemPhotosDrawer
          open
          images={[image]}
          itemName="Lamp"
          aiTokens={3}
          cleanupPendingIds={new Set()}
          onClose={jest.fn()}
          onSaved={jest.fn()}
          onCleanup={jest.fn()}
          onAddPhotos={jest.fn()}
        />
      </I18nextProvider>
    </ThemeProvider>
  );
}

describe('ItemPhotosDrawer background removal flag', () => {
  afterEach(cleanup);

  it('hides Remove background and keeps AI cleanup while the flag is off', () => {
    mockFlags.ai_background_removal_enabled = false;
    renderDrawer();
    expect(screen.getByTestId('item-photo-ai')).toBeTruthy();
    expect(screen.queryByTestId('item-photo-rembg')).toBeNull();
  });

  it('shows Remove background when the flag is on', () => {
    mockFlags.ai_background_removal_enabled = true;
    renderDrawer();
    expect(screen.getByTestId('item-photo-rembg')).toBeTruthy();
    expect(screen.getByTestId('item-photo-ai')).toBeTruthy();
  });
});
