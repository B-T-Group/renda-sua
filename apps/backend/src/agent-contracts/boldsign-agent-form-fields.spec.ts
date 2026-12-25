import { AGENT_CONTRACT_TEMPLATES } from './agent-contract-templates';
import {
  buildAgentContractFormFields,
  referredByPrefill,
} from './boldsign-agent-form-fields';

describe('buildAgentContractFormFields', () => {
  const sample = {
    contractNumber: 'AGT-1',
    firstName: 'Ada',
    lastName: 'Lovelace',
    fullName: 'Ada Lovelace',
    nationality: 'Cameroonian',
    phone: '+237600000000',
    email: 'ada@example.com',
    referredBy: 'REC1',
    country: 'Cameroon',
    address: '1 Main',
    city: 'Douala',
    idNumber: 'ID9',
    agentCode: 'AG42',
    repCommission: '10%',
    deliveryBase: '80%',
    revenuePerKm: '80%',
    activity: 'courier' as const,
  };

  it('maps both language templates onto the aligned BoldSign field ids', () => {
    for (const template of Object.values(AGENT_CONTRACT_TEMPLATES)) {
      const fields = buildAgentContractFormFields(template.key, sample);
      expect(fields).toEqual(
        expect.arrayContaining([
          { id: 'rep_last_name', value: 'Lovelace' },
          { id: 'rep_first_name', value: 'Ada' },
          { id: 'rep_phone1', value: sample.phone },
          { id: 'referred_by', value: 'REC1' },
          { id: 'rep_commission', value: '10%' },
          { id: 'rep_referral_number', value: 'AG42' },
        ])
      );
      expect(fields.some((field) => field.id.startsWith('Initial'))).toBe(false);
      expect(fields.some((field) => field.id.startsWith('Signature'))).toBe(
        false
      );
      expect(fields.some((field) => field.id.startsWith('DatePicker'))).toBe(
        false
      );
    }
  });

  it('prefills N/A when the recruiter code is empty and skips empty names', () => {
    const fields = buildAgentContractFormFields('representative_en', {
      ...sample,
      firstName: '  ',
      referredBy: referredByPrefill(''),
    });
    expect(fields.some((field) => field.id === 'rep_first_name')).toBe(false);
    expect(fields).toEqual(
      expect.arrayContaining([{ id: 'referred_by', value: 'N/A' }])
    );
    expect(fields.some((field) => field.id === 'referral_code')).toBe(false);
  });

  it('locks the chosen activity checkbox and leaves the others off', () => {
    const fields = buildAgentContractFormFields('representative_fr', sample);
    expect(fields).toEqual(
      expect.arrayContaining([
        { id: 'activity_courier', value: 'on', isReadOnly: true },
        { id: 'activity_business_development', value: 'off', isReadOnly: true },
        { id: 'activity_both', value: 'off', isReadOnly: true },
      ])
    );
  });
});
