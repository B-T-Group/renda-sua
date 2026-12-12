jest.mock('../notifications/notifications.service', () => ({
  NotificationsService: class NotificationsService {},
}));
jest.mock('../item-ai-review/item-ai-review.service', () => ({
  ItemAiReviewService: class ItemAiReviewService {},
}));
jest.mock('../rental-listing-ai-review/rental-listing-ai-review.service', () => ({
  RentalListingAiReviewService: class RentalListingAiReviewService {},
}));
jest.mock('../ai/ai.service', () => ({
  AiService: class AiService {},
}));
jest.mock('./rembg-cleanup.service', () => ({
  RembgCleanupService: class RembgCleanupService {},
}));
jest.mock('../business-tokens/business-tokens.service', () => ({
  BusinessTokensService: class BusinessTokensService {},
}));

import { AiImageCleanupService, REVIEW_QUEUE_CAP } from './ai-image-cleanup.service';
import * as Q from './ai-image-cleanup.queries';

function createService() {
  const hasura = { executeQuery: jest.fn(), executeMutation: jest.fn().mockResolvedValue({}) };
  const itemAiReview = { resumeReviewAfterCleanup: jest.fn().mockResolvedValue(undefined) };
  const service = new AiImageCleanupService(
    hasura as any,
    {} as any,
    {} as any,
    {} as any,
    {} as any,
    { registerLocalHandler: jest.fn(), enqueueJob: jest.fn() } as any,
    {} as any,
    {} as any,
    {} as any,
    {} as any,
    itemAiReview as any,
    { resumeReviewsForRentalItem: jest.fn() } as any,
    {} as any
  );
  jest
    .spyOn(service as any, 'requireBusinessContext')
    .mockResolvedValue({ businessId: 'b1', userId: 'u1' });
  jest.spyOn(service as any, 'trackEvent').mockResolvedValue(undefined);
  return { service, hasura, itemAiReview };
}

function row(id: string, status = 'ready', business = 'b1') {
  return {
    id,
    job_id: 'job-1',
    status,
    kind: 'ai',
    confidence_tier: 'high',
    job: { id: 'job-1', business_id: business },
  };
}

