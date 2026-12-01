import { VALIDATION_CODES } from '../image-validation/types/image-validation.types';
import {
  DEFAULT_OPENAI_IMAGE_CLEANUP_MODEL,
  extractValidationCodes,
  parseOpenAiImageCleanupModel,
  routeCleanupModel,
} from './cleanup-model-routing.util';

describe('cleanup-model-routing.util', () => {
  describe('parseOpenAiImageCleanupModel', () => {
    it('defaults to gpt-image-2.6-sunburst', () => {
      expect(parseOpenAiImageCleanupModel(undefined)).toBe(
        DEFAULT_OPENAI_IMAGE_CLEANUP_MODEL
      );
      expect(parseOpenAiImageCleanupModel('')).toBe('gpt-image-2.6-sunburst');
      expect(parseOpenAiImageCleanupModel('unknown')).toBe('gpt-image-2.6-sunburst');
    });

    it('accepts the gpt-image-2.6 models', () => {
      expect(parseOpenAiImageCleanupModel('gpt-image-2.6-flare')).toBe(
        'gpt-image-2.6-flare'
      );
      expect(parseOpenAiImageCleanupModel('gpt-image-2.6-sunburst')).toBe(
        'gpt-image-2.6-sunburst'
      );
    });

    it('maps retired OpenAI models (shut down Dec 1, 2026) to the default', () => {
      for (const retired of ['gpt-image-1.5', 'gpt-image-1-mini', 'gpt-image-1']) {
        expect(parseOpenAiImageCleanupModel(retired)).toBe(
          DEFAULT_OPENAI_IMAGE_CLEANUP_MODEL
        );
      }
    });
  });

  describe('extractValidationCodes', () => {
    it('reads code from issue objects', () => {
      expect(
        extractValidationCodes([
          { code: VALIDATION_CODES.POOR_LIGHTING },
          { message: 'no code' },
        ])
      ).toEqual([VALIDATION_CODES.POOR_LIGHTING]);
    });
  });

  describe('routeCleanupModel', () => {
    it('skips inappropriate content', () => {
      expect(
        routeCleanupModel({
          adminDefaultModel: 'gpt-image-2.6-sunburst',
          issueCodes: [],
          errorCodes: [VALIDATION_CODES.INAPPROPRIATE_CONTENT],
          qualityScore: 50,
          width: 1200,
          height: 1200,
        })
      ).toBe('skip');
    });

    it('skips catalog-ready photos with no cleanup-worthy codes when not explicit', () => {
      expect(
        routeCleanupModel({
          adminDefaultModel: 'gpt-image-2.6-sunburst',
          issueCodes: [VALIDATION_CODES.DUPLICATE_IMAGE],
          qualityScore: 95,
          width: 1200,
          height: 1200,
        })
      ).toBe('skip');
    });

    it('still edits on explicit request when local codes are empty', () => {
      expect(
        routeCleanupModel({
          adminDefaultModel: 'gpt-image-2.6-sunburst',
          issueCodes: [],
          qualityScore: 100,
          width: 1200,
          height: 1200,
          explicitRequest: true,
        })
      ).toBe('gpt-image-2.6-sunburst');
    });

    it('routes clutter/lighting to admin default model', () => {
      expect(
        routeCleanupModel({
          adminDefaultModel: 'gpt-image-2.6-sunburst',
          issueCodes: [VALIDATION_CODES.CLUTTERED_BACKGROUND],
          qualityScore: 80,
          width: 1200,
          height: 1200,
        })
      ).toBe('gpt-image-2.6-sunburst');
    });

    it('respects mini when admin config is mini', () => {
      expect(
        routeCleanupModel({
          adminDefaultModel: 'gpt-image-2.6-flare',
          issueCodes: [VALIDATION_CODES.IMAGE_BLURRY],
          qualityScore: 60,
          width: 1200,
          height: 1200,
        })
      ).toBe('gpt-image-2.6-flare');
    });

    it('uses gpt-image-2.6-sunburst when admin config is 1.5', () => {
      expect(
        routeCleanupModel({
          adminDefaultModel: 'gpt-image-2.6-sunburst',
          issueCodes: [VALIDATION_CODES.POOR_LIGHTING],
          qualityScore: 80,
          width: 1200,
          height: 1200,
        })
      ).toBe('gpt-image-2.6-sunburst');
    });

    it('skips when not explicit and no cleanup-worthy codes', () => {
      expect(
        routeCleanupModel({
          adminDefaultModel: 'gpt-image-2.6-sunburst',
          issueCodes: [],
          qualityScore: 70,
          width: 1200,
          height: 1200,
        })
      ).toBe('skip');
    });
  });
});
