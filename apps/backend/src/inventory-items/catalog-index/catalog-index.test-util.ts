import { readFileSync } from 'fs';
import { join } from 'path';
import { randomUUID } from 'crypto';
import { Client } from 'pg';

/** Test-only: minimal source schema plus the committed catalog migrations. */
const MIGRATIONS = join(__dirname, '../../../../hasura/migrations/Rendasua');
export const CATALOG_MIGRATIONS = [
  '20261229060000_catalog_listings_read_model',
  '20261229070000_catalog_page_function',
  '20261229080000_catalog_parity_inputs',
  '20261229140000_catalog_store_diversity',
  '20261229150000_catalog_photo_quality',
  '20261229160000_catalog_photo_scorer_version',
  '20261229170000_catalog_city_area',
  '20261229190000_catalog_classic_sorts',
  '20261229234500_catalog_recommended_city_boost_4',
  '20261230030000_photo_quality_upload_checks',
];
export const migrationSql = (name: string, dir: 'up' | 'down' = 'up') =>
  readFileSync(join(MIGRATIONS, name, `${dir}.sql`), 'utf8');

export const catalogPgEnabled = () =>
  process.env.CATALOG_INDEX_PG === '1' &&
  ['127.0.0.1', 'localhost'].includes((process.env.PGHOST ?? '').trim());

const SCHEMA = `
CREATE TYPE item_moderation_status AS ENUM ('pending', 'approved', 'rejected');
CREATE TYPE order_status AS ENUM ('pending', 'complete', 'cancelled');
CREATE TABLE addresses (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), city varchar NOT NULL DEFAULT 'Douala',
  state varchar NOT NULL DEFAULT 'Littoral', country varchar NOT NULL DEFAULT 'CM', latitude numeric, longitude numeric, instructions text);
CREATE TABLE businesses (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL DEFAULT 'Biz',
  lifecycle_status text NOT NULL DEFAULT 'active', is_storefront_visible boolean NOT NULL DEFAULT true,
  reliability_tier text NOT NULL DEFAULT 'ok', accepting_orders boolean NOT NULL DEFAULT true, paused_until timestamptz, orders_accepted_count int DEFAULT 0,
  can_accept_orders boolean GENERATED ALWAYS AS (lifecycle_status = 'active') STORED);
CREATE TABLE business_locations (id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES businesses ON DELETE CASCADE, name text NOT NULL DEFAULT 'Loc',
  address_id uuid NOT NULL REFERENCES addresses, is_active boolean DEFAULT true,
  accepting_orders boolean NOT NULL DEFAULT true, paused_until timestamptz);
CREATE TABLE item_categories (id serial PRIMARY KEY, name text NOT NULL);
CREATE TABLE item_sub_categories (id serial PRIMARY KEY, item_category_id int NOT NULL REFERENCES item_categories, name text NOT NULL);
CREATE TABLE brands (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL);
CREATE TABLE collections (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), slug text NOT NULL UNIQUE);
CREATE TABLE items (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text DEFAULT 'Item', item_sub_category_id int NOT NULL,
  currency text NOT NULL DEFAULT 'XAF', max_delivery_distance int, brand_id uuid REFERENCES brands ON DELETE SET NULL,
  moderation_status item_moderation_status NOT NULL DEFAULT 'approved', export_available boolean NOT NULL DEFAULT false,
  is_cooked_food boolean NOT NULL DEFAULT false, is_active boolean DEFAULT true, status text NOT NULL DEFAULT 'active');
CREATE TYPE image_type_enum AS ENUM ('main', 'detail', 'gallery', 'angle');
CREATE TABLE item_images (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), item_id uuid, image_url text NOT NULL DEFAULT 'https://x/a.jpg',
  image_type image_type_enum DEFAULT 'gallery', display_order int DEFAULT 0, alt_text text, updated_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE item_variants (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), item_id uuid NOT NULL, is_active boolean NOT NULL DEFAULT true, quantity int NOT NULL DEFAULT 1);
CREATE TABLE business_inventory (id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_location_id uuid NOT NULL REFERENCES business_locations ON DELETE CASCADE, item_id uuid NOT NULL REFERENCES items,
  quantity int NOT NULL DEFAULT 5, reserved_quantity int NOT NULL DEFAULT 0, is_active boolean DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(), promotion jsonb, item_variant_id uuid, buyer_price numeric DEFAULT 1000, selling_price numeric DEFAULT 1000, reorder_point int);
CREATE TABLE item_collections (item_id uuid NOT NULL, collection_id uuid NOT NULL, PRIMARY KEY (item_id, collection_id));
CREATE TABLE item_deals (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), inventory_item_id uuid NOT NULL,
  discount_type text NOT NULL DEFAULT 'percentage', discount_value numeric NOT NULL DEFAULT 10,
  start_at timestamptz NOT NULL, end_at timestamptz NOT NULL, is_active boolean NOT NULL DEFAULT true);
CREATE TABLE item_view_events (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), inventory_item_id uuid NOT NULL,
  viewer_id text NOT NULL DEFAULT gen_random_uuid()::text, last_viewed_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE rating_aggregates (entity_type varchar NOT NULL DEFAULT 'item', entity_id uuid NOT NULL,
  total_ratings int NOT NULL, average_rating numeric NOT NULL, updated_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (entity_type, entity_id));
CREATE TABLE orders (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), business_location_id uuid NOT NULL,
  current_status order_status NOT NULL DEFAULT 'complete', created_at timestamptz DEFAULT now());
CREATE TABLE order_items (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), order_id uuid NOT NULL, item_id uuid NOT NULL);
`;

