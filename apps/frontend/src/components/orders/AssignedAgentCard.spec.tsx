import { fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import { I18nextProvider } from 'react-i18next';
import i18n from '../../i18n';
import { AssignedAgentCard } from './AssignedAgentCard';

const agent = {
  agent_id: 'a1',
  display_name: 'Amina Ngo',
  profile_picture_url: 'https://example.com/amina.jpg',
  is_verified: true,
  rating: { average: 4.8, count: 8 },
  phone_number: '+237670000001',
};

function order(
  card: Record<string, unknown> = {},
  over: Record<string, unknown> = {}
) {
  const c = { ...agent, ...card };
  return {
    id: 'o1',
    current_status: 'assigned_to_agent',
    fulfillment_method: 'delivery',
    assigned_agent_id: c.agent_id,
    agent_card: c,
    ...over,
  };
}

beforeEach(() => {
  void i18n.changeLanguage('en');
});

describe.each(['client', 'business'] as const)(
  'web %s assigned agent card',
  (viewer) => {
    function show(o: any, onMessage = jest.fn()) {
      return (
        <I18nextProvider i18n={i18n}>
          <AssignedAgentCard order={o} viewer={viewer} onMessage={onMessage} />
        </I18nextProvider>
      );
    }

    it('shows the agent with call and message actions', () => {
      const onMessage = jest.fn();
      render(show(order(), onMessage));
      expect(screen.getByText('Amina Ngo')).toBeTruthy();
      expect(screen.getByText('Verified')).toBeTruthy();
      expect(screen.getByText('4.8 (8)')).toBeTruthy();
      expect(
        screen.getByRole('link', { name: /Amina Ngo/ }).getAttribute('href')
      ).toBe('tel:+237670000001');
      fireEvent.click(
        screen.getByRole('button', { name: 'Send a message about this order' })
      );
      expect(onMessage).toHaveBeenCalledTimes(1);
    });

    it('shows the default avatar and no call action without a phone', () => {
      render(show(order({ profile_picture_url: null, phone_number: null })));
      expect(screen.getByTestId('assigned-agent-default-avatar')).toBeTruthy();
      expect(screen.queryByRole('link')).toBeNull();
    });

    it('follows reassignment and disappears after the delivery ends', () => {
      const { rerender } = render(show(order()));
      rerender(
        show(
          order(
            { agent_id: 'a2', display_name: 'Paul Mbarga' },
            { current_status: 'picked_up' }
          )
        )
      );
      expect(screen.getByText('Paul Mbarga')).toBeTruthy();
      expect(screen.queryByText('Amina Ngo')).toBeNull();
      rerender(show(order({}, { current_status: 'complete' })));
      expect(screen.queryByTestId('assigned-agent-card')).toBeNull();
    });
  }
);
