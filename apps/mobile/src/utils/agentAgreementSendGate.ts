export type AgentAgreementFieldNeeds = {
  needsNationality: boolean;
  needsIdDetails: boolean;
  needsActivity: boolean;
};

export type AgentAgreementDetailDraft = {
  nationality: string;
  idType: string;
  idNumber: string;
  idIssueDate: string;
  idExpiryDate: string;
  activity: string;
};

export function canSendAgentAgreement(
  status: { missingEmail?: boolean } | null,
  draft: AgentAgreementDetailDraft,
  needs: AgentAgreementFieldNeeds
): boolean {
  if (!status || status.missingEmail) return false;
  if (needs.needsNationality && !draft.nationality.trim()) return false;
  if (needs.needsIdDetails && !hasAgentAgreementIdDetails(draft)) return false;
  if (needs.needsActivity && !draft.activity) return false;
  return true;
}

export function hasAgentAgreementIdDetails(
  draft: AgentAgreementDetailDraft
): boolean {
  if (!draft.idType || !draft.idNumber.trim()) return false;
  const issueDate = draft.idIssueDate.trim();
  const expiryDate = draft.idExpiryDate.trim();
  if (!isIsoDate(issueDate) || !isIsoDate(expiryDate)) return false;
  return expiryDate >= issueDate;
}

export function isIsoDate(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value.trim());
}

export function agentAgreementEnsureBody(
  language: 'en' | 'fr',
  needs: AgentAgreementFieldNeeds,
  draft: AgentAgreementDetailDraft
) {
  return {
    language,
    nationality: needs.needsNationality
      ? draft.nationality.trim() || undefined
      : undefined,
    idType: needs.needsIdDetails ? draft.idType || undefined : undefined,
    idNumber: needs.needsIdDetails
      ? draft.idNumber.trim() || undefined
      : undefined,
    idIssueDate: needs.needsIdDetails
      ? draft.idIssueDate.trim() || undefined
      : undefined,
    idExpiryDate: needs.needsIdDetails
      ? draft.idExpiryDate.trim() || undefined
      : undefined,
    activity: needs.needsActivity ? draft.activity || undefined : undefined,
  };
}

/** Map the agent's saved focus to the activity locked on the agreement. */
export function savedAgentAgreementActivity(
  agent?: {
    focus?: string | null;
    focus_confirmed_at?: string | null;
  } | null
): 'business_development' | 'courier' | 'both' | null {
  if (!agent) return null;
  // These values are never the database default, including for agents who
  // chose their focus before focus_confirmed_at was introduced.
  if (agent.focus === 'commercial') return 'business_development';
  if (agent.focus === 'delivery') return 'courier';
  // 'both' is also the default for agents who were never asked.
  if (agent.focus === 'both' && agent.focus_confirmed_at !== null)
    return 'both';
  return null;
}
