import { ReelAiReviewService } from './reel-ai-review.service';

describe('ReelAiReviewService', () => {
  const hasura = {
    executeQuery: jest.fn(),
    executeMutation: jest.fn(),
  };
  const config = {
    get: jest.fn(),
  };
  const queue = { enqueue: jest.fn() };
  const model = { review: jest.fn() };

  let service: ReelAiReviewService;

  beforeEach(() => {
    jest.resetAllMocks();
    config.get.mockImplementation((key: string) =>
      key === 'reelAiReview' ? { enabled: true } : undefined
    );
    service = new ReelAiReviewService(
      hasura as never,
      config as never,
      queue as never,
      model as never
    );
  });

  function reviewingReel() {
    return {
      caption: 'Soap',
      subject_type: 'item',
      subject_id: 'item-1',
      market_country: 'CM',
      thumbnail_url: 'https://cdn/t.jpg',
      processing_status: 'ready',
      moderation_status: 'ai_reviewing',
    };
  }

  function mockLoadReel(reel = reviewingReel()) {
    hasura.executeQuery
      .mockResolvedValueOnce({ reels_by_pk: reel })
      .mockResolvedValueOnce({
        items_by_pk: {
          name: 'Soap',
          item_images: [{ image_url: 'https://cdn/p.jpg' }],
        },
      });
  }

  describe('requestReview', () => {
    it('does nothing when AI review is disabled', async () => {
      config.get.mockReturnValue({ enabled: false });

      await service.requestReview('reel-1');

      expect(hasura.executeMutation).not.toHaveBeenCalled();
      expect(queue.enqueue).not.toHaveBeenCalled();
    });

    it('does not enqueue when the pending+ready claim loses', async () => {
      hasura.executeMutation.mockResolvedValueOnce({
        update_reels: { affected_rows: 0 },
      });

      await service.requestReview('reel-1');

      expect(queue.enqueue).not.toHaveBeenCalled();
    });

    it('resets the reel to pending when enqueue fails after a successful claim', async () => {
      hasura.executeMutation
        .mockResolvedValueOnce({ update_reels: { affected_rows: 1 } })
        .mockResolvedValueOnce({});
      queue.enqueue.mockResolvedValueOnce(false);

      await service.requestReview('reel-1');

      expect(hasura.executeMutation).toHaveBeenNthCalledWith(
        2,
        expect.stringContaining('moderation_status:pending'),
        { id: 'reel-1' }
      );
    });
  });

  describe('runReview', () => {
    it('skips without loading the reel when AI review is disabled', async () => {
      config.get.mockReturnValue({ enabled: false });

      await expect(service.runReview('reel-1')).resolves.toEqual({
        success: true,
        skipped: true,
      });
      expect(hasura.executeQuery).not.toHaveBeenCalled();
      expect(model.review).not.toHaveBeenCalled();
    });

    it('skips when the reel is no longer in ai_reviewing', async () => {
      hasura.executeQuery.mockResolvedValueOnce({
        reels_by_pk: { ...reviewingReel(), moderation_status: 'pending' },
      });

      await expect(service.runReview('reel-1')).resolves.toEqual({
        success: true,
        skipped: true,
      });
      expect(model.review).not.toHaveBeenCalled();
    });

    it('sends four Mux moderation frames for a Mux-hosted reel', async () => {
      mockLoadReel({
        ...reviewingReel(),
        video_provider: 'mux',
        mux_playback_id: 'play-1',
        duration_ms: 20000,
      });
      hasura.executeMutation
        .mockResolvedValueOnce({
          insert_reel_ai_reviews_one: { id: 'review-1' },
        })
        .mockResolvedValueOnce({});
      model.review.mockResolvedValueOnce({
        approve: true,
        reason: 'On-topic product ad',
        raw: { decision: 'approve' },
        model: 'luna',
        showsProduct: true,
        policyClean: true,
        issues: [],
      });

      await expect(service.runReview('reel-1')).resolves.toEqual({
        success: true,
      });
      expect(model.review).toHaveBeenCalledWith(
        expect.objectContaining({
          frame_urls: [
            'https://image.mux.com/play-1/thumbnail.jpg?time=3&width=640',
            'https://image.mux.com/play-1/thumbnail.jpg?time=8&width=640',
            'https://image.mux.com/play-1/thumbnail.jpg?time=13&width=640',
            'https://image.mux.com/play-1/thumbnail.jpg?time=17&width=640',
          ],
        })
      );
      expect(hasura.executeMutation).toHaveBeenCalledWith(
        expect.stringContaining('insert_reel_ai_reviews_one'),
        expect.objectContaining({
          object: expect.objectContaining({
            input_snapshot: expect.objectContaining({
              videoProvider: 'mux',
              frameCount: 4,
            }),
          }),
        })
      );
    });

    it('auto-approves when the model returns approve', async () => {
      mockLoadReel();
      hasura.executeMutation
        .mockResolvedValueOnce({
          insert_reel_ai_reviews_one: { id: 'review-1' },
        })
        .mockResolvedValueOnce({});
      model.review.mockResolvedValueOnce({
        approve: true,
        reason: 'On-topic product ad',
        raw: { decision: 'approve' },
        model: 'luna',
        showsProduct: true,
        policyClean: true,
        issues: [],
      });

      await expect(service.runReview('reel-1')).resolves.toEqual({
        success: true,
      });
      expect(hasura.executeMutation).toHaveBeenCalledWith(
        expect.stringContaining('moderation_status:approved'),
        expect.objectContaining({
          reelId: 'reel-1',
          reviewId: 'review-1',
          reason: 'On-topic product ad',
        })
      );
    });

    it('defers when processing is not ready without calling the model', async () => {
      mockLoadReel({ ...reviewingReel(), processing_status: 'queued' });
      hasura.executeMutation
        .mockResolvedValueOnce({
          insert_reel_ai_reviews_one: { id: 'review-1' },
        })
        .mockResolvedValueOnce({})
        .mockResolvedValueOnce({});

      await expect(service.runReview('reel-1')).resolves.toEqual({
        success: true,
        skipped: true,
      });
      expect(model.review).not.toHaveBeenCalled();
      expect(hasura.executeMutation).toHaveBeenCalledWith(
        expect.stringContaining('status:skipped'),
        expect.objectContaining({ reason: 'Processing not ready' })
      );
    });

    it('defers when the subject is missing without calling the model', async () => {
      hasura.executeQuery.mockResolvedValueOnce({
        reels_by_pk: { ...reviewingReel(), subject_type: '', subject_id: '' },
      });
      hasura.executeMutation
        .mockResolvedValueOnce({
          insert_reel_ai_reviews_one: { id: 'review-1' },
        })
        .mockResolvedValueOnce({})
        .mockResolvedValueOnce({});

      await expect(service.runReview('reel-1')).resolves.toEqual({
        success: true,
        skipped: true,
      });
      expect(model.review).not.toHaveBeenCalled();
      expect(hasura.executeMutation).toHaveBeenCalledWith(
        expect.stringContaining('status:skipped'),
        expect.objectContaining({ reason: 'Missing subject' })
      );
    });

    it('resets pending when the review row cannot be created', async () => {
      mockLoadReel();
      hasura.executeMutation
        .mockResolvedValueOnce({ insert_reel_ai_reviews_one: null })
        .mockResolvedValueOnce({});

      await expect(service.runReview('reel-1')).resolves.toEqual({
        success: false,
        error: 'Failed to create reel AI review',
      });
      expect(model.review).not.toHaveBeenCalled();
      expect(hasura.executeMutation).toHaveBeenCalledWith(
        expect.stringContaining('moderation_status:pending'),
        { id: 'reel-1' }
      );
    });

    it('defers when thumbnail is missing without calling the model', async () => {
      mockLoadReel({ ...reviewingReel(), thumbnail_url: null });
      hasura.executeMutation
        .mockResolvedValueOnce({
          insert_reel_ai_reviews_one: { id: 'review-1' },
        })
        .mockResolvedValueOnce({})
        .mockResolvedValueOnce({});

      await expect(service.runReview('reel-1')).resolves.toEqual({
        success: true,
        skipped: true,
      });
      expect(model.review).not.toHaveBeenCalled();
    });

    it('defers to admin and resets pending when the model withholds approval', async () => {
      mockLoadReel();
      hasura.executeMutation
        .mockResolvedValueOnce({
          insert_reel_ai_reviews_one: { id: 'review-1' },
        })
        .mockResolvedValueOnce({})
        .mockResolvedValueOnce({});
      model.review.mockResolvedValueOnce({
        approve: false,
        reason: 'Needs human review',
        raw: { decision: 'manual_review' },
        model: 'luna',
        showsProduct: false,
        policyClean: true,
        issues: [],
      });

      await expect(service.runReview('reel-1')).resolves.toEqual({
        success: true,
        skipped: true,
      });
      expect(hasura.executeMutation).toHaveBeenCalledWith(
        expect.stringContaining('status:skipped'),
        expect.objectContaining({
          id: 'review-1',
          reason: 'Needs human review',
        })
      );
      expect(hasura.executeMutation).toHaveBeenCalledWith(
        expect.stringContaining('moderation_status:pending'),
        { id: 'reel-1' }
      );
    });

    it('resets pending when the model throws', async () => {
      mockLoadReel();
      hasura.executeMutation
        .mockResolvedValueOnce({
          insert_reel_ai_reviews_one: { id: 'review-1' },
        })
        .mockResolvedValueOnce({})
        .mockResolvedValueOnce({});
      model.review.mockRejectedValueOnce(new Error('bedrock timeout'));

      await expect(service.runReview('reel-1')).resolves.toEqual({
        success: false,
        error: 'bedrock timeout',
      });
      expect(hasura.executeMutation).toHaveBeenCalledWith(
        expect.stringContaining('status:failed'),
        expect.objectContaining({
          id: 'review-1',
          reason: 'bedrock timeout',
        })
      );
      expect(hasura.executeMutation).toHaveBeenCalledWith(
        expect.stringContaining('moderation_status:pending'),
        { id: 'reel-1' }
      );
    });
  });
});
