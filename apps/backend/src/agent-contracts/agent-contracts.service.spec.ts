import { AgentContractCommissionService } from './agent-contract-commissions';
import { AGENT_CONTRACT_TEMPLATES } from './agent-contract-templates';
import { AgentContractsService } from './agent-contracts.service';
import { AgentContractProfileService } from './agent-contract-profile.service';

describe('AgentContractsService webhook', () => {
  it('marks the agent contract signed when BoldSign completes it', async () => {
    const contract = {
      id: 'c1',
      agent_id: 'a1',
      status: 'sent',
      boldsign_document_id: 'doc-1',
    };
    const db = {
      getByDocumentId: jest.fn().mockResolvedValue(contract),
      updateContract: jest.fn().mockResolvedValue(undefined),
    };
    const artifacts = { storeSigned: jest.fn().mockResolvedValue(undefined) };
    const profiles = { verifyEmailAfterSign: jest.fn().mockResolvedValue(undefined) };
    const service = new AgentContractsService(
      db as never,
      {} as never,
      profiles as never,
      {} as never,
      artifacts as never,
      {} as never,
      {} as never
    );

    await service.handleWebhookEvent({
      event: { eventType: 'Completed' },
      data: { documentId: 'doc-1' },
    });

    expect(artifacts.storeSigned).toHaveBeenCalledWith(contract);
    expect(db.updateContract).toHaveBeenCalledWith('c1', {
      status: 'signed',
      signed_at: expect.any(String),
    });
    expect(profiles.verifyEmailAfterSign).toHaveBeenCalledWith('a1', undefined);
  });

  it('ignores documents that are not agent contracts', async () => {
    const db = {
      getByDocumentId: jest.fn().mockResolvedValue(null),
      updateContract: jest.fn(),
    };
    const service = new AgentContractsService(
      db as never,
      {} as never,
      {} as never,
      {} as never,
      { storeSigned: jest.fn() } as never,
      {} as never,
      {} as never
    );
    await service.handleWebhookEvent({
      event: { eventType: 'Completed' },
      data: { documentId: 'other' },
    });
    expect(db.updateContract).not.toHaveBeenCalled();
  });
});

const completeDetails = {
  nationality: 'Canadian',
  idType: 'passport',
  idNumber: 'AB123',
  idIssueDate: '2020-01-15',
  idExpiryDate: '2030-01-15',
  activity: 'courier' as const,
};

