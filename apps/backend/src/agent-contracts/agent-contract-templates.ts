export type AgentContractTemplateKey = 'representative_en' | 'representative_fr';

export interface AgentContractTemplate {
  key: AgentContractTemplateKey;
  locale: 'en' | 'fr';
  boldsignTemplateId: string;
  needsNationality: boolean;
  needsIdNumber: boolean;
  needsIdDetails: boolean;
  needsActivity: boolean;
}

export const AGENT_CONTRACT_TEMPLATES: Record<
  AgentContractTemplateKey,
  AgentContractTemplate
> = {
  representative_en: {
    key: 'representative_en',
    locale: 'en',
    boldsignTemplateId: '41fe7358-919a-46c2-b575-51a813ad195e',
    needsNationality: true,
    needsIdNumber: true,
    needsIdDetails: true,
    needsActivity: true,
  },
  representative_fr: {
    key: 'representative_fr',
    locale: 'fr',
    boldsignTemplateId: '80541011-9884-430e-8a17-243fbd5400eb',
    needsNationality: true,
    needsIdNumber: true,
    needsIdDetails: true,
    needsActivity: true,
  },
};

const COUNTRY_NAMES: Record<string, string> = {
  canada: 'CA',
  cameroun: 'CM',
  cameroon: 'CM',
  gabon: 'GA',
  congo: 'CG',
  togo: 'TG',
  benin: 'BJ',
  bénin: 'BJ',
  "côte d'ivoire": 'CI',
  "cote d'ivoire": 'CI',
  'ivory coast': 'CI',
};

export function normalizeAgentCountry(value?: string | null): string | null {
  const raw = value?.trim();
  if (!raw) return null;
  if (/^[a-z]{2}$/i.test(raw)) return raw.toUpperCase();
  return COUNTRY_NAMES[raw.toLowerCase()] ?? null;
}

export function agentCountryCode(input: {
  country?: string | null;
  addressCountry?: string | null;
}): string | null {
  return (
    normalizeAgentCountry(input.country) ??
    normalizeAgentCountry(input.addressCountry)
  );
}

export function resolveAgentContractTemplate(input: {
  country?: string | null;
  addressCountry?: string | null;
  preferredLanguage?: string | null;
}): AgentContractTemplate {
  const french = (input.preferredLanguage ?? '').toLowerCase().startsWith('fr');
  return AGENT_CONTRACT_TEMPLATES[french ? 'representative_fr' : 'representative_en'];
}

export function agentContractNumber(agentCode?: string | null): string {
  const code = agentCode?.trim();
  return code ? `AGT-${code}` : `AGT-${Date.now().toString(36).toUpperCase()}`;
}
