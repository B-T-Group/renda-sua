export interface OrderAgentCard {
  agent_id: string;
  display_name: string | null;
  profile_picture_url: string | null;
  is_verified: boolean;
  rating: { average: number; count: number } | null;
  phone_number: string | null;
}

export interface AgentCardOrder {
  current_status?: string | null;
  fulfillment_method?: string | null;
  assigned_agent_id?: string | null;
  agent_arrived_pickup_at?: string | null;
  agent_card?: OrderAgentCard | null;
}

const ACTIVE = [
  'assigned_to_agent',
  'picked_up',
  'in_transit',
  'out_for_delivery',
];

/** Only the server-provided card is shown, and only for the current active agent. */
export function visibleAgentCard(
  order: AgentCardOrder | null | undefined
): OrderAgentCard | null {
  const card = order?.agent_card;
  if (!order || !card) return null;
  if (!order.assigned_agent_id || card.agent_id !== order.assigned_agent_id)
    return null;
  if (!ACTIVE.includes(order.current_status ?? '')) return null;
  if (order.fulfillment_method && order.fulfillment_method !== 'delivery')
    return null;
  return card;
}

export function agentCallUrl(phone?: string | null): string | null {
  const raw = phone?.trim();
  if (!raw) return null;
  const digits = raw.replace(/[^0-9]/g, '');
  if (digits.length < 3) return null;
  return 'tel:' + (raw.startsWith('+') ? '+' : '') + digits;
}

export function agentCardStatus(
  order: AgentCardOrder,
  viewer: 'client' | 'business'
): { key: string; fallback: string } {
  const s = order.current_status;
  const k = (name: string, fallback: string) => ({
    key: 'assignedAgentCard.status.' + name,
    fallback,
  });
  if (s === 'assigned_to_agent') {
    if (order.agent_arrived_pickup_at) {
      return k('atStore', 'At the store collecting the order');
    }
    return k('toStore', 'On the way to the store');
  }
  if (s === 'picked_up' || s === 'in_transit') {
    return viewer === 'business'
      ? k('businessInTransit', 'Picked up the order and delivering it')
      : k('inTransit', 'Picked up your order and on the way to you');
  }
  return viewer === 'business'
    ? k('businessArriving', 'Out for delivery')
    : k('arriving', 'Out for delivery and arriving soon');
}

export function formatAgentRating(
  value: number,
  language?: string | null
): string {
  try {
    return new Intl.NumberFormat(
      language?.startsWith('fr') ? 'fr-FR' : 'en-US',
      {
        minimumFractionDigits: 1,
        maximumFractionDigits: 1,
      }
    ).format(value);
  } catch {
    return value.toFixed(1);
  }
}
