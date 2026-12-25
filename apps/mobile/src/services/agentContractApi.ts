import { api } from './apiClient';

export const AGENT_CONTRACT_ID_TYPES = [
  'id_card',
  'passport',
  'driver_license',
] as const;

export type AgentContractIdType = (typeof AGENT_CONTRACT_ID_TYPES)[number];

export const AGENT_CONTRACT_ACTIVITIES = [
  'business_development',
  'courier',
  'both',
] as const;

export type AgentContractActivity = (typeof AGENT_CONTRACT_ACTIVITIES)[number];

export interface AgentContractEnsureBody {
  language?: 'en' | 'fr';
  nationality?: string;
  idType?: string;
  idNumber?: string;
  idIssueDate?: string;
  idExpiryDate?: string;
  activity?: AgentContractActivity;
}

export interface AgentContractLanguageNeeds {
  needsNationality: boolean;
  needsIdNumber: boolean;
  needsIdDetails?: boolean;
  needsActivity?: boolean;
}

export interface AgentContractStatus {
  required: boolean;
  signed: boolean;
  status: string | null;
  templateKey: string | null;
  language?: 'en' | 'fr';
  byLanguage?: Record<'en' | 'fr', AgentContractLanguageNeeds>;
  needsNationality: boolean;
  needsIdNumber: boolean;
  needsIdDetails?: boolean;
  needsActivity?: boolean;
  missingPhone: boolean;
  missingEmail: boolean;
  signerEmail: string | null;
}

interface StatusResponse {
  success: boolean;
  data: AgentContractStatus;
}

export const agentContractApi = {
  status: () => api.get<StatusResponse>('/agent-contracts/status'),
  ensure: (body: AgentContractEnsureBody) =>
    api.post<StatusResponse>('/agent-contracts/ensure', body),
  resend: () => api.post<StatusResponse>('/agent-contracts/resend', {}),
  refresh: () => api.post<StatusResponse>('/agent-contracts/refresh', {}),
};
