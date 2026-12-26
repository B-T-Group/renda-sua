import { describe, expect, it } from 'vitest';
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

describe('agent agreement send gate (mobile)', () => {
  it('accepts padded ISO dates and rejects inverted or non-ISO dates', () => {
    expect(
      hasAgentAgreementIdDetails({
        ...complete,
        idIssueDate: ' 2020-01-15 ',
        idExpiryDate: ' 2030-01-15 ',
      })
    ).toBe(true);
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
        idIssueDate: '15/01/2020',
        idExpiryDate: '15/01/2030',
      })
    ).toBe(false);
  });

  it('blocks send when a required field is missing', () => {
    expect(canSendAgentAgreement(null, complete, needs)).toBe(false);
    expect(
      canSendAgentAgreement({ missingEmail: true }, complete, needs)
    ).toBe(false);
    expect(
      canSendAgentAgreement(
        { missingEmail: false },
        { ...complete, idNumber: '   ' },
        needs
      )
    ).toBe(false);
    expect(
      canSendAgentAgreement({ missingEmail: false }, complete, needs)
    ).toBe(true);
  });

  it('trims dates in the ensure payload', () => {
    expect(
      agentAgreementEnsureBody('en', needs, {
        ...complete,
        idIssueDate: ' 2020-01-15 ',
        idExpiryDate: ' 2030-01-15 ',
      })
    ).toMatchObject({
      idIssueDate: '2020-01-15',
      idExpiryDate: '2030-01-15',
    });
  });
});
