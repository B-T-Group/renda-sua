import { buildPersonaFragments } from './persona-provisioners';

describe('buildPersonaFragments', () => {
  it('builds client + agent fragments without store address', () => {
    const frags = buildPersonaFragments({
      personas: ['client', 'agent'],
      vehicle_type_id: 'bike',
    });
    expect(frags).toHaveLength(2);
    expect(frags[0].objectField).toContain('client');
    expect(frags[1].objectField).toContain('agent');
    expect(frags[1].vars.vehicle_type_id).toBe('bike');
    expect(frags[1].vars.agent_focus).toBe('both');
  });

  it('persists an explicit agent focus on signup', () => {
    const frags = buildPersonaFragments({
      personas: ['agent'],
      vehicle_type_id: 'bike',
      agent_focus: 'commercial',
    });
    expect(frags).toHaveLength(1);
    expect(frags[0].vars.agent_focus).toBe('commercial');
    expect(frags[0].objectField).toContain('focus: $agent_focus');
  });

  it('stamps focus_confirmed_at only when the signup sent an agent focus', () => {
    const asked = buildPersonaFragments({
      personas: ['agent'],
      agent_focus: 'delivery',
    });
    expect(asked[0].objectField).toContain(
      'focus_confirmed_at: $agent_focus_confirmed_at'
    );
    expect(Number.isNaN(Date.parse(String(asked[0].vars.agent_focus_confirmed_at)))).toBe(false);
    const notAsked = buildPersonaFragments({ personas: ['agent'] });
    expect(notAsked[0].objectField).not.toContain('focus_confirmed_at');
    expect(notAsked[0].vars.agent_focus_confirmed_at).toBeUndefined();
  });

  it('nests business_locations when store address is present', () => {
    const frags = buildPersonaFragments({
      personas: ['business'],
      business_name: 'Acme',
      main_interest: 'sell_items',
      storeAddress: {
        address_line_1: '1 Main',
        country: 'CA',
        city: 'Montreal',
        state: 'Quebec',
        postal_code: 'H2X1Y4',
        countryOnly: false,
      },
    });
    expect(frags).toHaveLength(1);
    expect(frags[0].objectField).toContain('business_locations');
    expect(frags[0].objectField).toContain('address:');
    expect(frags[0].vars.bl_name).toBe('Acme - Montreal');
    expect(frags[0].vars.addr_postal).toBe('H2X1Y4');
    expect(frags[0].objectField).toContain('is_restaurant: $bl_is_restaurant');
    expect(frags[0].vars.bl_is_restaurant).toBe(false);
  });

  it('marks the first location as a restaurant when store address says so', () => {
    const frags = buildPersonaFragments({
      personas: ['business'],
      business_name: 'Chez Amina',
      main_interest: 'sell_items',
      storeAddress: {
        address_line_1: '1 Main',
        country: 'CM',
        city: 'Douala',
        state: 'Littoral',
        postal_code: '',
        countryOnly: false,
        is_restaurant: true,
      },
    });
    expect(frags[0].objectField).toContain('is_restaurant: $bl_is_restaurant');
    expect(frags[0].vars.bl_is_restaurant).toBe(true);
  });

  it('writes referred_by_business_id for B2B business referral', () => {
    const frags = buildPersonaFragments({
      personas: ['business'],
      business_name: 'Acme',
      business_referral_business_id: 'biz-ref-1',
      business_referral_code_used: 'BIZCODE',
    });
    expect(frags[0].vars.ai_tokens).toBe(20);
    expect(frags[0].vars.ai_tokens_nongiftable).toBe(20);
    expect(frags[0].objectField).toContain(
      'ai_tokens_nongiftable: $ai_tokens_nongiftable'
    );
    expect(frags[0].vars.referred_by_business_id).toBe('biz-ref-1');
    expect(frags[0].vars.referral_code_used).toBe('BIZCODE');
    expect(frags[0].vars.referral_applied_at).toEqual(expect.any(String));
    expect(frags[0].objectField).toContain(
      'referral_applied_at: $referral_applied_at'
    );
    expect(frags[0].objectField).toContain(
      'referred_by_business_id: $referred_by_business_id'
    );
    expect(frags[0].objectField).not.toContain('referred_by_agent_id');
  });

  it('writes referred_by_agent_id for agent-referred businesses', () => {
    const frags = buildPersonaFragments({
      personas: ['business'],
      business_name: 'Acme',
      business_referral_agent_id: 'agent-1',
      business_referral_code_used: 'AGTCODE',
    });
    expect(frags[0].vars.referred_by_agent_id).toBe('agent-1');
    expect(frags[0].objectField).toContain(
      'referred_by_agent_id: $referred_by_agent_id'
    );
  });

  it('omits business referral fields when the code is missing', () => {
    const frags = buildPersonaFragments({
      personas: ['business'],
      business_name: 'Acme',
      business_referral_business_id: 'biz-ref-1',
    });
    expect(frags[0].vars.ai_tokens_nongiftable).toBe(20);
    expect(frags[0].vars.referred_by_business_id).toBeUndefined();
    expect(frags[0].vars.referral_applied_at).toBeUndefined();
    expect(frags[0].objectField).not.toContain('referred_by_business_id');
    expect(frags[0].objectField).not.toContain('referral_applied_at');
  });

  it('writes agent B2B referral fields onto the agent insert', () => {
    const frags = buildPersonaFragments({
      personas: ['agent'],
      vehicle_type_id: 'bike',
      agent_referral_business_id: 'biz-ref-1',
      agent_referral_code_used: 'BIZCODE',
    });
    expect(frags[0].vars.agent_referred_by_business_id).toBe('biz-ref-1');
    expect(frags[0].vars.agent_referral_applied_at).toEqual(expect.any(String));
    expect(frags[0].objectField).toContain(
      'referred_by_business_id: $agent_referred_by_business_id'
    );
    expect(frags[0].objectField).toContain(
      'referral_applied_at: $agent_referral_applied_at'
    );
    expect(frags[0].objectField).not.toContain('referred_by_agent_id');
  });

  it('skips nested location for country-only address', () => {
    const frags = buildPersonaFragments({
      personas: ['business'],
      business_name: 'Acme',
      storeAddress: {
        address_line_1: '',
        country: 'CM',
        city: '',
        state: '',
        postal_code: '',
        countryOnly: true,
      },
    });
    expect(frags[0].objectField).not.toContain('business_locations');
  });

  it('persists commission_pricing_mode and operating_hours with hours_confirmed=true when provided', () => {
    const hours = {
      monday: { closed: false, open: '08:00', close: '19:00' },
      sunday: { closed: true },
    };
    const frags = buildPersonaFragments({
      personas: ['business'],
      business_name: 'Chez Amina',
      main_interest: 'sell_items',
      storeAddress: {
        address_line_1: '1 Main',
        country: 'CM',
        city: 'Douala',
        state: 'Littoral',
        postal_code: '',
        countryOnly: false,
        is_restaurant: true,
        commission_pricing_mode: 'included_in_price',
        operating_hours: hours,
      },
    });
    expect(frags[0].objectField).toContain(
      'commission_pricing_mode: $bl_commission_pricing_mode'
    );
    expect(frags[0].vars.bl_commission_pricing_mode).toBe('included_in_price');
    expect(frags[0].objectField).toContain(
      'operating_hours: $bl_operating_hours'
    );
    expect(frags[0].objectField).toContain(
      'hours_confirmed: $bl_hours_confirmed'
    );
    expect(frags[0].vars.bl_operating_hours).toEqual(hours);
    expect(frags[0].vars.bl_hours_confirmed).toBe(true);
  });

  it('omits commission_pricing_mode, operating_hours, and hours_confirmed when not provided', () => {
    const frags = buildPersonaFragments({
      personas: ['business'],
      business_name: 'Acme',
      main_interest: 'sell_items',
      storeAddress: {
        address_line_1: '1 Main',
        country: 'CA',
        city: 'Montreal',
        state: 'Quebec',
        postal_code: 'H2X1Y4',
        countryOnly: false,
      },
    });
    expect(frags[0].objectField).not.toContain('commission_pricing_mode');
    expect(frags[0].objectField).not.toContain('operating_hours');
    expect(frags[0].objectField).not.toContain('hours_confirmed');
    expect(frags[0].vars.bl_hours_confirmed).toBeUndefined();
  });
});
