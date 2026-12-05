/**
 * Unified agent Orders screen: one list for active, available and past orders.
 * Pure helpers so the filter, search and sections stay testable.
 */

export type AgentOrdersFilter = 'all' | 'active' | 'available' | 'completed';

export const AGENT_ORDERS_FILTERS: readonly AgentOrdersFilter[] = [
  'all',
  'active',
  'available',
  'completed',
] as const;

export function normalizeAgentOrdersFilter(value: unknown): AgentOrdersFilter {
  return AGENT_ORDERS_FILTERS.includes(value as AgentOrdersFilter)
    ? (value as AgentOrdersFilter)
    : 'all';
}

type AddressLike = {
  address_line_1?: string | null;
  address_line_2?: string | null;
  city?: string | null;
  state?: string | null;
  neighborhood?: string | null;
} | null;

export type SearchableAgentOrder = {
  id: string;
  order_number?: string | null;
  business?: { name?: string | null } | null;
  business_location?: { name?: string | null; address?: AddressLike } | null;
  delivery_address?: AddressLike;
  client?: { user?: { first_name?: string | null; last_name?: string | null } | null } | null;
};

function addressText(addr: AddressLike | undefined): string {
  if (!addr) return '';
  return [addr.address_line_1, addr.address_line_2, addr.neighborhood, addr.city, addr.state]
    .filter(Boolean)
    .join(' ');
}

function fold(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

/** Order number (with or without #), business, pickup or drop-off address, client name. */
export function matchesAgentOrderSearch(order: SearchableAgentOrder, query: string): boolean {
  const q = fold(query.trim().replace(/^#/, ''));
  if (!q) return true;
  const haystack = fold(
    [
      order.order_number ?? '',
      order.business?.name ?? '',
      order.business_location?.name ?? '',
      addressText(order.business_location?.address),
      addressText(order.delivery_address),
      order.client?.user?.first_name ?? '',
      order.client?.user?.last_name ?? '',
    ].join(' ')
  );
  return haystack.includes(q);
}

export type AgentOrdersHubInput<T extends SearchableAgentOrder> = {
  active: T[];
  available: T[];
  completed: T[];
  cancelled: T[];
  filter: AgentOrdersFilter;
  query: string;
  /** Prospecting-only agents keep their own orders but don't see claimable ones. */
  showAvailable: boolean;
};

export type AgentOrdersHubSections<T> = {
  active: T[];
  available: T[];
  completed: T[];
  cancelled: T[];
};

export function buildAgentOrdersHubSections<T extends SearchableAgentOrder>(
  input: AgentOrdersHubInput<T>
): AgentOrdersHubSections<T> {
  const match = (list: T[]) => list.filter((o) => matchesAgentOrderSearch(o, input.query));
  const { filter } = input;
  const activeIds = new Set(input.active.map((o) => o.id));
  return {
    active: filter === 'all' || filter === 'active' ? match(input.active) : [],
    available:
      input.showAvailable && (filter === 'all' || filter === 'available')
        ? match(input.available.filter((o) => !activeIds.has(o.id)))
        : [],
    completed: filter === 'all' || filter === 'completed' ? match(input.completed) : [],
    cancelled: filter === 'all' || filter === 'completed' ? match(input.cancelled) : [],
  };
}

export function agentOrdersHubIsEmpty<T>(sections: AgentOrdersHubSections<T>): boolean {
  return (
    sections.active.length === 0 &&
    sections.available.length === 0 &&
    sections.completed.length === 0 &&
    sections.cancelled.length === 0
  );
}
