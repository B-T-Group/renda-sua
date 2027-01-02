import { readFileSync } from 'fs';
import { join } from 'path';
import { load } from 'js-yaml';

const DIR = join(
  __dirname,
  '../../../hasura/metadata/databases/Rendasua/tables'
);

type Permission = {
  columns: string[];
  filter: unknown;
  computed_fields?: string[];
};
type Table = {
  select_permissions?: Array<{ role: string; permission: Permission }>;
  insert_permissions?: unknown[];
  update_permissions?: unknown[];
  delete_permissions?: unknown[];
};

function table(name: string): Table {
  return load(
    readFileSync(join(DIR, 'public_' + name + '.yaml'), 'utf8')
  ) as Table;
}

function permission(name: string, role: string): Permission {
  const found = table(name).select_permissions?.find((p) => p.role === role);
  if (!found) throw new Error('Missing ' + role + ' permission on ' + name);
  return found.permission;
}

describe('negotiation Hasura permissions', () => {
  it.each([
    [
      'item_price_offers',
      ['listed_unit_price', 'current_amount'],
      ['merchant_listed_unit_price', 'merchant_amount'],
    ],
    [
      'item_negotiated_prices',
      ['agreed_unit_price'],
      ['merchant_agreed_unit_price'],
    ],
    ['item_conversation_messages', ['body', 'metadata'], ['message_type']],
    ['item_conversations', ['last_message_preview'], ['status']],
  ])(
    'hides buyer-basis negotiation data from business on %s',
    (name, hidden, visible) => {
      const business = permission(name, 'business');
      for (const column of hidden)
        expect(business.columns).not.toContain(column);
      expect(business.columns).toEqual(expect.arrayContaining(visible));
      expect(business.computed_fields ?? []).toEqual([]);

      for (const role of ['client', 'user']) {
        const p = permission(name, role);
        expect(p.columns).toEqual(expect.arrayContaining(hidden));
        expect(p.filter).toEqual(business.filter);
      }
    }
  );

  it.each([
    'item_price_offers',
    'item_negotiated_prices',
    'item_conversation_messages',
    'item_conversations',
  ])('allows no direct writes or unexpected roles on %s', (name) => {
    const t = table(name);
    expect((t.select_permissions ?? []).map((p) => p.role).sort()).toEqual([
      'business',
      'client',
      'user',
    ]);
    expect(t.insert_permissions ?? []).toEqual([]);
    expect(t.update_permissions ?? []).toEqual([]);
    expect(t.delete_permissions ?? []).toEqual([]);
  });
});
