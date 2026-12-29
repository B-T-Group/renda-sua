import { render, screen } from '@testing-library/react';
import i18n from 'i18next';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import en from '../../../public/locales/en.json';
import { ItemEngagementLine } from './ItemEngagementLine';

beforeAll(async () => {
  if (!i18n.isInitialized) {
    await i18n.use(initReactI18next).init({
      lng: 'en',
      resources: { en: { translation: en } },
      interpolation: { escapeValue: false },
    });
  }
});

const show = (props: React.ComponentProps<typeof ItemEngagementLine>) =>
  render(
    <I18nextProvider i18n={i18n}>
      <ItemEngagementLine {...props} testId="eng" />
    </I18nextProvider>
  );

describe('ItemEngagementLine', () => {
  it('shows likes and the rating with its count', () => {
    show({ likesCount: 12, avgRating: 4.5, ratingCount: 3 });
    const text = screen.getByTestId('eng').textContent ?? '';
    expect(text).toContain('12 likes');
    expect(text).toContain('4.5');
    expect(text).toContain('(3)');
  });

  it('hides the rating when the item has none', () => {
    show({ likesCount: 1, avgRating: null, ratingCount: 0 });
    const text = screen.getByTestId('eng').textContent ?? '';
    expect(text).toContain('1 like');
    expect(text).not.toContain('(');
  });

  it('renders nothing when the backend did not send likes', () => {
    show({ avgRating: 4, ratingCount: 2 });
    expect(screen.queryByTestId('eng')).toBeNull();
  });
});
