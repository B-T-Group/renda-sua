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

import { readFileSync } from 'fs';
import { join } from 'path';
import { HttpException, HttpStatus } from '@nestjs/common';
import {
  CLIENT_FLAG_KEYS,
  DEFAULT_CLIENT_FLAGS,
} from '../app-config/client-flags.constants';
import { AiImageCleanupService } from './ai-image-cleanup.service';
import {
  assertBackgroundRemovalAllowed,
  BACKGROUND_REMOVAL_DISABLED_CODE,
} from './background-removal-flag';

const FLAG = 'ai_background_removal_enabled';

function appConfig(enabled: boolean | 'error') {
  return {
    getClientFlags: jest.fn(async () => {
      if (enabled === 'error') throw new Error('db down');
      return { ...DEFAULT_CLIENT_FLAGS, [FLAG]: enabled };
    }),
  };
}

async function rejection(promise: Promise<unknown>): Promise<HttpException> {
  try {
    await promise;
  } catch (error) {
    return error as HttpException;
  }
  throw new Error('expected the request to be refused');
}

describe('ai_background_removal_enabled flag', () => {
  describe('assertBackgroundRemovalAllowed', () => {
    it('refuses a background-removal request with a clear code when the flag is off', async () => {
      const error = await rejection(
        assertBackgroundRemovalAllowed(appConfig(false), ['ai', 'rembg'])
      );
      expect(error).toBeInstanceOf(HttpException);
      expect(error.getStatus()).toBe(HttpStatus.BAD_REQUEST);
      expect(error.getResponse()).toMatchObject({
        success: false,
        code: BACKGROUND_REMOVAL_DISABLED_CODE,
      });
    });

    it('lets background removal through when the flag is on', async () => {
      await expect(
        assertBackgroundRemovalAllowed(appConfig(true), ['rembg'])
      ).resolves.toBeUndefined();
    });

    it('treats a failed flag read as off', async () => {
      await rejection(
        assertBackgroundRemovalAllowed(appConfig('error'), ['rembg'])
      );
    });

    it('keeps AI enhance working and does not even read the flag', async () => {
      const config = appConfig(false);
      await assertBackgroundRemovalAllowed(config, ['ai', 'ai', null, undefined]);
      await assertBackgroundRemovalAllowed(config, []);
      expect(config.getClientFlags).not.toHaveBeenCalled();
    });
  });

  describe('flag definition', () => {
    it('is a client flag that defaults to false with no environment override', () => {
      expect(CLIENT_FLAG_KEYS).toContain(FLAG);
      expect(DEFAULT_CLIENT_FLAGS[FLAG]).toBe(false);
      const constants = readFileSync(
        join(__dirname, '../app-config/client-flags.constants.ts'),
        'utf8'
      );
      expect(constants).toMatch(/ai_background_removal_enabled: false/);
      expect(constants).not.toMatch(
        /ai_background_removal_enabled:\s*isNonProduction/
      );
    });

    it('is inserted false by its migration and is never turned on from a workflow', () => {
      const root = join(__dirname, '../../..');
      const migration = join(
        root,
        'hasura/migrations/Rendasua/20261212140000_ai_background_removal_flag'
      );
      const up = readFileSync(join(migration, 'up.sql'), 'utf8');
      const down = readFileSync(join(migration, 'down.sql'), 'utf8');
      expect(up).toContain("'ai_background_removal_enabled'");
      expect(up).toMatch(/'boolean', false, NULL, 'active'/);
      expect(up).not.toMatch(/'boolean', true/);
      expect(up).not.toContain('NODE_ENV');
      expect(down).toContain('ai_background_removal_enabled');
      const action = readFileSync(
        join(root, '../.github/actions/apply-hasura/action.yml'),
        'utf8'
      );
      expect(action).not.toContain('ai_background_removal_enabled');
    });
  });

  describe('AiImageCleanupService entry points', () => {
    function harness(enabled: boolean) {
      const config = appConfig(enabled);
      const hasura = { executeQuery: jest.fn(), executeMutation: jest.fn() };
      const service = new AiImageCleanupService(
        hasura as any,
        {} as any,
        { getBalance: jest.fn().mockResolvedValue(5) } as any,
        {} as any,
        {} as any,
        { registerLocalHandler: jest.fn(), enqueueJob: jest.fn() } as any,
        {} as any,
        {} as any,
        {} as any,
        {} as any,
        {} as any,
        {} as any,
        {} as any,
        config as any
      );
      jest
        .spyOn(service as any, 'requireBusinessContext')
        .mockResolvedValue({ businessId: 'biz-1', userId: 'user-1' });
      const loadEligibleItemImages = jest
        .spyOn(service as any, 'loadEligibleItemImages')
        .mockResolvedValue([]);
      const loadEligibleVariantImages = jest
        .spyOn(service as any, 'loadEligibleVariantImages')
        .mockResolvedValue({ itemId: 'item-1', images: [] });
      const enqueue = jest
        .spyOn(service as any, 'enqueueCleanupJob')
        .mockResolvedValue({ job: { id: 'job-1' }, ai_tokens_remaining: 4 });
      return {
        service,
        config,
        hasura,
        loadEligibleItemImages,
        loadEligibleVariantImages,
        enqueue,
      };
    }

    it('refuses a rembg selection on an item and queues nothing', async () => {
      const h = harness(false);
      const error = await rejection(
        h.service.requestCleanup('item-1', undefined, 'creation', [
          { imageId: 'img-1', kind: 'rembg' },
        ])
      );
      expect((error.getResponse() as any).code).toBe(
        BACKGROUND_REMOVAL_DISABLED_CODE
      );
      expect(h.loadEligibleItemImages).not.toHaveBeenCalled();
      expect(h.enqueue).not.toHaveBeenCalled();
    });

    it('refuses a mixed selection as a whole', async () => {
      const h = harness(false);
      await rejection(
        h.service.requestCleanup('item-1', undefined, 'creation', [
          { imageId: 'img-1', kind: 'ai' },
          { imageId: 'img-2', kind: 'rembg' },
        ])
      );
      expect(h.enqueue).not.toHaveBeenCalled();
    });

    it('still queues AI enhance on an item, and bare image ids, with the flag off', async () => {
      const h = harness(false);
      await h.service.requestCleanup('item-1', undefined, 'creation', [
        { imageId: 'img-1', kind: 'ai' },
      ]);
      await h.service.requestCleanup('item-1', ['img-1']);
      await h.service.requestCleanup('item-1');
      expect(h.enqueue).toHaveBeenCalledTimes(3);
      expect(h.config.getClientFlags).not.toHaveBeenCalled();
    });

    it('queues a rembg selection when the flag is on', async () => {
      const h = harness(true);
      await h.service.requestCleanup('item-1', undefined, 'creation', [
        { imageId: 'img-1', kind: 'rembg' },
      ]);
      expect(h.enqueue).toHaveBeenCalledTimes(1);
    });

    it('refuses rembg on a variant, but not AI', async () => {
      const h = harness(false);
      await rejection(
        h.service.requestVariantCleanup('var-1', undefined, [
          { imageId: 'img-1', kind: 'rembg' },
        ])
      );
      expect(h.loadEligibleVariantImages).not.toHaveBeenCalled();
      await h.service.requestVariantCleanup('var-1', ['img-1']);
      expect(h.enqueue).toHaveBeenCalledTimes(1);
    });

    it('refuses a single library or rental image before touching it', async () => {
      const h = harness(false);
      const itemImage = jest.spyOn(h.service as any, 'loadItemImageRow');
      const rentalImage = jest.spyOn(h.service as any, 'loadRentalImageRow');
      await rejection(h.service.requestLibraryImageCleanup('img-1', 'library', 'rembg'));
      await rejection(h.service.requestRentalImageCleanup('img-1', 'rembg'));
      expect(itemImage).not.toHaveBeenCalled();
      expect(rentalImage).not.toHaveBeenCalled();
      expect(h.enqueue).not.toHaveBeenCalled();
    });

    it('refuses an admin rembg request before it applies or closes any open review', async () => {
      const h = harness(false);
      const loadItem = jest.spyOn(h.service as any, 'loadItemBusiness');
      const forceApply = jest.spyOn(h.service as any, 'adminForceApplyOpenJob');
      await rejection(
        h.service.requestAdminItemCleanup('item-1', 'admin-1', {
          selections: [{ imageId: 'img-1', kind: 'rembg' }],
        })
      );
      expect(loadItem).not.toHaveBeenCalled();
      expect(forceApply).not.toHaveBeenCalled();
    });

    it('guards the shared enqueue step too, so no caller can slip a rembg image through', async () => {
      const config = appConfig(false);
      const service = new AiImageCleanupService(
        {} as any, {} as any, {} as any, {} as any, {} as any, {} as any,
        {} as any, {} as any, {} as any, {} as any, {} as any, {} as any,
        {} as any,
        config as any
      );
      const locks = jest.spyOn(service as any, 'assertNoOpenKindLocks');
      await rejection(
        (service as any).enqueueCleanupJob({
          businessId: 'biz-1',
          userId: 'user-1',
          itemId: 'item-1',
          itemVariantId: null,
          images: [{ id: 'img-1', kind: 'rembg', source: 'item_image' }],
          source: 'library',
        })
      );
      expect(locks).not.toHaveBeenCalled();
    });

    it('refuses to retry a failed background-removal result', async () => {
      const h = harness(false);
      const loadResult = jest.spyOn(h.service as any, 'loadResult');
      jest.spyOn(h.service as any, 'assertResultOwned').mockReturnValue(undefined);
      loadResult.mockResolvedValue({
        id: 'res-1',
        job_id: 'job-1',
        status: 'failed',
        kind: 'rembg',
      });
      const insert = jest.spyOn(h.service as any, 'insertRetryResult');
      await rejection(h.service.retryResult('res-1'));
      expect(insert).not.toHaveBeenCalled();
      expect(h.config.getClientFlags).toHaveBeenCalledTimes(1);
    });
  });
});