describe('AgentContractsService ensure', () => {
  const profile = {
    userId: 'u1',
    agentId: 'a1',
    agentCode: 'X1',
    email: 'agent@example.com',
    phone: '+237600000000',
    firstName: 'Sam',
    lastName: 'Agent',
    signerName: 'Sam Agent',
    preferredLanguage: 'en',
    country: 'CA',
    addressCountry: null,
    addressLine: null,
    city: null,
    referralCode: null,
  };

  it('reuses ID details and activity from the failed prefill when retrying without a body', async () => {
    const failed = {
      id: 'c-failed',
      agent_id: 'a1',
      status: 'failed',
      boldsign_document_id: 'doc-failed',
      prefill_snapshot: completeDetails,
    };
    const db = {
      getInFlight: jest.fn().mockResolvedValue(null),
      getLatest: jest.fn().mockResolvedValue(failed),
      hasSigned: jest.fn().mockResolvedValue(false),
      insertContract: jest.fn().mockImplementation(async (row) => ({
        id: 'c-new',
        ...row,
      })),
      updateContract: jest.fn().mockResolvedValue(undefined),
    };
    const boldsign = {
      isConfigured: jest.fn().mockReturnValue(true),
      sendUsingTemplate: jest.fn().mockResolvedValue({ documentId: 'doc-new' }),
    };
    const service = new AgentContractsService(
      db as never,
      { isRequired: jest.fn().mockResolvedValue(true) } as never,
      { forUser: jest.fn().mockResolvedValue(profile) } as never,
      boldsign as never,
      {} as never,
      { get: jest.fn().mockReturnValue({ expirationDays: 30, reminderIntervalDays: 3 }) } as never,
      { labelsFor: jest.fn().mockResolvedValue({ repCommission: '10', deliveryBase: '80%', revenuePerKm: '80%' }) } as never
    );

    await service.ensureForUser('u1');

    const fields = boldsign.sendUsingTemplate.mock.calls[0][0].existingFormFields;
    expect(fields).toEqual(
      expect.arrayContaining([
        { id: 'rep_nationality', value: 'Canadian' },
        { id: 'rep_last_name', value: 'Agent' },
        { id: 'rep_first_name', value: 'Sam' },
        { id: 'referred_by', value: 'N/A' },
        { id: 'rep_commission', value: '10' },
        { id: 'rep_id_type', value: 'passport' },
        { id: 'rep_id_number', value: 'AB123' },
        { id: 'rep_id_issue_date', value: '2020-01-15' },
        { id: 'rep_id_expiration_date', value: '2030-01-15' },
        { id: 'activity_courier', value: 'on', isReadOnly: true },
        { id: 'activity_business_development', value: 'off', isReadOnly: true },
        { id: 'activity_both', value: 'off', isReadOnly: true },
      ])
    );
    expect(boldsign.sendUsingTemplate.mock.calls[0][0].templateId).toBe(
      '41fe7358-919a-46c2-b575-51a813ad195e'
    );
  });

  it('sends the French representative template when the agent chooses French', async () => {
    const db = {
      getInFlight: jest.fn().mockResolvedValue(null),
      getLatest: jest.fn().mockResolvedValue(null),
      hasSigned: jest.fn().mockResolvedValue(false),
      insertContract: jest.fn().mockImplementation(async (row) => ({ id: 'c-new', ...row })),
      updateContract: jest.fn().mockResolvedValue(undefined),
    };
    const boldsign = {
      isConfigured: jest.fn().mockReturnValue(true),
      sendUsingTemplate: jest.fn().mockResolvedValue({ documentId: 'doc-fr' }),
    };
    const service = new AgentContractsService(
      db as never,
      { isRequired: jest.fn().mockResolvedValue(true) } as never,
      { forUser: jest.fn().mockResolvedValue(profile) } as never,
      boldsign as never,
      {} as never,
      { get: jest.fn().mockReturnValue({ expirationDays: 30, reminderIntervalDays: 3 }) } as never,
      { labelsFor: jest.fn().mockResolvedValue({ repCommission: '10', deliveryBase: '80%', revenuePerKm: '80%' }) } as never
    );

    await service.ensureForUser('u1', {
      language: 'fr',
      ...completeDetails,
    });

    expect(boldsign.sendUsingTemplate).toHaveBeenCalledWith(
      expect.objectContaining({
        templateId: '80541011-9884-430e-8a17-243fbd5400eb',
      })
    );
  });
});

describe('AgentContractsService email-only signer (no phone required)', () => {
  const noPhone = {
    userId: 'u2', agentId: 'a2', agentCode: 'X2', email: 'nophone@example.com', phone: '',
    firstName: 'No', lastName: 'Phone',
    signerName: 'No Phone', preferredLanguage: 'en', country: 'CM', addressCountry: null,
    addressLine: null, city: null, referralCode: null,
  };
  function build(profile: Record<string, unknown>) {
    const db = {
      getInFlight: jest.fn().mockResolvedValue(null),
      getLatest: jest.fn().mockResolvedValue(null),
      hasSigned: jest.fn().mockResolvedValue(false),
      insertContract: jest.fn().mockImplementation(async (row) => ({ id: 'c-new', ...row })),
      updateContract: jest.fn().mockResolvedValue(undefined),
    };
    const boldsign = {
      isConfigured: jest.fn().mockReturnValue(true),
      sendUsingTemplate: jest.fn().mockResolvedValue({ documentId: 'doc-new' }),
    };
    const service = new AgentContractsService(
      db as never,
      { isRequired: jest.fn().mockResolvedValue(true) } as never,
      { forUser: jest.fn().mockResolvedValue(profile) } as never,
      boldsign as never,
      {} as never,
      { get: jest.fn().mockReturnValue({ expirationDays: 30, reminderIntervalDays: 3 }) } as never,
      { labelsFor: jest.fn().mockResolvedValue({ repCommission: '10', deliveryBase: '80%', revenuePerKm: '80%' }) } as never
    );
    return { service, boldsign };
  }

  it('sends to an agent with an email and no phone; signer is email only, phone label gets a placeholder', async () => {
    const { service, boldsign } = build(noPhone);
    await service.ensureForUser('u2', { ...completeDetails, nationality: 'Cameroonian' });
    expect(boldsign.sendUsingTemplate).toHaveBeenCalledTimes(1);
    const params = boldsign.sendUsingTemplate.mock.calls[0][0];
    expect(params.signerEmail).toBe('nophone@example.com');
    expect(Object.keys(params).some((k) => /phone|sms/i.test(k))).toBe(false);
    // Template phone label is required by BoldSign: a placeholder, never a real number.
    const phoneFields = params.existingFormFields.filter((f: { id: string }) => /phone/i.test(f.id));
    expect(phoneFields.length).toBeGreaterThan(0);
    expect(phoneFields.every((f: { value: string }) => f.value === '—')).toBe(true);
  });

  it('status never reports missingPhone', async () => {
    const { service } = build(noPhone);
    const status = await service.statusForUser('u2');
    expect(status.missingPhone).toBe(false);
    expect(status.missingEmail).toBe(false);
  });

  it('still requires an email', async () => {
    const { service, boldsign } = build({ ...noPhone, email: '' });
    await service.ensureForUser('u2', { ...completeDetails, nationality: 'Cameroonian' });
    expect(boldsign.sendUsingTemplate).not.toHaveBeenCalled();
  });
});

