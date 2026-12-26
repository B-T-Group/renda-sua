import {
  agentAgreementEnsureBody,
  canSendAgentAgreement,
  hasAgentAgreementIdDetails,
} from './agentAgreementSendGate';

const needs = {
  needsNationality: true,
  needsIdDetails: true,
  needsActivity: true,
};

const complete = {
  nationality: 'Cameroonian',
  idType: 'passport',
  idNumber: 'AB123',
  idIssueDate: '2020-01-15',
  idExpiryDate: '2030-01-15',
  activity: 'courier',
};

describe('agent agreement send gate (web)', () => {
  it('blocks send when email is missing or a required field is blank', () => {
    expect(canSendAgentAgreement(null, complete, needs)).toBe(false);
    expect(
      canSendAgentAgreement({ missingEmail: true }, complete, needs)
    ).toBe(false);
    expect(
      canSendAgentAgreement({ missingEmail: false }, { ...complete, nationality: '  ' }, needs)
    ).toBe(false);
    expect(
      canSendAgentAgreement({ missingEmail: false }, { ...complete, activity: '' }, needs)
    ).toBe(false);
  });

  it('rejects inverted ID dates and accepts an expiry on the issue day', () => {
    expect(
      hasAgentAgreementIdDetails({
        ...complete,
        idIssueDate: '2030-01-15',
        idExpiryDate: '2020-01-15',
      })
    ).toBe(false);
    expect(
      hasAgentAgreementIdDetails({
        ...complete,
        idIssueDate: '2026-12-26',
        idExpiryDate: '2026-12-26',
      })
    ).toBe(true);
    expect(
      canSendAgentAgreement({ missingEmail: false }, complete, needs)
    ).toBe(true);
  });

  it('omits ID fields the status no longer asks for', () => {
    expect(
      agentAgreementEnsureBody('fr', { ...needs, needsIdDetails: false }, complete)
    ).toEqual({
      language: 'fr',
      nationality: 'Cameroonian',
      idType: undefined,
      idNumber: undefined,
      idIssueDate: undefined,
      idExpiryDate: undefined,
      activity: 'courier',
    });
  });
});
