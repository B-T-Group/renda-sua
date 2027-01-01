jest.mock('@/components/common/AppButton', () => {
  const { Pressable, Text } = jest.requireActual('react-native');
  return {
    AppButton: ({
      label,
      onPress,
      accessibilityLabel,
    }: {
      label: string;
      onPress?: () => void;
      accessibilityLabel?: string;
    }) => (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        onPress={onPress}
      >
        <Text>{label}</Text>
      </Pressable>
    ),
  };
});

import React from 'react';
import { Linking } from 'react-native';
import { cleanup, fireEvent, render } from '@testing-library/react-native';
import { PaperProvider } from 'react-native-paper';
jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    i18n: { language: 'en' },
    t: (k: string, d?: any) =>
      typeof d === 'string'
        ? d
        : d?.defaultValue
        ? Object.entries(d).reduce(
            (acc: string, [key, value]) =>
              acc.split('{{' + key + '}}').join(String(value)),
            d.defaultValue
          )
        : k,
  }),
}));
import { paperTheme } from '@/theme/paperTheme';
import { ThemeProvider } from '../../../contexts/ThemeContext';
import type { Order } from '../../../types/agent';
import { ClientOrderJourneyCard } from '../../client/ClientOrderJourneyCard';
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
): Order {
  const c = { ...agent, ...card };
  return {
    id: 'o1',
    current_status: 'assigned_to_agent',
    fulfillment_method: 'delivery',
    assigned_agent_id: c.agent_id,
    assigned_agent: { id: c.agent_id, user: { first_name: 'Amina' } },
    agent_card: c,
    ...over,
  } as unknown as Order;
}

function tree(node: React.ReactElement) {
  return (
    <ThemeProvider>
      <PaperProvider theme={paperTheme}>{node}</PaperProvider>
    </ThemeProvider>
  );
}

afterEach(async () => {
  await cleanup();
});

beforeEach(async () => {
  jest.clearAllMocks();
});

describe.each(['client', 'business'] as const)(
  '%s assigned agent card',
  (viewer) => {
    it('shows the agent and opens call and order messages', async () => {
      const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
      const onMessage = jest.fn();
      const screen = await render(
        tree(
          <AssignedAgentCard
            order={order()}
            viewer={viewer}
            onMessage={onMessage}
          />
        )
      );
      expect(screen.getByText('Amina Ngo')).toBeTruthy();
      expect(screen.getByText('Verified')).toBeTruthy();
      expect(screen.getByText('4.8 (8)')).toBeTruthy();
      expect(screen.getByTestId('assigned-agent-photo')).toBeTruthy();
      await fireEvent.press(screen.getByText('Call'));
      expect(open).toHaveBeenCalledWith('tel:+237670000001');
      await fireEvent.press(screen.getByText('Message'));
      expect(onMessage).toHaveBeenCalledTimes(1);
    });

    it('uses the default avatar and hides Call when there is no phone', async () => {
      const screen = await render(
        tree(
          <AssignedAgentCard
            order={order({
              profile_picture_url: null,
              phone_number: null,
              rating: null,
              is_verified: false,
            })}
            viewer={viewer}
            onMessage={jest.fn()}
          />
        )
      );
      expect(
        screen.getByTestId('assigned-agent-default-avatar', {
          includeHiddenElements: true,
        })
      ).toBeTruthy();
      expect(screen.queryByText('Call')).toBeNull();
      expect(screen.queryByText('Verified')).toBeNull();
      expect(screen.getByText('Message')).toBeTruthy();
    });
  }
);

it('replaces the client journey hero with one agent card and follows reassignment', async () => {
  const onMessage = jest.fn();
  const screen = await render(
    tree(
      <ClientOrderJourneyCard
        order={order()}
        variant="full"
        onMessageAgent={onMessage}
      />
    )
  );
  expect(screen.getAllByTestId('assigned-agent-card')).toHaveLength(1);
  expect(screen.getAllByText('Agent on the way to the store')).toHaveLength(1);

  const next = order(
    { agent_id: 'a2', display_name: 'Paul Mbarga', profile_picture_url: null },
    { assigned_agent: { id: 'a2', user: { first_name: 'Paul' } } }
  );
  await screen.rerender(
    tree(
      <ClientOrderJourneyCard
        order={next}
        variant="full"
        onMessageAgent={onMessage}
      />
    )
  );
  expect(screen.getByText('Paul Mbarga')).toBeTruthy();
  expect(screen.queryByText('Amina Ngo')).toBeNull();

  const done = order(
    {},
    {
      current_status: 'complete',
      assigned_agent: { id: 'a1', user: null },
      agent_card: null,
    }
  );
  await screen.rerender(
    tree(
      <ClientOrderJourneyCard
        order={done}
        variant="full"
        onMessageAgent={onMessage}
      />
    )
  );
  expect(screen.queryByTestId('assigned-agent-card')).toBeNull();
});

it('falls back to the default avatar if the photo fails', async () => {
  const screen = await render(
    tree(
      <AssignedAgentCard
        order={order()}
        viewer="client"
        onMessage={jest.fn()}
      />
    )
  );
  await fireEvent(screen.getByTestId('assigned-agent-photo'), 'error');
  expect(screen.queryByTestId('assigned-agent-photo')).toBeNull();
  expect(
    screen.getByTestId('assigned-agent-default-avatar', {
      includeHiddenElements: true,
    })
  ).toBeTruthy();
});
