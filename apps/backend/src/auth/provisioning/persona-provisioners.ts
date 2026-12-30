import type { PersonaId } from '../../users/persona.types';
import type { NormalizedSignupAddress } from './signup-address.normalize';

export interface PersonaInsertContext {
  personas: PersonaId[];
  vehicle_type_id?: string;
  agent_focus?: 'delivery' | 'commercial' | 'both';
  business_name?: string;
  main_interest?: 'sell_items' | 'rent_items' | 'both';
  /** True when the signup form sent main_interest explicitly (stamps main_interest_confirmed_at). */
  main_interest_confirmed?: boolean;
  /** Activities picked before signup (store, restaurant, rentals). */
  signup_activities?: string[];
  business_referral_agent_id?: string;
  business_referral_business_id?: string;
  business_referral_code_used?: string;
  agent_referral_agent_id?: string;
  agent_referral_business_id?: string;
  agent_referral_code_used?: string;
  client_referral_code_used?: string;
  client_referred_by_user_id?: string;
  /** Full store location — nested under business when present and not country-only. */
  storeAddress?: NormalizedSignupAddress;
}

export interface PersonaInsertFragment {
  varDecls: string[];
  vars: Record<string, unknown>;
  objectField: string;
  returnSel: string;
}

type PersonaFragmentBuilder = (
  ctx: PersonaInsertContext
) => PersonaInsertFragment | null;

function buildClientFragment(
  ctx: PersonaInsertContext
): PersonaInsertFragment | null {
  if (!ctx.personas.includes('client')) return null;
  if (!ctx.client_referred_by_user_id || !ctx.client_referral_code_used) {
    return {
      varDecls: [],
      vars: {},
      objectField: 'client: { data: {} }',
      returnSel: 'client { id user_id created_at updated_at }',
    };
  }
  return {
    varDecls: [
      '$client_referred_by_user_id: uuid!',
      '$client_referral_code_used: String!',
    ],
    vars: {
      client_referred_by_user_id: ctx.client_referred_by_user_id,
      client_referral_code_used: ctx.client_referral_code_used,
    },
    objectField:
      'client: { data: { referred_by_user_id: $client_referred_by_user_id, referral_code_used: $client_referral_code_used } }',
    returnSel: 'client { id user_id created_at updated_at }',
  };
}

function buildAgentFragment(
  ctx: PersonaInsertContext
): PersonaInsertFragment | null {
  if (!ctx.personas.includes('agent')) return null;

  const varDecls = [
    '$vehicle_type_id: vehicle_types_enum!',
    '$agent_focus: agent_focus_enum!',
  ];
  const vars: Record<string, unknown> = {
    vehicle_type_id: ctx.vehicle_type_id || 'other',
    agent_focus: ctx.agent_focus ?? 'both',
  };
  const agentDataFields = [
    'vehicle_type_id: $vehicle_type_id',
    'focus: $agent_focus',
  ];

  if (ctx.agent_focus) {
    // The signup form asked "How do you want to earn?"; don't ask again.
    varDecls.push('$agent_focus_confirmed_at: timestamptz!');
    vars.agent_focus_confirmed_at = new Date().toISOString();
    agentDataFields.push('focus_confirmed_at: $agent_focus_confirmed_at');
  }

  if (ctx.agent_referral_agent_id && ctx.agent_referral_code_used) {
    varDecls.push('$agent_referred_by_agent_id: uuid!');
    varDecls.push('$agent_referral_code_used: String!');
    varDecls.push('$agent_referral_applied_at: timestamptz!');
    vars.agent_referred_by_agent_id = ctx.agent_referral_agent_id;
    vars.agent_referral_code_used = ctx.agent_referral_code_used;
    vars.agent_referral_applied_at = new Date().toISOString();
    agentDataFields.push('referred_by_agent_id: $agent_referred_by_agent_id');
    agentDataFields.push('referral_code_used: $agent_referral_code_used');
    agentDataFields.push('referral_applied_at: $agent_referral_applied_at');
  } else if (ctx.agent_referral_business_id && ctx.agent_referral_code_used) {
    varDecls.push('$agent_referred_by_business_id: uuid!');
    varDecls.push('$agent_referral_code_used: String!');
    varDecls.push('$agent_referral_applied_at: timestamptz!');
    vars.agent_referred_by_business_id = ctx.agent_referral_business_id;
    vars.agent_referral_code_used = ctx.agent_referral_code_used;
    vars.agent_referral_applied_at = new Date().toISOString();
    agentDataFields.push(
      'referred_by_business_id: $agent_referred_by_business_id'
    );
    agentDataFields.push('referral_code_used: $agent_referral_code_used');
    agentDataFields.push('referral_applied_at: $agent_referral_applied_at');
  }

  return {
    varDecls,
    vars,
    objectField: `agent: { data: { ${agentDataFields.join(', ')} } }`,
    returnSel:
      'agent { id user_id vehicle_type_id focus focus_confirmed_at is_verified created_at updated_at }',
  };
}

