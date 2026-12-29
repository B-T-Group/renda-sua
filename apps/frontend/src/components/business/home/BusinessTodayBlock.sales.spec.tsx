import { fireEvent, render, screen } from '@testing-library/react';
import i18n from 'i18next';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import en from '../../../../public/locales/en.json';
import { BusinessTodayBlock } from './BusinessHomeBlocks';

beforeAll(async () => {
  if (!i18n.isInitialized) {
    await i18n.use(initReactI18next).init({
      lng: 'en',
      resources: { en: { translation: en } },
      interpolation: { escapeValue: false },
    });
  }
});

describe('BusinessTodayBlock tap-through', () => {
  it('sales opens today by item, orders opens today orders, views keeps analytics', () => {
    const onSalesClick = jest.fn();
    const onOrdersClick = jest.fn();
    const onClick = jest.fn();
    render(
      <I18nextProvider i18n={i18n}>
        <BusinessTodayBlock
          salesToday={25000}
          ordersToday={2}
          views7d={140}
          currency="XAF"
          loading={false}
          onClick={onClick}
          onSalesClick={onSalesClick}
          onOrdersClick={onOrdersClick}
        />
      </I18nextProvider>
    );
    fireEvent.click(screen.getByTestId('home-today-sales'));
    expect(onSalesClick).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByTestId('home-today-orders'));
    expect(onOrdersClick).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByTestId('home-today-views'));
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('home-today-block').textContent).toContain('25,000\u00a0FCFA');
  });

  it('without tap-through props the whole block stays one link', () => {
    const onClick = jest.fn();
    render(
      <I18nextProvider i18n={i18n}>
        <BusinessTodayBlock
          salesToday={1}
          ordersToday={1}
          views7d={1}
          currency="XAF"
          loading={false}
          onClick={onClick}
        />
      </I18nextProvider>
    );
    expect(screen.queryByTestId('home-today-sales')).toBeNull();
    fireEvent.click(screen.getByTestId('home-today-block'));
    expect(onClick).toHaveBeenCalledTimes(1);
  });
});

describe('BusinessTodayBlock likes', () => {
  const base = {
    salesToday: 0,
    ordersToday: 0,
    views7d: 85,
    currency: 'CAD',
    loading: false,
    onClick: jest.fn(),
  };

  it('shows likes next to views when the API sends them', () => {
    render(
      <I18nextProvider i18n={i18n}>
        <BusinessTodayBlock {...base} likes={12} onSalesClick={jest.fn()} onOrdersClick={jest.fn()} />
      </I18nextProvider>
    );
    expect(screen.getByTestId('home-today-likes').textContent).toContain('Likes');
    expect(screen.getByTestId('home-today-likes').textContent).toContain('12');
  });

  it('keeps the three-cell row when likes are not sent', () => {
    render(
      <I18nextProvider i18n={i18n}>
        <BusinessTodayBlock {...base} onSalesClick={jest.fn()} onOrdersClick={jest.fn()} />
      </I18nextProvider>
    );
    expect(screen.queryByTestId('home-today-likes')).toBeNull();
    expect(screen.getByTestId('home-today-views')).toBeTruthy();
  });
});
