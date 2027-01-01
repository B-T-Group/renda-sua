/**
 * The client and the selling business may see the current delivery agent's
 * name, photo and phone only while that agent is delivering their order.
 */
export const AGENT_CONTACT_STATUSES: readonly string[] = [
  'assigned_to_agent',
  'picked_up',
  'in_transit',
  'out_for_delivery',
];

export interface AgentCard {
  agent_id: string;
  display_name: string | null;
  profile_picture_url: string | null;
  is_verified: boolean;
  rating: { average: number; count: number } | null;
  phone_number: string | null;
}

export interface AgentRatingAggregate {
  average_rating?: number | string | null;
  total_ratings?: number | string | null;
}

export interface AgentViewer {
  persona: 'client' | 'business';
  userId?: string | null;
  businessId?: string | null;
}

type AnyOrder = Record<string, any>;

const clean = (v: unknown): string | null =>
  typeof v === 'string' && v.trim() ? v.trim() : null;

/** Keep only dialable characters so the value is safe to put in a tel: link. */
export function dialablePhone(v: unknown): string | null {
  const raw = clean(v);
  if (!raw) return null;
  const digits = raw.replace(/[^0-9]/g, '');
  if (digits.length < 3) return null;
  return (raw.startsWith('+') ? '+' : '') + digits;
}

export function isActiveAgentOrder(order: AnyOrder): boolean {
  return (
    !!order?.assigned_agent_id &&
    AGENT_CONTACT_STATUSES.includes(order.current_status) &&
    (!order.fulfillment_method || order.fulfillment_method === 'delivery') &&
    !order.cancelled_at &&
    !order.completed_at
  );
}

function viewerOwnsOrder(order: AnyOrder, viewer: AgentViewer): boolean {
  if (viewer.persona === 'client') {
    if (!viewer.userId) return false;
    if (order.client?.user_id) return order.client.user_id === viewer.userId;
    return !!order.client?.user?.id && order.client.user.id === viewer.userId;
  }
  return !!viewer.businessId && order.business_id === viewer.businessId;
}

export function canViewAssignedAgent(
  order: AnyOrder,
  viewer: AgentViewer
): boolean {
  if (!order || !isActiveAgentOrder(order) || !viewerOwnsOrder(order, viewer)) {
    return false;
  }
  const agent = order.assigned_agent;
  if (!agent?.user) return false;
  return !agent.id || agent.id === order.assigned_agent_id;
}

function sanitizeHistory(
  order: AnyOrder,
  visible: boolean
): AnyOrder['order_status_history'] {
  const history = order.order_status_history;
  if (!Array.isArray(history)) return history;
  const current = order.assigned_agent;
  return history.map((row: AnyOrder) => {
    const actor = row?.changed_by_user;
    if (!actor) return row;
    const actorId = actor.id ?? row.changed_by_user_id ?? null;
    const currentAgentUserId = current?.user_id ?? current?.user?.id ?? null;
    const isAgentActor =
      row.changed_by_type === 'agent' ||
      (!!actor.agent &&
        ((!!actorId && actorId === currentAgentUserId) ||
          (!row.changed_by_type && !!actor.agent)));
    if (!isAgentActor) {
      // A buyer or merchant may also have an agent profile; never send that
      // profile's details through the history.
      if (actor.agent) {
        const { agent: _agent, ...rest } = actor;
        return { ...row, changed_by_user: rest };
      }
      return row;
    }
    const isCurrent =
      visible &&
      ((!!actorId && actorId === currentAgentUserId) ||
        (!!actor.agent?.id && actor.agent.id === order.assigned_agent_id));
    if (!isCurrent) {
      // The timeline falls back to the actor type ("Agent").
      const { changed_by_user_id: _id, ...rest } = row;
      return { ...rest, changed_by_user: null };
    }
    const first = actor.agent?.user?.first_name ?? actor.first_name ?? null;
    const last = actor.agent?.user?.last_name ?? actor.last_name ?? null;
    return {
      ...row,
      changed_by_user: {
        ...('id' in actor ? { id: actor.id } : {}),
        first_name: first,
        last_name: last,
        ...(actor.agent
          ? {
              agent: {
                ...('id' in actor.agent ? { id: actor.agent.id } : {}),
                user: { first_name: first, last_name: last },
              },
            }
          : {}),
      },
    };
  });
}

/**
 * Returns a copy of an order with the agent's personal data limited to what
 * this viewer may see. Email and any other agent fields are never returned.
 */
export function withPrivateAssignedAgent<T extends AnyOrder>(
  order: T,
  viewer: AgentViewer,
  options: {
    includeCard?: boolean;
    rating?: AgentRatingAggregate | null;
    clientHistory?: boolean;
  } = {}
): T {
  if (!order) return order;
  const visible = canViewAssignedAgent(order, viewer);
  const out: AnyOrder = { ...order };
  delete out.agent_card;

  if (order.assigned_agent) {
    const agent = order.assigned_agent;
    const base: AnyOrder = {};
    if ('id' in agent) base.id = agent.id;
    if ('user_id' in agent) base.user_id = agent.user_id;
    if (visible) {
      const u = agent.user;
      const user: AnyOrder = {};
      for (const key of [
        'id',
        'first_name',
        'last_name',
        'profile_picture_url',
      ]) {
        if (key in u) user[key] = u[key];
      }
      if ('phone_number' in u)
        user.phone_number = dialablePhone(u.phone_number);
      out.assigned_agent = {
        ...base,
        ...('is_verified' in agent
          ? { is_verified: agent.is_verified === true }
          : {}),
        user,
      };
      if (options.includeCard) {
        const first = clean(u.first_name);
        const last = clean(u.last_name);
        const count = Number(options.rating?.total_ratings ?? 0);
        const average = Number(options.rating?.average_rating ?? 0);
        const photo = clean(u.profile_picture_url);
        const card: AgentCard = {
          agent_id: order.assigned_agent_id,
          display_name: [first, last].filter(Boolean).join(' ') || null,
          profile_picture_url:
            photo && /^https?:\/\//i.test(photo) ? photo : null,
          is_verified: agent.is_verified === true,
          rating:
            count > 0 && Number.isFinite(average) && average > 0
              ? { average: Math.round(average * 10) / 10, count }
              : null,
          phone_number: dialablePhone(u.phone_number),
        };
        out.agent_card = card;
      }
    } else {
      out.assigned_agent =
        agent.id || agent.user_id ? { ...base, user: null } : null;
    }
  }

  if (
    Array.isArray(order.order_status_history) &&
    !options.clientHistory &&
    viewer.persona === 'business'
  ) {
    out.order_status_history = sanitizeHistory(order, visible);
  }
  return out as T;
}
