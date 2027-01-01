import { fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import LoginCreateAccountLink, {
  useHideSupportWhileLoginOpen,
  useIsLoginDialogOpen,
} from './LoginCreateAccountLink';

jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, fallback?: string) => fallback ?? key,
  }),
}));

function Where() {
  const location = useLocation();
  return <div data-testid="where">{location.pathname + location.search}</div>;
}

function Support({ open }: { open: boolean }) {
  useHideSupportWhileLoginOpen(open);
  return <span>{useIsLoginDialogOpen() ? 'hidden' : 'visible'}</span>;
}

describe('LoginCreateAccountLink', () => {
  beforeEach(() => window.history.replaceState({}, '', '/items'));

  it('closes login and opens the signup welcome screen', () => {
    window.history.replaceState({}, '', '/items?ref=ABC123&checkout=1');
    const onNavigate = jest.fn();
    render(
      <MemoryRouter initialEntries={['/items']}>
        <LoginCreateAccountLink onNavigate={onNavigate} />
        <Where />
      </MemoryRouter>
    );
    fireEvent.click(screen.getByRole('link', { name: 'Create an account' }));
    expect(onNavigate).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('where').textContent).toBe('/signup?start=welcome&ref=ABC123');
  });

  it('does not navigate while disabled', () => {
    const onNavigate = jest.fn();
    render(
      <MemoryRouter initialEntries={['/items']}>
        <LoginCreateAccountLink onNavigate={onNavigate} disabled />
        <Where />
      </MemoryRouter>
    );
    fireEvent.click(screen.getByRole('link', { name: 'Create an account' }));
    expect(onNavigate).not.toHaveBeenCalled();
    expect(screen.getByTestId('where').textContent).toBe('/items');
  });

  it('hides support only while login is open', () => {
    const view = render(<><Support open /><Support open={false} /></>);
    expect(screen.getAllByText('hidden')).toHaveLength(2);
    view.rerender(<><Support open={false} /><Support open={false} /></>);
    expect(screen.getAllByText('visible')).toHaveLength(2);
  });
});
