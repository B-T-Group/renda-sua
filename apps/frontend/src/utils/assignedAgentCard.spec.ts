import {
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

  it('hides a stale card after reassignment or when the order is no longer an active delivery', () => {
    expect(
      visibleAgentCard({ ...order, assigned_agent_id: 'a2' })
    ).toBeNull();
    expect(
      visibleAgentCard({ ...order, current_status: 'complete' })
    ).toBeNull();
    expect(
      visibleAgentCard({ ...order, fulfillment_method: 'pickup' })
    ).toBeNull();
    expect(visibleAgentCard({ ...order, agent_card: null })).toBeNull();
  });
});
