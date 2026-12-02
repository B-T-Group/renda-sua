import { VALIDATION_CODES } from '../image-validation/types/image-validation.types';
import {
  DEFAULT_OPENAI_IMAGE_CLEANUP_MODEL,
  extractValidationCodes,
  parseOpenAiImageCleanupModel,
  routeCleanupModel,
} from './cleanup-model-routing.util';

describe('cleanup-model-routing.util', () => {
  describe('parseOpenAiImageCleanupModel', () => {
    it('defaults to gpt-image-2.6-flare', () => {
      expect(parseOpenAiImageCleanupModel(undefined)).toBe(
        DEFAULT_OPENAI_IMAGE_CLEANUP_MODEL
      );
      expect(parseOpenAiImageCleanupModel('')).toBe('gpt-image-2.6-flare');
      expect(parseOpenAiImageCleanupModel('unknown')).toBe(
        'gpt-image-2.6-flare'
      );
    });

    it('accepts 2.6 models and remaps legacy ids', () => {
      expect(parseOpenAiImageCleanupModel('gpt-image-2.6-flare')).toBe(
        'gpt-image-2.6-flare'
      );
      expect(parseOpenAiImageCleanupModel('  gpt-image-2.6-sunburst  ')).toBe(
        'gpt-image-2.6-sunburst'
      );
      expect(parseOpenAiImageCleanupModel('gpt-image-2')).toBe(
        'gpt-image-2.6-flare'
      );
      expect(parseOpenAiImageCleanupModel('gpt-image-1.5')).toBe(
        'gpt-image-2.6-flare'
      );
      expect(parseOpenAiImageCleanupModel('gpt-image-1-mini')).toBe(
        'gpt-image-2.6-flare'
      );
      expect(parseOpenAiImageCleanupModel('gpt-image-2.5-flare')).toBe(
        'gpt-image-2.6-flare'
      );
      expect(parseOpenAiImageCleanupModel('gpt-image-2-2026-04-21')).toBe(
        'gpt-image-2.6-flare'
      );
      expect(parseOpenAiImageCleanupModel('GPT-IMAGE-2.6-FLARE')).toBe(
        'gpt-image-2.6-flare'
      );
      expect(parseOpenAiImageCleanupModel(null)).toBe('gpt-image-2.6-flare');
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
      expect(extractValidationCodes(null)).toEqual([]);
      expect(extractValidationCodes('POOR_LIGHTING')).toEqual([]);
      expect(
        extractValidationCodes([{ code: '' }, { code: VALIDATION_CODES.IMAGE_BLURRY }])
      ).toEqual([VALIDATION_CODES.IMAGE_BLURRY]);
    });
  });

  describe('routeCleanupModel', () => {
    it('skips inappropriate content even when the merchant asked to enhance', () => {
      expect(
        routeCleanupModel({
          adminDefaultModel: 'gpt-image-2.6-sunburst',
          issueCodes: [
            VALIDATION_CODES.INAPPROPRIATE_CONTENT,
            VALIDATION_CODES.CLUTTERED_BACKGROUND,
          ],
          explicitRequest: true,
        })
      ).toBe('skip');
    });

    it('skips inappropriate content', () => {
      expect(
        routeCleanupModel({
          adminDefaultModel: 'gpt-image-2.6-flare',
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
          adminDefaultModel: 'gpt-image-2.6-flare',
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
          adminDefaultModel: 'gpt-image-2.6-flare',
          issueCodes: [],
          qualityScore: 100,
          width: 1200,
          height: 1200,
          explicitRequest: true,
        })
      ).toBe('gpt-image-2.6-flare');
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

    it('skips when not explicit and no cleanup-worthy codes', () => {
      expect(
        routeCleanupModel({
          adminDefaultModel: 'gpt-image-2.6-flare',
          issueCodes: [],
          qualityScore: 70,
          width: 1200,
          height: 1200,
        })
      ).toBe('skip');
    });
  });
});
