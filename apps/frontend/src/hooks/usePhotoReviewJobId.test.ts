import { rentalPhotoReviewJob } from './usePhotoReviewJobId';
import type { AiImageCleanupPendingData } from './useAiImageCleanup';

const job = (id: string, imageId: string, status = 'ready_for_review') => ({
  id,
  item_id: 'i',
  status,
  results: [{ id: `r-${id}`, status: 'ready', rental_item_image_id: imageId }],
});

const page = (
  jobs: AiImageCleanupPendingData['jobs'],
  hasMore: boolean
): AiImageCleanupPendingData => ({ jobs, pendingResultCount: jobs.length, hasMore });

describe('rentalPhotoReviewJob', () => {
  it('finds a rental job that is past the first page', async () => {
    const getPending = jest
      .fn()
      .mockResolvedValueOnce(page([job('a', 'x')], true))
      .mockResolvedValueOnce(page([job('b', 'img-1')], false));
    await expect(rentalPhotoReviewJob(getPending, ['img-1'])).resolves.toBe('b');
    expect(getPending).toHaveBeenNthCalledWith(2, { limit: 50, offset: 50 });
  });

  it('stops when there are no more pages', async () => {
    const getPending = jest.fn().mockResolvedValue(page([job('a', 'x')], false));
    await expect(rentalPhotoReviewJob(getPending, ['img-1'])).resolves.toBeNull();
    expect(getPending).toHaveBeenCalledTimes(1);
  });

  it('ignores jobs that are not ready for review', async () => {
    const getPending = jest
      .fn()
      .mockResolvedValue(page([job('a', 'img-1', 'processing')], false));
    await expect(rentalPhotoReviewJob(getPending, ['img-1'])).resolves.toBeNull();
  });

  it('gives up after the page cap and on errors', async () => {
    const endless = jest.fn().mockResolvedValue(page([job('a', 'x')], true));
    await expect(rentalPhotoReviewJob(endless, ['img-1'])).resolves.toBeNull();
    expect(endless).toHaveBeenCalledTimes(6);
    const boom = jest.fn().mockRejectedValue(new Error('x'));
    await expect(rentalPhotoReviewJob(boom, ['img-1'])).resolves.toBeNull();
  });
});
