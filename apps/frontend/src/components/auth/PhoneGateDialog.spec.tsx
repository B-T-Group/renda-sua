import { act, render, screen } from '@testing-library/react';
import React from 'react';
import { MemoryRouter } from 'react-router-dom';
import { PhoneGateDialog } from './PhoneGateDialog';
import { dispatchPhoneGateRequired } from '../../utils/socialAuthApi';

jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (_k: string, def: string) => def,
    i18n: { language: 'fr' },
  }),
}));

jest.mock('../../hooks/useApiClient', () => ({
  useApiClient: () => ({ post: jest.fn() }),
}));

jest.mock('../../utils/posthog', () => ({
  capturePostHogEvent: jest.fn(),
}));

describe('PhoneGateDialog', () => {
  it('opens with WhatsApp note when rendasua:phone-gate-required fires', async () => {
    render(
      <MemoryRouter>
        <PhoneGateDialog />
      </MemoryRouter>
    );
    expect(screen.queryByText('Vérifiez votre numéro de téléphone')).toBeNull();

    act(() => {
      dispatchPhoneGateRequired('order');
    });

    expect(await screen.findByText('Vérifiez votre numéro de téléphone')).toBeTruthy();
    expect(
      screen.getByText(/Utilisez un numéro WhatsApp pour recevoir les mises à jour de commande/)
    ).toBeTruthy();
  });
});
