import { describe, expect, it } from 'vitest';
import en from '../i18n/locales/en.json';
import fr from '../i18n/locales/fr.json';
import {
  agentCallUrl,
  agentCardStatus,
  type AgentCardOrder,
  visibleAgentCard,
} from './assignedAgentCard';

const card = {
  agent_id: 'a1',
  display_name: 'Amina Ngo',
  profile_picture_url: null,
  is_verified: true,
  rating: { average: 4.8, count: 8 },
  phone_number: '+237670000001',
};
const order: AgentCardOrder = {
  current_status: 'assigned_to_agent',
  fulfillment_method: 'delivery',
  assigned_agent_id: 'a1',
  agent_card: card,
};

describe('assigned agent card', () => {
  it.each(['assigned_to_agent', 'picked_up', 'in_transit', 'out_for_delivery'])(
    'shows the current agent while %s',
    (status) => {
      expect(visibleAgentCard({ ...order, current_status: status })).toEqual(
        card
      );
    }
  );

  it.each([
    'pending',
    'confirmed',
    'preparing',
    'ready_for_pickup',
    'delivered',
    'awaiting_client_confirmation',
    'complete',
    'cancelled',
    'failed',
    'refunded',
  ])('hides the card when %s', (status) => {
    expect(visibleAgentCard({ ...order, current_status: status })).toBeNull();
  });

  it('hides a stale card after reassignment and without server data', () => {
    expect(visibleAgentCard({ ...order, assigned_agent_id: 'a2' })).toBeNull();
    expect(visibleAgentCard({ ...order, assigned_agent_id: null })).toBeNull();
    expect(visibleAgentCard({ ...order, agent_card: null })).toBeNull();
  });

  it('builds call links only for a usable phone number', () => {
    expect(agentCallUrl('+237 670 00 00 01')).toBe('tel:+237670000001');
    expect(agentCallUrl(null)).toBeNull();
    expect(agentCallUrl('  ')).toBeNull();
    expect(agentCallUrl('abc')).toBeNull();
  });

  it('describes the delivery for clients and businesses', () => {
    expect(agentCardStatus(order, 'client').fallback).toBe(
      'On the way to the store'
    );
    expect(
      agentCardStatus(
        { ...order, agent_arrived_pickup_at: '2027-01-01' },
        'business'
      ).fallback
    ).toBe('At the store collecting the order');
    expect(
      agentCardStatus({ ...order, current_status: 'picked_up' }, 'client').key
    ).toContain('inTransit');
  });

  it('has English and French copy', () => {
    expect(en.assignedAgentCard.call).toBe('Call');
    expect(fr.assignedAgentCard.call).toBe('Appeler');
    expect(Object.keys(fr.assignedAgentCard)).toEqual(
      Object.keys(en.assignedAgentCard)
    );
    expect(Object.keys(fr.assignedAgentCard.status)).toEqual(
      Object.keys(en.assignedAgentCard.status)
    );
  });
});
