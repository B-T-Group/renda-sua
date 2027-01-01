import { HttpException } from '@nestjs/common';
import {
  SIGNUP_DRAFT_TTL_SECONDS,
  SignupDraftService,
} from './signup-draft.service';

describe('SignupDraftService', () => {
  const storeMap = new Map<string, string>();
  const sessionStore = {
    putSignupDraft: jest.fn(async (id: string, val: string, _ttl: number) => {
      storeMap.set(id, val);
    }),
    getSignupDraft: jest.fn(async (id: string) => storeMap.get(id) ?? null),
    deleteSignupDraft: jest.fn(async (id: string) => {
      storeMap.delete(id);
    }),
  };
  const hasura = {
    executeQuery: jest.fn(),
    executeMutation: jest.fn(),
  };
  const auth0 = {
    setRendasuaUserMetadata: jest.fn().mockResolvedValue(undefined),
  };
  const businessProvisioning = {
    runPostCommitEffects: jest.fn().mockResolvedValue(undefined),
  };
  const referralProvisioning = {
    resolveSignupReferral: jest.fn().mockResolvedValue(null),
    getBusinessInsertReferralFields: jest.fn().mockReturnValue({}),
  };

  let service: SignupDraftService;

  beforeEach(() => {
    storeMap.clear();
    jest.clearAllMocks();
    service = new SignupDraftService(
      sessionStore as any,
      hasura as any,
      auth0 as any,
      businessProvisioning as any,
      referralProvisioning as any
    );
  });

  it('stores a business draft under an opaque id with 24h TTL and reads it back', async () => {
    const saved = await service.saveDraft({
      persona: 'business',
      country: 'ca',
      activities: ['store', 'rentals'],
      businessName: 'Maison Amina',
      storeLocation: {
        street: '123 Example St',
        city: 'Toronto',
        region: 'ON',
        postal_code: 'M5V 2T6',
      },
      acceptedTerms: true,
    });

    expect(saved.draftId).toMatch(/^[A-Za-z0-9_-]{24,64}$/);
    expect(sessionStore.putSignupDraft).toHaveBeenCalledWith(
      saved.draftId,
      expect.any(String),
      SIGNUP_DRAFT_TTL_SECONDS
    );

    const loaded = await service.getDraft(saved.draftId);
    expect(loaded?.country).toBe('CA');
    expect(loaded?.businessName).toBe('Maison Amina');
    expect(loaded?.activities).toEqual(['store', 'rentals']);
    expect(loaded?.acceptedTerms).toBe(true);
  });

  it('applies business draft to an existing user without a business and sets store_setup_completed=false', async () => {
    const saved = await service.saveDraft({
      persona: 'business',
      country: 'CA',
      activities: ['store'],
      businessName: 'Maison Amina',
      storeLocation: {
        street: '123 Example St',
        city: 'Toronto',
        region: 'ON',
      },
    });

    hasura.executeQuery
      .mockResolvedValueOnce({ businesses: [] }) // hasUserBusiness
      .mockResolvedValueOnce({
        users_by_pk: { client: { id: 'c1' }, agent: null, business: { id: 'b1' } },
      }); // loadUserPersonas
    hasura.executeMutation
      .mockResolvedValueOnce({
        insert_businesses_one: {
          id: 'b1',
          name: 'Maison Amina',
          business_locations: [{ id: 'loc1', address_id: 'addr1' }],
        },
      })
      .mockResolvedValueOnce({ update_businesses_by_pk: { id: 'b1' } }); // saveBusinessSignupActivities

    const res = await service.applyBusinessDraftToUser(
      'user-1',
      saved.draftId,
      'auth0|123'
    );

    expect(res).toEqual({
      success: true,
      business: { id: 'b1', name: 'Maison Amina' },
      locationId: 'loc1',
    });
    expect(hasura.executeMutation.mock.calls[0][0]).toContain(
      'store_setup_completed: false'
    );
    expect(sessionStore.deleteSignupDraft).toHaveBeenCalledWith(saved.draftId);
  });

  it('persists selected coordinates into the applied business location without a postal code', async () => {
    const saved = await service.saveDraft({
      persona: 'business',
      country: 'CM',
      activities: ['store'],
      businessName: 'Maison Amina',
      storeLocation: {
        street: 'Rue Joss',
        city: 'Douala',
        region: 'Littoral',
        latitude: 4.0511,
        longitude: 9.7061,
      },
    });
    expect((await service.getDraft(saved.draftId))?.storeLocation).toEqual({
      street: 'Rue Joss',
      city: 'Douala',
      region: 'Littoral',
      latitude: 4.0511,
      longitude: 9.7061,
    });
    hasura.executeQuery
      .mockResolvedValueOnce({ businesses: [] })
      .mockResolvedValueOnce({
        users_by_pk: { client: null, agent: null, business: { id: 'b1' } },
      });
    hasura.executeMutation
      .mockResolvedValueOnce({
        insert_businesses_one: {
          id: 'b1',
          name: 'Maison Amina',
          business_locations: [{ id: 'loc1', address_id: 'addr1' }],
        },
      });

    const res = await service.applyBusinessDraftToUser('user-1', saved.draftId);
    expect(res.success).toBe(true);
    expect(hasura.executeMutation.mock.calls[0][1]).toEqual(
      expect.objectContaining({ lat: 4.0511, lng: 9.7061, postal: '' })
    );
    hasura.executeQuery.mockReset();
    hasura.executeMutation.mockReset();
  });

  it('never overwrites an existing business when applying a draft', async () => {
    const saved = await service.saveDraft({
      persona: 'business',
      country: 'CA',
      activities: ['store'],
      businessName: 'New Shop',
    });

    hasura.executeQuery.mockResolvedValueOnce({
      businesses: [{ id: 'existing-b', name: 'Existing Shop' }],
    });

    const res = await service.applyBusinessDraftToUser('user-1', saved.draftId);
    expect(res).toEqual({
      success: false,
      code: 'BUSINESS_ALREADY_EXISTS',
      existingBusiness: { id: 'existing-b', name: 'Existing Shop' },
    });
    expect(hasura.executeMutation).not.toHaveBeenCalled();
  });

  it('throws 404 when applying an expired or missing draft', async () => {
    await expect(
      service.applyBusinessDraftToUser('user-1', 'nonexistent_draft_id_12345')
    ).rejects.toThrow(HttpException);
  });

  it('persists checkoutIntent and drops unsafe returnTo URLs', async () => {
    const saved = await service.saveDraft({
      persona: 'client',
      country: 'CM',
      acceptedTerms: true,
      checkoutIntent: {
        inventoryItemId: 'inv-123',
        quantity: 2,
        variantId: 'var-9',
        returnTo: '/items/inv-123/place_order?anon=1&quantity=2',
      },
    });
    const loaded = await service.getDraft(saved.draftId);
    expect(loaded?.checkoutIntent).toEqual({
      inventoryItemId: 'inv-123',
      quantity: 2,
      variantId: 'var-9',
      returnTo: '/items/inv-123/place_order?anon=1&quantity=2',
    });

    const unsafe = await service.saveDraft({
      persona: 'client',
      country: 'CM',
      checkoutIntent: {
        inventoryItemId: 'inv-123',
        returnTo: 'https://evil.example.com/phish',
      },
    });
    const loadedUnsafe = await service.getDraft(unsafe.draftId);
    expect(loadedUnsafe?.checkoutIntent?.returnTo).toBeUndefined();
  });

  it('rejects malformed draft ids without reading the store', async () => {
    await expect(service.getDraft('../etc/passwd')).resolves.toBeNull();
    await expect(service.getDraft('short')).resolves.toBeNull();
    expect(sessionStore.getSignupDraft).not.toHaveBeenCalled();
  });

  it('keeps a completed draft for 10 minutes so a callback reload stays idempotent', async () => {
    const saved = await service.saveDraft({
      persona: 'business',
      country: 'CA',
      activities: ['store'],
      businessName: 'Maison Amina',
    });

    await service.markDraftCompleted(saved.draftId, 'user-1', 'biz-1');
    await service.markDraftCompleted(saved.draftId, 'user-1', 'biz-1');

    expect(sessionStore.putSignupDraft).toHaveBeenLastCalledWith(
      saved.draftId,
      expect.any(String),
      600
    );
    const loaded = await service.getDraft(saved.draftId);
    expect(loaded?.completedUserId).toBe('user-1');
    expect(loaded?.completedBusinessId).toBe('biz-1');
  });

  it('does not rewrite a completed draft or apply it to another account', async () => {
    const saved = await service.saveDraft({
      persona: 'business',
      country: 'CA',
      activities: ['store'],
      businessName: 'Maison Amina',
      acceptedTerms: true,
    });
    await service.markDraftCompleted(saved.draftId, 'u-owner', 'b-owner', {
      provider: 'google',
      providerSub: 'owner-sub',
    });

    const rewritten = await service.saveDraft({
      draftId: saved.draftId,
      persona: 'business',
      country: 'CA',
      businessName: 'Attacker Store',
      acceptedTerms: true,
    });
    expect(rewritten.draft.businessName).toBe('Maison Amina');
    expect(rewritten.draft.completedUserId).toBe('u-owner');
    expect(rewritten.draft.completedProviderSub).toBe('owner-sub');

    await expect(
      service.applyBusinessDraftToUser('u-attacker', saved.draftId)
    ).rejects.toThrow(HttpException);
  });
});
