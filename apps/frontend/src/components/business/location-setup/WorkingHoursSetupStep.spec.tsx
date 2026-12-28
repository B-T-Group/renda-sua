import { render, screen } from '@testing-library/react';
import React from 'react';
import { createDefaultCustomHoursValue } from './locationSetupPresets';
import { WorkingHoursSetupStep } from './WorkingHoursSetupStep';

jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, fallback?: unknown) =>
      typeof fallback === 'string' ? fallback : key,
    i18n: { language: 'en' },
  }),
}));

describe('WorkingHoursSetupStep', () => {
  it('renders the preset choices', () => {
    render(
      <WorkingHoursSetupStep
        choice="mon_sat"
        onChoiceChange={jest.fn()}
        customValue={createDefaultCustomHoursValue()}
        onCustomChange={jest.fn()}
        isRestaurant={false}
      />
    );
    expect(screen.getByTestId('working-hours-setup-step')).toBeTruthy();
    expect(screen.getByTestId('working-hours-option-custom')).toBeTruthy();
  });

  it('renders the real ServiceHoursEditor when custom hours are selected', () => {
    render(
      <WorkingHoursSetupStep
        choice="custom"
        onChoiceChange={jest.fn()}
        customValue={createDefaultCustomHoursValue()}
        onCustomChange={jest.fn()}
        isRestaurant={false}
      />
    );
    // Regression: ServiceHoursEditor has no default export, so a default import
    // rendered undefined and crashed this step.
    expect(screen.getByTestId('working-hours-custom-editor')).toBeTruthy();
    expect(screen.getByText('Monday')).toBeTruthy();
    expect(screen.getByText('Sunday')).toBeTruthy();
  });
});