describe('AgentContractsService send gate', () => {
  const profile = {
    userId: 'u1',
    agentId: 'a1',
    agentCode: 'X1',
    email: 'agent@example.com',
    phone: '+237600000000',
    firstName: 'Sam',
    lastName: 'Agent',
    signerName: 'Sam Agent',
    preferredLanguage: 'en',
    country: 'CM',
    addressCountry: null,
    addressLine: null,
    city: null,
    referralCode: null,
  };

  function build() {
    const db = {
      getInFlight: jest.fn().mockResolvedValue(null),
      getLatest: jest.fn().mockResolvedValue(null),
      hasSigned: jest.fn().mockResolvedValue(false),
      insertContract: jest.fn().mockImplementation(async (row) => ({ id: 'c-new', ...row })),
      updateContract: jest.fn().mockResolvedValue(undefined),
    };
    const boldsign = {
      isConfigured: jest.fn().mockReturnValue(true),
      sendUsingTemplate: jest.fn().mockResolvedValue({ documentId: 'doc-new' }),
    };
    const service = new AgentContractsService(
      db as never,
      { isRequired: jest.fn().mockResolvedValue(true) } as never,
      { forUser: jest.fn().mockResolvedValue(profile) } as never,
      boldsign as never,
      {} as never,
      { get: jest.fn().mockReturnValue({ expirationDays: 30, reminderIntervalDays: 3 }) } as never,
      { labelsFor: jest.fn().mockResolvedValue({ repCommission: '10', deliveryBase: '80%', revenuePerKm: '80%' }) } as never
    );
    return { service, boldsign, db };
  }

  it.each([
    ['idType', { ...completeDetails, idType: undefined }],
    ['idNumber', { ...completeDetails, idNumber: undefined }],
    ['idIssueDate', { ...completeDetails, idIssueDate: undefined }],
    ['idExpiryDate', { ...completeDetails, idExpiryDate: undefined }],
    ['activity', { ...completeDetails, activity: undefined }],
  ])('does not send when %s is missing', async (_field, input) => {
    const { service, boldsign, db } = build();
    await service.ensureForUser('u1', input);
    expect(boldsign.sendUsingTemplate).not.toHaveBeenCalled();
    expect(db.insertContract).not.toHaveBeenCalled();
  });

  it('sends when nationality, ID details, and activity are present', async () => {
    const { service, boldsign } = build();
    await service.ensureForUser('u1', completeDetails);
    expect(boldsign.sendUsingTemplate).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['nationality', { ...completeDetails, nationality: '   ' }],
    ['idNumber', { ...completeDetails, idNumber: '   ' }],
    ['idIssueDate', { ...completeDetails, idIssueDate: '   ' }],
    ['idExpiryDate', { ...completeDetails, idExpiryDate: '   ' }],
    ['activity', { ...completeDetails, activity: 'driver' as never }],
  ])('does not send when %s is blank or unknown', async (_field, input) => {
    const { service, boldsign, db } = build();
    await service.ensureForUser('u1', input);
    expect(boldsign.sendUsingTemplate).not.toHaveBeenCalled();
    expect(db.insertContract).not.toHaveBeenCalled();
  });

  it('does not resume a pending contract when ID details are still missing', async () => {
    const { service, boldsign, db } = build();
    db.getInFlight.mockResolvedValue({
      id: 'c-pending',
      agent_id: 'a1',
      status: 'not_sent',
      boldsign_document_id: 'pending:a1:1',
      prefill_snapshot: { nationality: 'Cameroonian' },
    });

    await service.ensureForUser('u1', { nationality: 'Cameroonian' });

    expect(boldsign.sendUsingTemplate).not.toHaveBeenCalled();
    expect(db.updateContract).not.toHaveBeenCalled();
  });
});

