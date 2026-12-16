import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';
import RestaurantPromptHost from './RestaurantPromptHost';
import {
  maybePromptRestaurantAfterCookedFoodAdd,
  resetRestaurantPromptMemory,
  restaurantPromptSeen,
} from '../../../utils/restaurantPrompt';

jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (_key: string, defaultValue?: string, opts?: Record<string, unknown>) =>
      typeof defaultValue === 'string'
        ? defaultValue.replace(/\{\{(\w+)\}\}/g, (_m, k) => String(opts?.[k] ?? ''))
        : _key,
  }),
}));

const mockPatch = jest.fn().mockResolvedValue({ data: {} });
jest.mock('../../../hooks/useApiClient', () => ({ useApiClient: () => ({ patch: mockPatch }) }));

const mockClient = {
  request: jest.fn(async () => ({ business_locations_by_pk: { is_restaurant: false, cuisine_label: null } })),
};
jest.mock('../../../hooks/useGraphQLClient', () => ({
  __esModule: true,
  default: () => ({ client: mockClient }),
  useGraphQLClient: () => ({ client: mockClient }),
}));


async function requestPrompt(locationId: string) {
  await act(async () => {
    await maybePromptRestaurantAfterCookedFoodAdd({
      client: mockClient,
      locationId,
      locationName: 'Chez Mama',
      item: { is_cooked_food: true },
      isOwner: true,
    });
  });
}

describe('RestaurantPromptHost', () => {
  beforeEach(() => {
    window.localStorage.clear();
    resetRestaurantPromptMemory();
    mockPatch.mockClear();
  });

  it('renders nothing until a prompt is requested', () => {
    render(<RestaurantPromptHost />);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('marks the location only when the owner chooses to, then does not ask again', async () => {
    render(<RestaurantPromptHost />);
    await requestPrompt('loc-1');
    expect(await screen.findByText('Is this location a restaurant?')).toBeTruthy();
    expect(screen.getByText(/You added a cooked dish to Chez Mama/)).toBeTruthy();
    expect(mockPatch).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Mark as restaurant' }));
    await waitFor(() =>
      expect(mockPatch).toHaveBeenCalledWith('/business-items/locations/loc-1', { is_restaurant: true })
    );
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(restaurantPromptSeen('loc-1')).toBe(true);
  });

  it('changes nothing on "Not now" and remembers the answer', async () => {
    render(<RestaurantPromptHost />);
    await requestPrompt('loc-2');
    fireEvent.click(await screen.findByRole('button', { name: 'Not now' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(mockPatch).not.toHaveBeenCalled();
    expect(restaurantPromptSeen('loc-2')).toBe(true);
  });
});