export class CatalogFixture {
  private admin!: Client;
  db!: Client;
  private name = `rs_catalog_qa_${randomUUID().replace(/-/g, '')}`;

  async start() {
    this.admin = new Client({ database: process.env.PGDATABASE ?? 'postgres' });
    await this.admin.connect();
    await this.admin.query(`CREATE DATABASE ${this.name} TEMPLATE template0`);
    this.db = new Client({ database: this.name });
    await this.db.connect();
    await this.db.query(SCHEMA);
    for (const m of CATALOG_MIGRATIONS) await this.db.query(migrationSql(m));
  }

  async stop() {
    await this.db?.end();
    if (this.admin) {
      await this.admin.query(`DROP DATABASE IF EXISTS ${this.name}`);
      await this.admin.end();
    }
  }

  async rows<T = any>(sql: string, params: unknown[] = []): Promise<T[]> {
    return (await this.db.query(sql, params)).rows;
  }

  async insert(table: string, values: Record<string, unknown> = {}): Promise<any> {
    const keys = Object.keys(values);
    const tail = keys.length
      ? `(${keys.join(',')}) VALUES (${keys.map((_, i) => `$${i + 1}`).join(',')})`
      : 'DEFAULT VALUES';
    return (await this.rows(`INSERT INTO ${table} ${tail} RETURNING *`, Object.values(values)))[0];
  }

  async store(opts: { country?: string; state?: string; city?: string; lat?: number; lng?: number; tier?: string; business?: string } = {}) {
    const address = await this.insert('addresses', {
      country: opts.country ?? 'CM', state: opts.state ?? 'Littoral', city: opts.city ?? 'Douala',
      latitude: opts.lat ?? null, longitude: opts.lng ?? null,
    });
    const business = opts.business ?? (await this.insert('businesses', { reliability_tier: opts.tier ?? 'ok' })).id;
    const loc = await this.insert('business_locations', { business_id: business, address_id: address.id });
    return { location: loc.id as string, business: business as string, address: address.id as string };
  }

  async category(name = 'Electronics'): Promise<number> {
    const c = await this.insert('item_categories', { name });
    return (await this.insert('item_sub_categories', { item_category_id: c.id, name: `${name} sub` })).id;
  }

  async listing(location: string, sub: number, item: Record<string, unknown> = {}, inv: Record<string, unknown> = {}) {
    const itemId = (inv.item_id as string) ?? (await this.insert('items', { item_sub_category_id: sub, ...item })).id;
    const row = await this.insert('business_inventory', { business_location_id: location, item_id: itemId, ...inv });
    return { id: row.id as string, item: itemId as string };
  }

  async views(id: string, n: number, daysAgo = 0) {
    await this.rows(
      `INSERT INTO item_view_events (inventory_item_id, last_viewed_at) SELECT $1, now() - make_interval(days => $3) FROM generate_series(1, $2)`,
      [id, n, daysAgo]
    );
  }

  async tick(batch = 300) {
    return (await this.rows('SELECT result FROM catalog_sync_tick($1)', [batch]))[0].result;
  }

  async sync() {
    for (let i = 0; i < 500; i++) {
      const r = await this.tick();
      if (!r.sweeping && r.queue === 0) {
        await this.rows('SELECT catalog_refresh_stats()');
        if ((await this.tick()).changed === 0) return;
      }
    }
    throw new Error('catalog sync did not settle');
  }

  async get(id: string) {
    return (await this.rows('SELECT * FROM catalog_listings WHERE id = $1', [id]))[0];
  }
}