describe('AgentContractsService status', () => {
  const profile = {
    userId: 'u1',
    agentId: 'a1',
    agentCode: 'X1',
    email: 'agent@example.com',
    phone: '+237600000000',
    firstName: 'Sam',
    lastName: 'Agent',
    signerName: 'Sam Agent',
    preferredLanguage: 'en',
    country: 'CM',
    addressCountry: null,
    addressLine: null,
    city: null,
    referralCode: null,
  };

  function serviceFor(latest: Record<string, unknown> | null, inFlight?: Record<string, unknown> | null) {
    const db = {
      getInFlight: jest.fn().mockResolvedValue(inFlight ?? null),
      getLatest: jest.fn().mockResolvedValue(latest),
      hasSigned: jest.fn().mockResolvedValue(false),
      insertContract: jest.fn().mockImplementation(async (row) => ({ id: 'c-new', ...row })),
      updateContract: jest.fn().mockResolvedValue(undefined),
    };
    const boldsign = {
      isConfigured: jest.fn().mockReturnValue(true),
      sendUsingTemplate: jest.fn().mockResolvedValue({ documentId: 'doc-new' }),
    };
    const service = new AgentContractsService(
      db as never,
      { isRequired: jest.fn().mockResolvedValue(true) } as never,
      { forUser: jest.fn().mockResolvedValue(profile) } as never,
      boldsign as never,
      {} as never,
      { get: jest.fn().mockReturnValue({ expirationDays: 30, reminderIntervalDays: 3 }) } as never,
      { labelsFor: jest.fn().mockResolvedValue({ repCommission: '10', deliveryBase: '80%', revenuePerKm: '80%' }) } as never
    );
    return { service, boldsign, db };
  }

  it('does not email until the agent confirms language on the agreement screen', async () => {
    const { service, boldsign } = serviceFor(null);
    await service.statusForUser('u1');
    expect(boldsign.sendUsingTemplate).not.toHaveBeenCalled();
  });

  it('asks both languages for nationality, ID details, and activity while unsigned', async () => {
    const { service } = serviceFor(null);
    const status = await service.statusForUser('u1');
    expect(status.needsNationality).toBe(true);
    expect(status.needsIdDetails).toBe(true);
    expect(status.needsIdNumber).toBe(true);
    expect(status.needsActivity).toBe(true);
    expect(status.byLanguage.en).toEqual({
      needsNationality: true,
      needsIdNumber: true,
      needsIdDetails: true,
      needsActivity: true,
    });
    expect(status.byLanguage.fr).toEqual(status.byLanguage.en);
  });

  it('does not send again when the latest contract already failed', async () => {
    const { service, boldsign, db } = serviceFor({
      id: 'c-failed',
      status: 'failed',
      boldsign_document_id: 'doc-failed',
      prefill_snapshot: { nationality: 'Cameroonian' },
    });
    await service.statusForUser('u1');
    expect(boldsign.sendUsingTemplate).not.toHaveBeenCalled();
    expect(db.insertContract).not.toHaveBeenCalled();
  });

  it('does not resend an in-flight pending document on status', async () => {
    const { service, boldsign } = serviceFor(null, {
      id: 'c-pending',
      status: 'not_sent',
      boldsign_document_id: 'pending:a1:1',
      prefill_snapshot: {},
    });
    await service.statusForUser('u1');
    expect(boldsign.sendUsingTemplate).not.toHaveBeenCalled();
  });
});

