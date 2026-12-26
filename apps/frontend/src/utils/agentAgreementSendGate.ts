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
  if (
    !draft.idType ||
    !draft.idNumber.trim() ||
    !draft.idIssueDate ||
    !draft.idExpiryDate
  ) {
    return false;
  }
  return draft.idExpiryDate >= draft.idIssueDate;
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
      ? draft.idIssueDate || undefined
      : undefined,
    idExpiryDate: needs.needsIdDetails
      ? draft.idExpiryDate || undefined
      : undefined,
    activity: needs.needsActivity ? draft.activity || undefined : undefined,
  };
}
