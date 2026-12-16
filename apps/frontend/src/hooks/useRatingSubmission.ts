import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useApiClient } from './useApiClient';
import type {
  OrderRatingEligibility,
  OrderRatingEligibilityItem,
} from './useOrderRatingEligibility';

export type RatingMode = 'agent' | 'item' | 'client';

export interface RatingEntry {
  rating: number;
  comment: string;
}

interface CreateRatingBody {
  orderId: string;
  ratingType: 'client_to_agent' | 'client_to_item' | 'agent_to_client';
  ratedEntityType: 'agent' | 'client' | 'item';
  ratedEntityId: string;
  rating: number;
  comment?: string;
  isPublic: boolean;
}

interface BuildBodiesInput {
  orderId: string;
  mode: RatingMode;
  eligibility: OrderRatingEligibility | null;
  singleEntry: RatingEntry;
  itemEntries: Record<string, RatingEntry>;
  unratedItems: OrderRatingEligibilityItem[];
}

export const EMPTY_RATING_ENTRY: RatingEntry = { rating: 0, comment: '' };
const SUCCESS_CLOSE_DELAY_MS = 1500;

const toBody = (
  orderId: string,
  target: Pick<
    CreateRatingBody,
    'ratingType' | 'ratedEntityType' | 'ratedEntityId'
  >,
  entry: RatingEntry
): CreateRatingBody => ({
  orderId,
  ...target,
  rating: entry.rating,
  comment: entry.comment || undefined,
  isPublic: true,
});

const buildSingleBody = (input: BuildBodiesInput): CreateRatingBody[] => {
  const { orderId, mode, eligibility, singleEntry } = input;
  if (singleEntry.rating <= 0) return [];
  if (mode === 'agent' && eligibility?.agentId) {
    return [
      toBody(
        orderId,
        {
          ratingType: 'client_to_agent',
          ratedEntityType: 'agent',
          ratedEntityId: eligibility.agentId,
        },
        singleEntry
      ),
    ];
  }
  if (mode === 'client' && eligibility?.clientId) {
    return [
      toBody(
        orderId,
        {
          ratingType: 'agent_to_client',
          ratedEntityType: 'client',
          ratedEntityId: eligibility.clientId,
        },
        singleEntry
      ),
    ];
  }
  return [];
};

export const buildRatingBodies = (
  input: BuildBodiesInput
): CreateRatingBody[] => {
  if (input.mode !== 'item') return buildSingleBody(input);
  return input.unratedItems
    .map((item) => ({
      item,
      entry: input.itemEntries[item.id] ?? EMPTY_RATING_ENTRY,
    }))
    .filter(({ entry }) => entry.rating > 0)
    .map(({ item, entry }) =>
      toBody(
        input.orderId,
        {
          ratingType: 'client_to_item',
          ratedEntityType: 'item',
          ratedEntityId: item.id,
        },
        entry
      )
    );
};

const isDuplicateRatingError = (message: string): boolean =>
  /already (rated|exists)|duplicate/i.test(message);

export interface UseRatingSubmissionParams {
  orderId: string;
  mode: RatingMode;
  eligibility: OrderRatingEligibility | null;
  onClose: () => void;
  onRatingSubmitted?: () => void;
}

export const useRatingSubmission = ({
  orderId,
  mode,
  eligibility,
  onClose,
  onRatingSubmitted,
}: UseRatingSubmissionParams) => {
  const { t } = useTranslation();
  const apiClient = useApiClient();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);
  const [singleEntry, setSingleEntry] =
    useState<RatingEntry>(EMPTY_RATING_ENTRY);
  const [itemEntries, setItemEntries] = useState<Record<string, RatingEntry>>(
    {}
  );
  // Items saved during this session, so a retry after a partial failure never
  // resubmits (and never double-rates) already-saved items.
  const [savedItemIds, setSavedItemIds] = useState<Set<string>>(new Set());

  const unratedItems = (eligibility?.items ?? []).filter(
    (i) => !i.rated && !savedItemIds.has(i.id)
  );
  const bodies = buildRatingBodies({
    orderId,
    mode,
    eligibility,
    singleEntry,
    itemEntries,
    unratedItems,
  });

  const reset = () => {
    setSingleEntry(EMPTY_RATING_ENTRY);
    setItemEntries({});
    setSavedItemIds(new Set());
    setError(null);
    setSuccess(false);
  };

  const submitOne = async (
    body: CreateRatingBody
  ): Promise<{ ok: boolean; message: string }> => {
    try {
      const response = await apiClient!.post('/ratings', body);
      if (response.data.success) return { ok: true, message: '' };
      const message = response.data.message || '';
      return { ok: isDuplicateRatingError(message), message };
    } catch (err: any) {
      const message = err.response?.data?.message || err.message || '';
      return { ok: isDuplicateRatingError(message), message };
    }
  };

  const submitAll = async (): Promise<string[]> => {
    const failures: string[] = [];
    for (const body of bodies) {
      const { ok, message } = await submitOne(body);
      if (ok && mode === 'item') {
        setSavedItemIds((prev) => new Set(prev).add(body.ratedEntityId));
      }
      if (!ok) failures.push(message);
    }
    return failures;
  };

  const submit = async () => {
    if (!apiClient) return;
    setLoading(true);
    setError(null);
    const failures = await submitAll();
    setLoading(false);
    if (failures.length > 0) {
      setError(
        failures[0] || t('rating.dialog.submitError', 'Failed to submit rating')
      );
      return;
    }
    setSuccess(true);
    setTimeout(() => {
      reset();
      onClose();
      onRatingSubmitted?.();
    }, SUCCESS_CLOSE_DELAY_MS);
  };

  const close = () => {
    if (loading) return;
    const hadPartialSave = savedItemIds.size > 0;
    reset();
    onClose();
    if (hadPartialSave) onRatingSubmitted?.();
  };

  const setItemEntry = (itemId: string, patch: Partial<RatingEntry>) =>
    setItemEntries((prev) => ({
      ...prev,
      [itemId]: { ...(prev[itemId] ?? EMPTY_RATING_ENTRY), ...patch },
    }));

  return {
    loading,
    error,
    success,
    singleEntry,
    setSingleEntry,
    itemEntries,
    setItemEntry,
    unratedItems,
    canSubmit: bodies.length > 0,
    submit,
    close,
  };
};