describe('acceptManyResults', () => {
  it('applies every ready photo and checks the job once', async () => {
    const { service, hasura } = createService();
    hasura.executeQuery.mockImplementation(async (q: string) => {
      if (q === Q.GET_RESULTS_BY_IDS) return { ai_image_cleanup_results: [row('a'), row('b'), row('c', 'accepted')] };
      return { ai_image_cleanup_jobs_by_pk: { id: 'job-1', status: 'ready_for_review', item_id: 'i1', results: [{ status: 'accepted' }] } };
    });
    const apply = jest.spyOn(service, 'applyEnhancement').mockResolvedValue(true as any);
    const complete = jest.spyOn(service as any, 'maybeCompleteJob').mockResolvedValue(undefined);
    const out = await service.acceptManyResults(['a', 'b', 'c', 'missing']);
    expect(apply).toHaveBeenCalledTimes(2);
    expect(out.accepted).toEqual(['a', 'b']);
    expect(out.failed).toEqual([
      { id: 'c', error: 'NOT_READY' },
      { id: 'missing', error: 'NOT_FOUND' },
    ]);
    expect(complete).toHaveBeenCalledTimes(1);
  });

  it('refuses photos from another business', async () => {
    const { service, hasura } = createService();
    hasura.executeQuery.mockResolvedValue({ ai_image_cleanup_results: [row('a', 'ready', 'other')] });
    await expect(service.acceptManyResults(['a'])).rejects.toMatchObject({ status: 403 });
  });

  it('rejects an empty or oversized list', async () => {
    const { service } = createService();
    await expect(service.acceptManyResults([])).rejects.toMatchObject({ status: 400 });
    const many = Array.from({ length: 51 }, (_, i) => `id-${i}`);
    await expect(service.acceptManyResults(many)).rejects.toMatchObject({ status: 400 });
    await expect(service.acceptManyResults(['', ''])).rejects.toMatchObject({ status: 400 });
  });

  it('does not mark a photo the apply step refused or that threw', async () => {
    const { service, hasura } = createService();
    hasura.executeQuery.mockResolvedValue({
      ai_image_cleanup_results: [row('a'), row('b')],
    });
    const apply = jest
      .spyOn(service, 'applyEnhancement')
      .mockResolvedValueOnce(false as any)
      .mockRejectedValueOnce(new Error('s3 down'))
      .mockResolvedValue(true as any);
    const complete = jest.spyOn(service as any, 'maybeCompleteJob').mockResolvedValue(undefined);
    const out = await service.acceptManyResults(['a', 'b', 'b', '']);
    expect(apply).toHaveBeenCalledTimes(2);
    expect(out).toEqual({
      success: false,
      accepted: [],
      failed: [
        { id: 'a', error: 'NOT_APPLIED' },
        { id: 'b', error: 'APPLY_FAILED' },
      ],
    });
    expect(hasura.executeMutation).not.toHaveBeenCalled();
    expect(complete).not.toHaveBeenCalled();
  });

  it('keeps going when one photo throws and completes that job once', async () => {
    const { service, hasura } = createService();
    hasura.executeQuery.mockResolvedValue({
      ai_image_cleanup_results: [row('a'), row('b', 'ready', 'b1')],
    });
    jest
      .spyOn(service, 'applyEnhancement')
      .mockRejectedValueOnce(new Error('s3 down'))
      .mockResolvedValue(true as any);
    const complete = jest.spyOn(service as any, 'maybeCompleteJob').mockResolvedValue(undefined);
    const out = await service.acceptManyResults(['a', 'b']);
    expect(out.success).toBe(false);
    expect(out.accepted).toEqual(['b']);
    expect(out.failed).toEqual([{ id: 'a', error: 'APPLY_FAILED' }]);
    const marked = hasura.executeMutation.mock.calls.map((call) => call[1]?.id);
    expect(marked).toEqual(['b']);
    expect(complete).toHaveBeenCalledTimes(1);
    expect(complete).toHaveBeenCalledWith('job-1');
  });

  it('refuses the whole batch when a result has no owning job', async () => {
    const { service } = createService();
    const orphan = { ...row('a'), job: undefined };
    (service as any).hasura.executeQuery.mockResolvedValue({
      ai_image_cleanup_results: [orphan],
    });
    const apply = jest.spyOn(service, 'applyEnhancement');
    await expect(service.acceptManyResults(['a'])).rejects.toMatchObject({ status: 403 });
    expect(apply).not.toHaveBeenCalled();
  });
});

