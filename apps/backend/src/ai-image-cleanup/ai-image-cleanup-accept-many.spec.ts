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

import { AiImageCleanupService } from './ai-image-cleanup.service';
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
});
