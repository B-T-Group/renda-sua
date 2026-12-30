import { ItemAiReviewModelService } from './item-ai-review-model.service';

it('returns the photo quality verdict from the same review call, for reviewed images only', async () => {
  const complete = jest.fn(async () => ({ model: 'm', usage: {}, text: JSON.stringify({ decision: 'approve', reason: 'ok',
    photoQuality: [{ imageId: 'a', contentScore: 30, imageKind: 'screenshot' }, { imageId: 'foreign', imageKind: 'collage' }] }) }));
  const s = new ItemAiReviewModelService({ get: () => undefined } as any, { resolveModel: () => 'm', complete } as any);
  const { result } = await s.reviewItem({ name: 'n', description: 'd', price: 1, currency: 'XAF', item_images: [{ id: 'a', image_url: 'https://x/a.jpg' }] } as any);
  expect(complete).toHaveBeenCalledTimes(1);
  expect(result.decision).toBe('approve');
  expect(result.photoQuality).toEqual([expect.objectContaining({ imageId: 'a', issues: ['screenshot'] })]);
});

it('keeps photo verdicts for the first three shown images only', async () => {
  const complete = jest.fn(async () => ({ model: 'm', usage: {}, text: JSON.stringify({
    decision: 'approve', reason: 'ok',
    photoQuality: [
      { imageId: 'a', imageKind: 'screenshot' },
      { imageId: 'd', imageKind: 'collage' },
    ],
  }) }));
  const s = new ItemAiReviewModelService({ get: () => undefined } as any, { resolveModel: () => 'm', complete } as any);
  const images = ['a', 'b', 'c', 'd'].map((id) => ({ id, image_url: `https://x/${id}.jpg` }));
  const { result } = await s.reviewItem({ name: 'n', description: 'd', price: 1, currency: 'XAF', item_images: images } as any);
  expect(result.photoQuality).toEqual([expect.objectContaining({ imageId: 'a', issues: ['screenshot'] })]);
});