describe('failed photos do not hold the job open', () => {
  it('moves a job with only accepted + failed results to failed and resumes AI review', async () => {
    const { service, hasura, itemAiReview } = createService();
    const job = (status: string) => ({
      ai_image_cleanup_jobs_by_pk: {
        id: 'job-1',
        status,
        item_id: 'i1',
        item_variant_id: null,
        results: [{ status: 'accepted' }, { status: 'failed' }],
      },
    });
    hasura.executeQuery
      .mockResolvedValueOnce(job('ready_for_review'))
      .mockResolvedValueOnce(job('failed'));
    await (service as any).maybeCompleteJob('job-1');
    const update = hasura.executeMutation.mock.calls.find((c: any[]) => c[0] === Q.UPDATE_JOB);
    expect(update[1]._set.status).toBe('failed');
    expect(itemAiReview.resumeReviewAfterCleanup).toHaveBeenCalledWith('i1');
  });

  it('keeps the job open while a ready photo still waits', async () => {
    const { service, hasura } = createService();
    hasura.executeQuery.mockResolvedValue({
      ai_image_cleanup_jobs_by_pk: { id: 'job-1', status: 'ready_for_review', results: [{ status: 'ready' }, { status: 'failed' }] },
    });
    await (service as any).maybeCompleteJob('job-1');
    expect(hasura.executeMutation).not.toHaveBeenCalled();
  });

  it('keeps the job open while a photo is still queued', async () => {
    const { service, hasura, itemAiReview } = createService();
    hasura.executeQuery.mockResolvedValue({
      ai_image_cleanup_jobs_by_pk: {
        id: 'job-1',
        status: 'processing',
        results: [{ status: 'accepted' }, { status: 'queued' }],
      },
    });
    await (service as any).maybeCompleteJob('job-1');
    expect(hasura.executeMutation).not.toHaveBeenCalled();
    expect(itemAiReview.resumeReviewAfterCleanup).not.toHaveBeenCalled();
  });

  it('completes a job whose photos were all accepted and still resumes review', async () => {
    const { service, hasura, itemAiReview } = createService();
    const job = (status: string) => ({
      ai_image_cleanup_jobs_by_pk: {
        id: 'job-1',
        status,
        item_id: 'i1',
        item_variant_id: null,
        results: [{ status: 'accepted' }, { status: 'accepted' }],
      },
    });
    hasura.executeQuery.mockResolvedValueOnce(job('ready_for_review')).mockResolvedValueOnce(job('completed'));
    await (service as any).maybeCompleteJob('job-1');
    const update = hasura.executeMutation.mock.calls.find((c: any[]) => c[0] === Q.UPDATE_JOB);
    expect(update[1]._set.status).toBe('completed');
    expect(itemAiReview.resumeReviewAfterCleanup).toHaveBeenCalledWith('i1');
  });

  it('still closes the job when resuming AI review throws', async () => {
    const { service, hasura, itemAiReview } = createService();
    const job = (status: string) => ({
      ai_image_cleanup_jobs_by_pk: {
        id: 'job-1',
        status,
        item_id: 'i1',
        item_variant_id: null,
        results: [{ status: 'accepted' }],
      },
    });
    hasura.executeQuery.mockResolvedValueOnce(job('ready_for_review')).mockResolvedValueOnce(job('completed'));
    itemAiReview.resumeReviewAfterCleanup.mockRejectedValue(new Error('review down'));
    await expect((service as any).maybeCompleteJob('job-1')).resolves.toBeUndefined();
    const update = hasura.executeMutation.mock.calls.find((c: any[]) => c[0] === Q.UPDATE_JOB);
    expect(update[1]._set.status).toBe('completed');
  });
});

describe('getReviewQueue', () => {
  it('does not load items when nothing is waiting', async () => {
    const { service, hasura } = createService();
    hasura.executeQuery.mockResolvedValue({
      ai_image_cleanup_jobs: null,
      proposal_items: null,
    });
    const out = await service.getReviewQueue({ limit: 20, offset: 0 });
    expect(out.items).toEqual([]);
    expect(out.counts).toEqual({ total: 0, ready: 0, in_progress: 0, needs_attention: 0 });
    expect(hasura.executeQuery).toHaveBeenCalledTimes(1);
    expect(hasura.executeQuery).toHaveBeenCalledWith(Q.GET_REVIEW_QUEUE_SOURCES, {
      businessId: 'b1',
      cap: REVIEW_QUEUE_CAP,
    });
    expect(Q.GET_REVIEW_QUEUE_SOURCES).toContain('order_by: { updated_at: desc }');
    expect(Q.GET_REVIEW_QUEUE_SOURCES).toContain('business_id: { _eq: $businessId }');
    expect(Q.GET_REVIEW_QUEUE_SOURCES).toContain('item_variant_id: { _is_null: true }');
  });

  it('drops an item that belongs to another business', async () => {
    const { service, hasura } = createService();
    hasura.executeQuery.mockImplementation(async (q: string) => {
      if (q === Q.GET_REVIEW_QUEUE_SOURCES) {
        return {
          ai_image_cleanup_jobs: [{
            id: 'j1',
            item_id: 'i1',
            status: 'ready_for_review',
            updated_at: '2026-12-11T10:00:00.000Z',
            results: [{
              id: 'r1',
              job_id: 'j1',
              status: 'ready',
              kind: 'ai',
              original_image_url: 'https://x/o.jpg',
              cleaned_image_url: 'https://x/c.jpg',
              confidence_tier: 'high',
            }],
          }],
          proposal_items: [{ id: 'i1' }],
        };
      }
      return {
        items: [{
          id: 'i1',
          name: 'Foreign',
          business_id: 'other',
          moderation_status: 'pending',
          updated_at: '2026-12-11T10:00:00.000Z',
        }],
      };
    });
    const out = await service.getReviewQueue({ limit: 20, offset: 0 });
    expect(out.items).toEqual([]);
    expect(out.ready_photo_count).toBe(0);
    expect(out.looks_right_result_ids).toEqual([]);
  });
});
