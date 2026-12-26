import type { BoldSignExistingFormField } from '../business-contracts/boldsign-merchant-form-fields';
import type { AgentContractTemplateKey } from './agent-contract-templates';

export type AgentContractActivity =
  | 'business_development'
  | 'courier'
  | 'both';

export interface AgentContractPrefill {
  contractNumber?: string | null;
  firstName?: string | null;
  lastName?: string | null;
  fullName?: string | null;
  address?: string | null;
  phone?: string | null;
  email?: string | null;
  nationality?: string | null;
  referredBy?: string | null;
  idType?: string | null;
  idNumber?: string | null;
  idIssueDate?: string | null;
  idExpiryDate?: string | null;
  country?: string | null;
  city?: string | null;
  activity?: AgentContractActivity | null;
  repCommission?: string | null;
  deliveryBase?: string | null;
  revenuePerKm?: string | null;
  agentCode?: string | null;
}

const TEXT_FIELDS: Array<{
  key: keyof AgentContractPrefill;
  ids: string[];
}> = [
  { key: 'contractNumber', ids: ['contract_id_number'] },
  { key: 'lastName', ids: ['rep_last_name'] },
  { key: 'firstName', ids: ['rep_first_name'] },
  { key: 'fullName', ids: ['rep_full_name'] },
  { key: 'address', ids: ['rep_address'] },
  { key: 'phone', ids: ['rep_phone1'] },
  { key: 'email', ids: ['rep_email', 'rep_email_page4'] },
  { key: 'nationality', ids: ['rep_nationality'] },
  { key: 'idType', ids: ['rep_id_type'] },
  { key: 'idNumber', ids: ['rep_id_number'] },
  { key: 'idIssueDate', ids: ['rep_id_issue_date'] },
  { key: 'idExpiryDate', ids: ['rep_id_expiration_date'] },
  { key: 'country', ids: ['rep_country_of_activities'] },
  { key: 'city', ids: ['rep_city_of_activities'] },
  { key: 'deliveryBase', ids: ['delivery_base'] },
  { key: 'revenuePerKm', ids: ['revenue_per_km'] },
  { key: 'agentCode', ids: ['rep_referral_number'] },
];

const ACTIVITY_IDS: Record<AgentContractActivity, string> = {
  business_development: 'activity_business_development',
  courier: 'activity_courier',
  both: 'activity_both',
};

export function referredByPrefill(referralCode?: string | null): string {
  return referralCode?.trim() || 'N/A';
}

export function buildAgentContractFormFields(
  _key: AgentContractTemplateKey,
  input: AgentContractPrefill
): BoldSignExistingFormField[] {
  const fields: BoldSignExistingFormField[] = [];
  TEXT_FIELDS.forEach((field) => pushText(fields, field.ids, textValue(input, field.key)));
  // The representative templates print the % sign after rep_commission.
  // Always fill this field, including when a caller omits the value.
  const commission = (input.repCommission ?? '').replace(/[%\s]/g, '');
  pushText(
    fields,
    ['rep_commission'],
    /^\d+(\.\d+)?$/.test(commission) ? commission : '10'
  );
  pushText(fields, ['referred_by'], referredByPrefill(input.referredBy));
  pushActivity(fields, input.activity);
  return fields;
}

function textValue(
  input: AgentContractPrefill,
  key: keyof AgentContractPrefill
): string | null {
  const value = input[key];
  return typeof value === 'string' ? value : null;
}

function pushText(
  fields: BoldSignExistingFormField[],
  ids: string[],
  value?: string | null
): void {
  const trimmed = value?.trim();
  if (!trimmed) return;
  ids.forEach((id) => fields.push({ id, value: trimmed }));
}

function pushActivity(
  fields: BoldSignExistingFormField[],
  activity?: AgentContractActivity | null
): void {
  if (!activity || !ACTIVITY_IDS[activity]) return;
  (Object.keys(ACTIVITY_IDS) as AgentContractActivity[]).forEach((choice) => {
    fields.push({
      id: ACTIVITY_IDS[choice],
      value: choice === activity ? 'on' : 'off',
      isReadOnly: true,
    });
  });
}
