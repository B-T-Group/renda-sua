import type {
  AssistantCard,
  AssistantListMeta,
  AssistantToolResult,
  AssistantUserAccountType,
  AssistantUserCardDetails,
} from './assistant.types';

export const ADMIN_USER_LIST_TOOL = 'list_admin_users';

export const DEFAULT_USER_PAGE_SIZE = 5;
export const MAX_USER_PAGE_SIZE = 6;

export type AdminUserRow = {
  id: string;
  first_name: string | null;
  last_name: string | null;
  email: string | null;
  phone_number: string | null;
  created_at: string;
  user_type_id: string | null;
  client?: { id: string } | null;
  agent?: { id: string; is_verified?: boolean | null } | null;
  business?: { id: string; is_verified?: boolean | null } | null;
};

export type AdminUserListParams = {
  query: string;
  page: number;
  limit: number;
  accountType?: AssistantUserAccountType;
};

export function parseAdminUserListInput(
  input: Record<string, unknown>
): AdminUserListParams {
  const query = str(input.query) || str(input.search) || '';
  const page = Math.max(1, int(input.page, 1));
  const limit = clamp(
    int(input.limit, DEFAULT_USER_PAGE_SIZE),
    1,
    MAX_USER_PAGE_SIZE
  );
  const accountType = parseAccountType(input.account_type ?? input.user_type);
  return { query, page, limit, accountType };
}

export function buildAdminUsersWhere(
  params: AdminUserListParams
): Record<string, unknown> {
  const clauses: Record<string, unknown>[] = [];
  if (params.query) clauses.push(identitySearchOr(params.query));
  const typeClause = accountTypeWhere(params.accountType);
  if (typeClause) clauses.push(typeClause);
  if (clauses.length === 0) return {};
  if (clauses.length === 1) return clauses[0];
  return { _and: clauses };
}

/** Match email/phone/name fields; multi-word queries also try first+last. */
function identitySearchOr(query: string): Record<string, unknown> {
  const pattern = `%${escapeIlike(query)}%`;
  const or: Record<string, unknown>[] = [
    { email: { _ilike: pattern } },
    { first_name: { _ilike: pattern } },
    { last_name: { _ilike: pattern } },
    { phone_number: { _ilike: pattern } },
  ];
  const parts = query.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    or.push({
      _and: [
        { first_name: { _ilike: `%${escapeIlike(parts[0])}%` } },
        { last_name: { _ilike: `%${escapeIlike(parts.slice(1).join(' '))}%` } },
      ],
    });
  }
  return { _or: or };
}

export const LIST_ADMIN_USERS_QUERY = `
  query ListAdminUsers($where: users_bool_exp!, $limit: Int!, $offset: Int!) {
    users(
      where: $where
      limit: $limit
      offset: $offset
      order_by: { created_at: desc }
    ) {
      id
      first_name
      last_name
      email
      phone_number
      created_at
      user_type_id
      client { id }
      agent { id is_verified }
      business { id is_verified }
    }
    users_aggregate(where: $where) {
      aggregate { count }
    }
  }
`;

export function formatAdminUserListResult(args: {
  rows: AdminUserRow[];
  total: number;
  page: number;
  limit: number;
  query: string;
}): AssistantToolResult {
  const { rows, total, page, limit, query } = args;
  const hasMore = page * limit < total;
  const listMeta: AssistantListMeta = { total, page, limit, hasMore };
  const users = rows.map(serializeUser);
  const cards = rows.map(toUserCard);
  return {
    content: JSON.stringify({
      query: query || null,
      page,
      limit,
      total,
      hasMore,
      nextPage: hasMore ? page + 1 : null,
      hint: paginationHint(rows.length, total, page, hasMore),
      users,
    }),
    cards,
    listMeta,
  };
}

function paginationHint(
  shown: number,
  total: number,
  page: number,
  hasMore: boolean
): string {
  const pageNote = page > 1 ? ` (page ${page})` : '';
  const base = `Showing ${shown} of ${total}${pageNote}.`;
  if (!hasMore) return base;
  return `${base} Ask for page ${page + 1} or a higher limit (max ${MAX_USER_PAGE_SIZE}) to see more.`;
}

function toUserCard(row: AdminUserRow): AssistantCard {
  const accountType = resolveAccountType(row);
  const details: AssistantUserCardDetails = {
    email: row.email,
    phone: row.phone_number,
    accountType,
    verified: isVerified(row, accountType),
  };
  return {
    kind: 'user',
    id: row.id,
    title: displayName(row),
    href: documentsHref(accountType, row.id),
    user: details,
  };
}

function serializeUser(row: AdminUserRow) {
  const accountType = resolveAccountType(row);
  return {
    id: row.id,
    firstName: row.first_name,
    lastName: row.last_name,
    email: row.email,
    phone: row.phone_number,
    accountType,
    verified: isVerified(row, accountType),
    createdAt: row.created_at,
    href: documentsHref(accountType, row.id),
  };
}

function documentsHref(
  accountType: AssistantUserAccountType,
  userId: string
): string {
  const segment = accountType === 'business' ? 'businesses' : `${accountType}s`;
  return `/admin/${segment}/${userId}/documents`;
}

export function resolveAccountType(row: AdminUserRow): AssistantUserAccountType {
  const preferred = normalizeType(row.user_type_id);
  if (preferred === 'client' && row.client?.id) return 'client';
  if (preferred === 'agent' && row.agent?.id) return 'agent';
  if (preferred === 'business' && row.business?.id) return 'business';
  if (row.client?.id) return 'client';
  if (row.agent?.id) return 'agent';
  if (row.business?.id) return 'business';
  return preferred || 'client';
}

function isVerified(
  row: AdminUserRow,
  accountType: AssistantUserAccountType
): boolean {
  if (accountType === 'agent') return !!row.agent?.is_verified;
  if (accountType === 'business') return !!row.business?.is_verified;
  return false;
}

function displayName(row: AdminUserRow): string {
  const name = [row.first_name, row.last_name].filter(Boolean).join(' ').trim();
  return name || row.email || row.phone_number || row.id;
}

function accountTypeWhere(
  accountType?: AssistantUserAccountType
): Record<string, unknown> | null {
  if (!accountType) return null;
  if (accountType === 'client') return { client: {} };
  if (accountType === 'agent') return { agent: {} };
  return { business: {} };
}

function parseAccountType(value: unknown): AssistantUserAccountType | undefined {
  const raw = str(value)?.toLowerCase();
  if (raw === 'client' || raw === 'agent' || raw === 'business') return raw;
  if (raw === 'merchant' || raw === 'seller' || raw === 'store') return 'business';
  return undefined;
}

function normalizeType(value: string | null): AssistantUserAccountType | null {
  const raw = (value || '').toLowerCase();
  if (raw === 'client' || raw === 'agent' || raw === 'business') return raw;
  return null;
}

function escapeIlike(value: string): string {
  return value.replace(/[%_]/g, '\\$&');
}

function str(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function int(value: unknown, fallback: number): number {
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) ? Math.trunc(n) : fallback;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