describe('AgentContractProfileService.verifyEmailAfterSign', () => {
  function serviceFor(user: Record<string, unknown> | null) {
    const hasura = {
      executeQuery: jest.fn().mockResolvedValue({
        agents_by_pk: user ? { user } : null,
      }),
      executeMutation: jest.fn().mockResolvedValue({}),
    };
    return { hasura, profiles: new AgentContractProfileService(hasura as never) };
  }

  it('marks the matching unverified email as verified', async () => {
    const { hasura, profiles } = serviceFor({
      id: 'u1',
      email: 'agent@example.com',
      email_verified: false,
    });
    await profiles.verifyEmailAfterSign('a1', 'Agent@example.com');
    expect(hasura.executeMutation).toHaveBeenCalledWith(
      expect.stringContaining('email_verified: true'),
      { id: 'u1' }
    );
  });

  it('does not verify a different email than the one that signed', async () => {
    const { hasura, profiles } = serviceFor({
      id: 'u1',
      email: 'new@example.com',
      email_verified: false,
    });
    await profiles.verifyEmailAfterSign('a1', 'old@example.com');
    expect(hasura.executeMutation).not.toHaveBeenCalled();
  });

  it('leaves an already verified email unchanged', async () => {
    const { hasura, profiles } = serviceFor({
      id: 'u1',
      email: 'agent@example.com',
      email_verified: true,
    });
    await profiles.verifyEmailAfterSign('a1', 'agent@example.com');
    expect(hasura.executeMutation).not.toHaveBeenCalled();
  });
});

describe('AgentContractsService commission sent to BoldSign', () => {
  const markets = [
    ['CM', 'XAF'],
    ['CA', 'CAD'],
    ['CD', 'CDF'],
    ['TG', 'XOF'],
    ['FR', 'EUR'],
  ] as const;
  const cases = markets.flatMap(([country, currency]) =>
    (['en', 'fr'] as const).flatMap((language) =>
      [false, true].map((retry) => ({ country, currency, language, retry }))
    )
  );

  it.each(cases)(
    'sends 10 for $country ($currency), $language, pending retry: $retry',
    async ({ country, currency, language, retry }) => {
      const profile = {
        userId: 'u1',
        agentId: 'a1',
        agentCode: 'X1',
        email: 'agent@example.com',
        phone: '',
        firstName: 'Sam',
        lastName: 'Agent',
        signerName: 'Sam Agent',
        preferredLanguage: language,
        country,
        addressCountry: null,
        addressLine: null,
        city: null,
        referralCode: null,
      };
      const pending = {
        id: 'c-pending',
        agent_id: 'a1',
        status: 'not_sent',
        boldsign_document_id: 'pending:a1:1',
        prefill_snapshot: { ...completeDetails, language },
      };
      const db = {
        getInFlight: jest.fn().mockResolvedValue(retry ? pending : null),
        getLatest: jest.fn().mockResolvedValue(null),
        hasSigned: jest.fn().mockResolvedValue(false),
        insertContract: jest
          .fn()
          .mockImplementation(async (row) => ({ id: 'c-new', ...row })),
        updateContract: jest.fn().mockResolvedValue(undefined),
      };
      const boldsign = {
        isConfigured: jest.fn().mockReturnValue(true),
        sendUsingTemplate: jest.fn().mockResolvedValue({ documentId: 'doc-new' }),
      };
      const hasura = {
        executeQuery: jest.fn().mockImplementation(async (query: string) => {
          if (query.includes('CurrencyByCountry')) {
            return { supported_country_states: [{ currency_code: currency }] };
          }
          return {
            delivery: [],
            representative_commission_grids: [],
          };
        }),
      };
      const service = new AgentContractsService(
        db as never,
        { isRequired: jest.fn().mockResolvedValue(true) } as never,
        { forUser: jest.fn().mockResolvedValue(profile) } as never,
        boldsign as never,
        {} as never,
        {
          get: jest
            .fn()
            .mockReturnValue({ expirationDays: 30, reminderIntervalDays: 3 }),
        } as never,
        new AgentContractCommissionService(hasura as never)
      );

      await service.ensureForUser('u1', { language, ...completeDetails });

      expect(boldsign.sendUsingTemplate).toHaveBeenCalledTimes(1);
      const sent = boldsign.sendUsingTemplate.mock.calls[0][0];
      expect(sent.templateId).toBe(
        AGENT_CONTRACT_TEMPLATES[
          language === 'fr' ? 'representative_fr' : 'representative_en'
        ].boldsignTemplateId
      );
      expect(
        sent.existingFormFields.filter(
          (field: { id: string }) => field.id === 'rep_commission'
        )
      ).toEqual([{ id: 'rep_commission', value: '10' }]);
    }
  );
});
