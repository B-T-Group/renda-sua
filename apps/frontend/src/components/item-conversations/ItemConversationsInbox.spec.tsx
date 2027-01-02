import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ItemConversationsInbox } from './ItemConversationsInbox';
import { ItemDetailScarcityBadge } from '../common/ItemDetailScarcityBadge';

const mockGet = jest.fn();
const mockApiClient = { get: mockGet };
let mockContext: {
  profile: { user_type_id: string } | null;
  userType: 'client' | 'business' | 'agent' | null;
  loading: boolean;
};

jest.mock('react-router-dom', () => ({
  useNavigate: () => jest.fn(),
}));
jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (_key: string, fallback?: string, options?: { count?: number }) =>
      (typeof fallback === 'string' ? fallback : _key).replace(
        '{{count}}',
        String(options?.count ?? '')
      ),
  }),
}));
jest.mock('../../contexts/UserProfileContext', () => ({
  useUserProfileContext: () => mockContext,
}));
jest.mock('../../hooks/useApiClient', () => ({
  useApiClient: () => mockApiClient,
}));

function conversation(preview: string) {
  return {
    id: preview,
    clientFirstName: 'Amina',
    item: {
      businessName: 'Boutique Mboa',
      name: 'Sac en cuir',
      imageUrl: null,
    },
    lastMessagePreview: preview,
    unreadCount: 0,
  };
}

describe('ItemConversationsInbox active persona', () => {
  beforeEach(() => {
    mockGet.mockReset();
    mockGet.mockImplementation(
      async (_url: string, config: { params: { role: string } }) => ({
        data: {
          conversations: [
            conversation(
              config.params.role === 'merchant'
                ? 'Merchant conversation'
                : 'Client conversation'
            ),
          ],
          counts: { all: 1, unread: 0, available: 0, needsReply: 0 },
        },
      })
    );
  });

  it('shows client conversations to a business account using the client persona', async () => {
    mockContext = {
      profile: { user_type_id: 'business' },
      userType: 'client',
      loading: false,
    };
    render(<ItemConversationsInbox />);
    expect(await screen.findByText('Client conversation')).toBeInTheDocument();
    expect(screen.getByText('Boutique Mboa')).toBeInTheDocument();
    expect(mockGet).toHaveBeenCalledTimes(1);
    expect(mockGet).toHaveBeenCalledWith('/item-conversations', {
      params: { role: 'client', filter: 'all' },
    });
  });

  it('shows merchant conversations to a client account using the business persona', async () => {
    mockContext = {
      profile: { user_type_id: 'client' },
      userType: 'business',
      loading: false,
    };
    render(<ItemConversationsInbox />);
    expect(
      await screen.findByText('Merchant conversation')
    ).toBeInTheDocument();
    expect(screen.getByText('Amina')).toBeInTheDocument();
    expect(screen.getByText('Needs reply')).toBeInTheDocument();
    expect(mockGet).toHaveBeenCalledTimes(1);
    expect(mockGet).toHaveBeenCalledWith('/item-conversations', {
      params: { role: 'merchant', filter: 'all' },
    });
  });

  it('reloads and resets filters when the active persona changes', async () => {
    mockContext = {
      profile: { user_type_id: 'business' },
      userType: 'business',
      loading: false,
    };
    const view = render(<ItemConversationsInbox />);
    await screen.findByText('Merchant conversation');
    fireEvent.click(screen.getByText('Needs reply'));
    await waitFor(() =>
      expect(mockGet).toHaveBeenLastCalledWith('/item-conversations', {
        params: { role: 'merchant', filter: 'needs_reply' },
      })
    );
    await screen.findByText('Merchant conversation');

    mockContext = { ...mockContext, userType: 'client' };
    view.rerender(<ItemConversationsInbox />);
    expect(await screen.findByText('Client conversation')).toBeInTheDocument();
    expect(screen.queryByText('Merchant conversation')).not.toBeInTheDocument();
    expect(mockGet).toHaveBeenLastCalledWith('/item-conversations', {
      params: { role: 'client', filter: 'all' },
    });
    expect(mockGet).toHaveBeenCalledTimes(3);
  });

  it('waits for the initial profile before loading conversations', async () => {
    mockContext = { profile: null, userType: null, loading: true };
    const view = render(<ItemConversationsInbox />);
    expect(mockGet).not.toHaveBeenCalled();

    mockContext = {
      profile: { user_type_id: 'business' },
      userType: 'business',
      loading: false,
    };
    view.rerender(<ItemConversationsInbox />);
    expect(
      await screen.findByText('Merchant conversation')
    ).toBeInTheDocument();
    expect(mockGet).toHaveBeenCalledTimes(1);
  });

  it('keeps client conversations for the agent persona and no selected persona', async () => {
    mockContext = {
      profile: { user_type_id: 'business' },
      userType: 'agent',
      loading: false,
    };
    const view = render(<ItemConversationsInbox />);
    await screen.findByText('Client conversation');
    mockContext = { ...mockContext, userType: null };
    view.rerender(<ItemConversationsInbox />);
    expect(mockGet).toHaveBeenCalledTimes(1);
    expect(mockGet).toHaveBeenCalledWith('/item-conversations', {
      params: { role: 'client', filter: 'all' },
    });
  });
});

describe('ItemDetailScarcityBadge', () => {
  it.each([1, 5])('shows the low-stock badge for %i remaining', (quantity) => {
    render(<ItemDetailScarcityBadge quantity={quantity} />);
    expect(
      screen.getByText(`Only ${quantity} left in stock`)
    ).toBeInTheDocument();
  });

  it.each([0, 6])('hides the low-stock badge for %i remaining', (quantity) => {
    const { container } = render(
      <ItemDetailScarcityBadge quantity={quantity} />
    );
    expect(container.innerHTML).toBe('');
  });
});
