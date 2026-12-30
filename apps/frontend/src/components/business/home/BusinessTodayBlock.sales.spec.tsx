import { fireEvent, render, screen } from '@testing-library/react';
import i18n from 'i18next';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import en from '../../../../public/locales/en.json';
import fr from '../../../../public/locales/fr.json';
import { BusinessTodayBlock } from './BusinessHomeBlocks';
import type { DashboardAggregates } from '../../../hooks/useDashboardAggregates';

beforeAll(async () => {
  if (!i18n.isInitialized) {
    await i18n.use(initReactI18next).init({
      lng: 'en',
      resources: { en: { translation: en }, fr: { translation: fr } },
      interpolation: { escapeValue: false },
    });
  }
});

afterEach(async () => {
  await i18n.changeLanguage('en');
});

const aggregates = {
  salesToday: 12,
  ordersToday: 1,
  salesLast7d: 340.5,
  ordersLast7d: 9,
  productViewsToday: 4,
  productViews7d: 86,
  productViewsLast7d: 80,
  totalProductViews: 500,
  totalItemLikes: 20,
  itemLikesToday: 1,
  itemLikesLast7d: 6,
} as unknown as DashboardAggregates;

const renderCard = (props: Partial<React.ComponentProps<typeof BusinessTodayBlock>> = {}) => {
  const handlers = {
    onClick: jest.fn(),
    onSalesClick: jest.fn(),
    onOrdersClick: jest.fn(),
    onViewsClick: jest.fn(),
    onLikesClick: jest.fn(),
  };
  render(
    <I18nextProvider i18n={i18n}>
      <BusinessTodayBlock aggregates={aggregates} currency="CAD" loading={false} {...handlers} {...props} />
    </I18nextProvider>
  );
  return handlers;
};

describe('BusinessTodayBlock stats ranges', () => {
  it('shows the last 7 days for all four stats by default, with the range in the header', () => {
    renderCard();
    expect(screen.getByTestId('home-stats-range-7d').getAttribute('aria-selected')).toBe('true');
    expect(screen.getByTestId('home-stats-range-today').getAttribute('aria-selected')).toBe('false');
    expect(screen.getByTestId('home-today-sales').textContent).toContain('340.50\u00a0CAD');
    expect(screen.getByTestId('home-today-orders').textContent).toContain('9');
    expect(screen.getByTestId('home-today-views').textContent).toContain('86');
    expect(screen.getByTestId('home-today-views').textContent).toContain('Views');
    expect(screen.getByTestId('home-today-views').textContent).not.toContain('7 days');
    expect(screen.getByTestId('home-today-likes').textContent).toContain('6');
    expect(screen.getByTestId('home-today-block').textContent).toContain('Stats');
  });

  it('switches every stat to today', () => {
    renderCard();
    fireEvent.click(screen.getByTestId('home-stats-range-today'));
    expect(screen.getByTestId('home-stats-range-today').getAttribute('aria-selected')).toBe('true');
    expect(screen.getByTestId('home-today-sales').textContent).toContain('12.00\u00a0CAD');
    expect(screen.getByTestId('home-today-orders').textContent).toContain('1');
    expect(screen.getByTestId('home-today-views').textContent).toContain('4');
    expect(screen.getByTestId('home-today-likes').textContent).toContain('1');
  });

  it('sales and orders tiles pass the selected range; views and likes open their own pages', () => {
    const h = renderCard();
    fireEvent.click(screen.getByTestId('home-today-sales'));
    expect(h.onSalesClick).toHaveBeenCalledWith('7d');
    fireEvent.click(screen.getByTestId('home-stats-range-today'));
    fireEvent.click(screen.getByTestId('home-today-orders'));
    expect(h.onOrdersClick).toHaveBeenCalledWith('today');
    fireEvent.click(screen.getByTestId('home-today-views'));
    expect(h.onViewsClick).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByTestId('home-today-likes'));
    expect(h.onLikesClick).toHaveBeenCalledTimes(1);
    expect(h.onClick).not.toHaveBeenCalled();
  });

  it('labels likes as all time when the API has no windowed likes', () => {
    renderCard({
      aggregates: { ...aggregates, itemLikesToday: undefined, itemLikesLast7d: undefined } as DashboardAggregates,
    });
    expect(screen.getByTestId('home-today-likes').textContent).toContain('Likes, all time');
    expect(screen.getByTestId('home-today-likes').textContent).toContain('20');
  });

  it('hides likes when the API does not send them', () => {
    renderCard({
      aggregates: {
        ...aggregates,
        totalItemLikes: undefined,
        itemLikesToday: undefined,
        itemLikesLast7d: undefined,
      } as DashboardAggregates,
    });
    expect(screen.queryByTestId('home-today-likes')).toBeNull();
    expect(screen.getByTestId('home-today-views')).toBeTruthy();
  });

  it('uses French copy with a typographic apostrophe', async () => {
    await i18n.changeLanguage('fr');
    renderCard();
    expect(screen.getByTestId('home-stats-range-7d').textContent).toBe('7 jours');
    expect(screen.getByTestId('home-stats-range-today').textContent).toBe('Aujourd’hui');
    expect(screen.getByTestId('home-today-likes').textContent).toContain('J’aime');
  });
});