function buildBusinessLocationName(
  businessName: string | undefined,
  city: string
): string {
  const name = businessName?.trim();
  const cityTrimmed = city.trim();
  if (name && cityTrimmed) return `${name} - ${cityTrimmed}`;
  return name || cityTrimmed || 'HQ';
}

function buildBusinessFragment(
  ctx: PersonaInsertContext
): PersonaInsertFragment | null {
  if (!ctx.personas.includes('business')) return null;

  const varDecls = [
    '$business_name: String!',
    '$main_interest: business_main_interest_enum!',
    '$ai_tokens: Int!',
    '$ai_tokens_nongiftable: Int!',
    '$ai_reel_tokens: Int!',
  ];
  const vars: Record<string, unknown> = {
    business_name: ctx.business_name ?? '',
    main_interest: ctx.main_interest ?? 'sell_items',
    ai_tokens: 20,
    ai_tokens_nongiftable: 20,
    ai_reel_tokens: 1,
  };
  const businessDataFields = [
    'name: $business_name',
    'main_interest: $main_interest',
    'ai_tokens: $ai_tokens',
    'ai_tokens_nongiftable: $ai_tokens_nongiftable',
    'ai_reel_tokens: $ai_reel_tokens',
  ];
  if (ctx.signup_activities?.length) {
    varDecls.push('$signup_activities: _text');
    // Postgres array literal for _text input.
    vars.signup_activities = '{' + ctx.signup_activities.join(',') + '}';
    businessDataFields.push('signup_activities: $signup_activities');
  }

  if (ctx.main_interest_confirmed) {
    // The signup form asked; don't ask again on first Home.
    varDecls.push('$main_interest_confirmed_at: timestamptz!');
    vars.main_interest_confirmed_at = new Date().toISOString();
    businessDataFields.push('main_interest_confirmed_at: $main_interest_confirmed_at');
  }

  if (ctx.business_referral_agent_id && ctx.business_referral_code_used) {
    varDecls.push('$referred_by_agent_id: uuid!');
    varDecls.push('$referral_code_used: String!');
    varDecls.push('$referral_applied_at: timestamptz!');
    vars.referred_by_agent_id = ctx.business_referral_agent_id;
    vars.referral_code_used = ctx.business_referral_code_used;
    vars.referral_applied_at = new Date().toISOString();
    businessDataFields.push('referred_by_agent_id: $referred_by_agent_id');
    businessDataFields.push('referral_code_used: $referral_code_used');
    businessDataFields.push('referral_applied_at: $referral_applied_at');
  } else if (
    ctx.business_referral_business_id &&
    ctx.business_referral_code_used
  ) {
    varDecls.push('$referred_by_business_id: uuid!');
    varDecls.push('$referral_code_used: String!');
    varDecls.push('$referral_applied_at: timestamptz!');
    vars.referred_by_business_id = ctx.business_referral_business_id;
    vars.referral_code_used = ctx.business_referral_code_used;
    vars.referral_applied_at = new Date().toISOString();
    businessDataFields.push('referred_by_business_id: $referred_by_business_id');
    businessDataFields.push('referral_code_used: $referral_code_used');
    businessDataFields.push('referral_applied_at: $referral_applied_at');
  }

  let returnSel =
    'business { id user_id name main_interest main_interest_confirmed_at is_verified ai_tokens ai_reel_tokens created_at updated_at';

  const store = ctx.storeAddress;
  if (store && !store.countryOnly) {
    varDecls.push(
      '$bl_name: String!',
      '$bl_location_type: location_type_enum!',
      '$bl_is_primary: Boolean!',
      '$addr_line1: String!',
      '$addr_city: String!',
      '$addr_state: String!',
      '$addr_postal: String!',
      '$addr_country: String!',
      '$addr_lat: numeric',
      '$addr_lng: numeric',
      '$bl_is_restaurant: Boolean!'
    );
    vars.bl_name = buildBusinessLocationName(ctx.business_name, store.city);
    vars.bl_location_type = 'office';
    vars.bl_is_primary = true;
    vars.bl_is_restaurant = store.is_restaurant === true;
    vars.addr_line1 = store.address_line_1;
    vars.addr_city = store.city;
    vars.addr_state = store.state;
    vars.addr_postal = store.postal_code || '';
    vars.addr_country = store.country;
    vars.addr_lat = store.latitude ?? null;
    vars.addr_lng = store.longitude ?? null;

    const locationFields = [
      'name: $bl_name',
      'location_type: $bl_location_type',
      'is_primary: $bl_is_primary',
      'is_restaurant: $bl_is_restaurant',
    ];
    if (store.commission_pricing_mode !== undefined) {
      varDecls.push('$bl_commission_pricing_mode: String!');
      vars.bl_commission_pricing_mode = store.commission_pricing_mode;
      locationFields.push(
        'commission_pricing_mode: $bl_commission_pricing_mode'
      );
    }
    if (store.operating_hours !== undefined) {
      varDecls.push(
        '$bl_operating_hours: jsonb!',
        '$bl_hours_confirmed: Boolean!'
      );
      vars.bl_operating_hours = store.operating_hours;
      vars.bl_hours_confirmed = true;
      locationFields.push(
        'operating_hours: $bl_operating_hours',
        'hours_confirmed: $bl_hours_confirmed'
      );
    }
    locationFields.push(`address: {
          data: {
            address_line_1: $addr_line1,
            city: $addr_city,
            state: $addr_state,
            postal_code: $addr_postal,
            country: $addr_country,
            latitude: $addr_lat,
            longitude: $addr_lng,
            address_type: "home"
          }
        }`);

    // Nested location→address is atomic with the user insert.
    // business_addresses join is created post-commit with the returned address_id
    // (Hasura cannot share a sibling nested address across array relationships).
    businessDataFields.push(`business_locations: {
      data: [{
        ${locationFields.join(',\n        ')}
      }]
    }`);
    returnSel +=
      ' business_locations { id address_id name is_primary address { id country city } }';
  }

  returnSel += ' }';

  return {
    varDecls,
    vars,
    objectField: `business: { data: { ${businessDataFields.join(', ')} } }`,
    returnSel,
  };
}

/** Ordered registry — add future personas here without touching the orchestrator. */
export const PERSONA_FRAGMENT_BUILDERS: PersonaFragmentBuilder[] = [
  buildClientFragment,
  buildAgentFragment,
  buildBusinessFragment,
];

export function buildPersonaFragments(
  ctx: PersonaInsertContext
): PersonaInsertFragment[] {
  return PERSONA_FRAGMENT_BUILDERS.map((b) => b(ctx)).filter(
    (f): f is PersonaInsertFragment => f !== null
  );
}
