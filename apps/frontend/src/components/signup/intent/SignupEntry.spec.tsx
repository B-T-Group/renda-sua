import { fireEvent, render, screen } from '@testing-library/react';
import { ThemeProvider } from '@mui/material';
import React from 'react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { theme } from '../../../theme/theme';
import { hasSeenRoleIntro, markRoleIntroSeen } from '../../../utils/roleIntroStorage';
import { hasSeenBrandIntro, markBrandIntroSeen } from '../../../utils/brandIntroStorage';
import { SignupEntry } from './SignupEntry';

jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, defaultValue?: string) => (typeof defaultValue === 'string' ? defaultValue : key),
  }),
}));
jest.mock('../wizard/SignupWizard', () => ({ SignupWizard: () => <div data-testid="wizard" /> }));
jest.mock('../../auth/LoginMethodDialog', () => ({ __esModule: true, default: () => null }));
jest.mock('../../roleIntro/RoleIntroDialog', () => ({
  RoleIntroDialog: ({ persona, track, onDone }: any) => (
    <button data-testid="slides" data-persona={persona} data-track={track} onClick={() => onDone('completed')} />
  ),
}));
jest.mock('../../brandIntro/BrandIntro', () => ({
  BrandIntro: ({ onDone }: { onDone: () => void }) => (
    <button data-testid="brand-intro" onClick={() => onDone()} />
  ),
}));

function Where() {
  const l = useLocation();
  return <div data-testid="where">{l.pathname + l.search}</div>;
}

const renderAt = (url: string) =>
  render(
    <ThemeProvider theme={theme}>
      <MemoryRouter initialEntries={[url]}>
        <SignupEntry />
        <Where />
      </MemoryRouter>
    </ThemeProvider>
  );

describe('SignupEntry', () => {
  const scrollTo = jest.fn();

  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    scrollTo.mockReset();
    Object.defineProperty(window, 'scrollTo', { writable: true, value: scrollTo });
  });

  it('scrolls to the top when the brand intro finishes and the chooser opens', () => {
    renderAt('/signup');
    expect(screen.getByTestId('brand-intro')).toBeTruthy();
    scrollTo.mockClear();
    fireEvent.click(screen.getByTestId('brand-intro'));
    expect(screen.getByTestId('signup-intent-chooser')).toBeTruthy();
    expect(scrollTo).toHaveBeenCalledWith(0, 0);
  });

  it('shows the brand intro once, then the chooser, and marks it seen', () => {
    renderAt('/signup');
    expect(screen.getByTestId('brand-intro')).toBeTruthy();
    expect(screen.queryByTestId('signup-intent-chooser')).toBeNull();
    expect(hasSeenBrandIntro()).toBe(false);
    fireEvent.click(screen.getByTestId('brand-intro'));
    expect(hasSeenBrandIntro()).toBe(true);
    expect(screen.getByText('What would you like to do today?')).toBeTruthy();
    for (const id of ['buy', 'sell', 'restaurant', 'rent', 'agent']) expect(screen.getByTestId(`signup-intent-${id}`)).toBeTruthy();
    expect(screen.getByText('Delivery and business agent')).toBeTruthy();
    expect(screen.queryByTestId('wizard')).toBeNull();
  });

  it('landing ?intent= skips the chooser, shows that role\'s slides, then the wizard, and marks them seen', () => {
    renderAt('/signup?intent=agent');
    expect(screen.queryByTestId('signup-intent-chooser')).toBeNull();
    expect(screen.queryByTestId('wizard')).toBeNull();
    const slides = screen.getByTestId('slides');
    expect(slides.getAttribute('data-persona')).toBe('agent');
    expect(slides.getAttribute('data-track')).toBe('agent');
    expect(hasSeenRoleIntro('agent')).toBe(false);
    fireEvent.click(slides);
    expect(screen.getByTestId('wizard')).toBeTruthy();
    expect(hasSeenRoleIntro('agent')).toBe(true);
    expect(screen.getByTestId('where').textContent).toBe('/signup?intent=agent');
  });

  it('landing ?intent=business_rent shows the rent slides, then signup as business_rent', () => {
    renderAt('/signup?intent=business_rent');
    expect(screen.queryByTestId('signup-intent-chooser')).toBeNull();
    const slides = screen.getByTestId('slides');
    expect(slides.getAttribute('data-persona')).toBe('business');
    expect(slides.getAttribute('data-track')).toBe('rent');
    fireEvent.click(slides);
    expect(screen.getByTestId('wizard')).toBeTruthy();
    expect(hasSeenRoleIntro('business')).toBe(true);
  });

  it('landing ?intent= goes straight to the wizard when that role was already seen', () => {
    markRoleIntroSeen('business');
    renderAt('/signup?intent=business_sell');
    expect(screen.getByTestId('wizard')).toBeTruthy();
    expect(screen.queryByTestId('slides')).toBeNull();
    expect(screen.queryByTestId('signup-intent-chooser')).toBeNull();
  });

  it('Agent shows the agent slides, then signup with the agent role, and marks them seen', () => {
    markBrandIntroSeen();
    renderAt('/signup');
    fireEvent.click(screen.getByTestId('signup-intent-agent'));
    const slides = screen.getByTestId('slides');
    expect(slides.getAttribute('data-persona')).toBe('agent');
    expect(hasSeenRoleIntro('agent')).toBe(false);
    fireEvent.click(slides);
    expect(screen.getByTestId('where').textContent).toBe('/signup?intent=agent');
    expect(screen.getByTestId('wizard')).toBeTruthy();
    expect(hasSeenRoleIntro('agent')).toBe(true);
  });

  it('Restaurant shows the business slides and opens signup as business_restaurant', () => {
    markBrandIntroSeen();
    renderAt('/signup');
    fireEvent.click(screen.getByTestId('signup-intent-restaurant'));
    const slides = screen.getByTestId('slides');
    expect(slides.getAttribute('data-persona')).toBe('business');
    expect(slides.getAttribute('data-track')).toBe('business');
    fireEvent.click(slides);
    expect(screen.getByTestId('where').textContent).toBe(
      '/signup?intent=business_restaurant'
    );
  });

  it('Rent shows the rent slides for a business and opens signup as business_rent', () => {
    markBrandIntroSeen();
    renderAt('/signup');
    fireEvent.click(screen.getByTestId('signup-intent-rent'));
    const slides = screen.getByTestId('slides');
    expect(slides.getAttribute('data-persona')).toBe('business');
    expect(slides.getAttribute('data-track')).toBe('rent');
    fireEvent.click(slides);
    expect(screen.getByTestId('where').textContent).toBe('/signup?intent=business_rent');
  });

  it('skips the slides when that role was already seen on this device', () => {
    markBrandIntroSeen();
    markRoleIntroSeen('client');
    renderAt('/signup');
    fireEvent.click(screen.getByTestId('signup-intent-buy'));
    expect(screen.queryByTestId('slides')).toBeNull();
    expect(screen.getByTestId('where').textContent).toBe('/signup?intent=client');
  });
});
