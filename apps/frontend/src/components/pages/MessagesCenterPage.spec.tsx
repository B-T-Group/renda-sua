import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { MessagesCenterPage } from './MessagesCenterPage';

const mockNavigate = jest.fn();
const mockOrderId = 'f465bf4d-752d-4bb9-9282-9a96fc162fa5';
const mockBase = {
  user_id: 'client',
  entity_type: 'order',
  entity_id: mockOrderId,
  created_at: '2027-01-01T12:00:00Z',
  updated_at: '2027-01-01T12:00:00Z',
};

jest.mock('react-router-dom', () => ({
  ...jest.requireActual('react-router-dom'),
  useNavigate: () => mockNavigate,
}));
jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (_key: string, fallback?: string) =>
      typeof fallback === 'string' ? fallback : _key,
  }),
}));
jest.mock('../common/MessageDetailDialog', () => ({
  MessageDetailDialog: () => null,
}));
jest.mock('../item-conversations/ItemConversationsInbox', () => ({
  ItemConversationsInbox: () => null,
}));
jest.mock('../../hooks/useUserMessages', () => ({
  useUserMessages: () => ({
    messages: [
      {
        ...mockBase,
        id: 'rating',
        message_type: 'AGENT_RATED_CLIENT',
        message: 'You got a new rating',
      },
      {
        ...mockBase,
        id: 'other',
        message_type: 'SYSTEM',
        message: 'Another order message',
      },
      {
        ...mockBase,
        id: 'invalid',
        entity_id: '../invalid',
        message_type: 'AGENT_RATED_CLIENT',
        message: 'Invalid order message',
      },
    ],
    entityTypes: [{ id: 'order', comment: 'Order' }],
    loading: false,
    error: null,
    createMessage: jest.fn(),
    formatDate: () => '',
  }),
}));

describe('MessagesCenterPage agent rating notification', () => {
  beforeEach(() => mockNavigate.mockClear());

  it('opens the rated order from the notification card and its button', () => {
    render(<MessagesCenterPage />);
    const buttons = screen.getAllByRole('button', { name: 'View order' });
    expect(buttons).toHaveLength(1);

    fireEvent.click(buttons[0]);
    expect(mockNavigate).toHaveBeenCalledTimes(1);
    expect(mockNavigate).toHaveBeenLastCalledWith('/orders/' + mockOrderId);

    fireEvent.click(screen.getByText('You got a new rating'));
    expect(mockNavigate).toHaveBeenCalledTimes(2);

    fireEvent.click(screen.getByText('Another order message'));
    fireEvent.click(screen.getByText('Invalid order message'));
    expect(mockNavigate).toHaveBeenCalledTimes(2);
  });
});
