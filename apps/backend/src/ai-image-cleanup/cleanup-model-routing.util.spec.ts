import { VALIDATION_CODES } from '../image-validation/types/image-validation.types';
import {
  DEFAULT_OPENAI_IMAGE_CLEANUP_MODEL,
  extractValidationCodes,
  parseOpenAiImageCleanupModel,
  routeCleanupModel,
} from './cleanup-model-routing.util';

describe('cleanup-model-routing.util', () => {
  describe('parseOpenAiImageCleanupModel', () => {
    it('defaults to gpt-image-2', () => {
      expect(parseOpenAiImageCleanupModel(undefined)).toBe(
        DEFAULT_OPENAI_IMAGE_CLEANUP_MODEL
      );
      expect(parseOpenAiImageCleanupModel('')).toBe('gpt-image-2');
      expect(parseOpenAiImageCleanupModel('unknown')).toBe('gpt-image-2');
    });

    it('accepts gpt-image-2 and remaps legacy gpt-image-1* ids', () => {
      expect(parseOpenAiImageCleanupModel('gpt-image-2')).toBe('gpt-image-2');
      expect(parseOpenAiImageCleanupModel('gpt-image-1-mini')).toBe(
        'gpt-image-2'
      );
      expect(parseOpenAiImageCleanupModel('gpt-image-1.5')).toBe(
        'gpt-image-2'
      );
      expect(parseOpenAiImageCleanupModel('gpt-image-1')).toBe('gpt-image-2');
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
          adminDefaultModel: 'gpt-image-2',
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
          adminDefaultModel: 'gpt-image-2',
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
          adminDefaultModel: 'gpt-image-2',
          issueCodes: [],
          qualityScore: 100,
          width: 1200,
          height: 1200,
          explicitRequest: true,
        })
      ).toBe('gpt-image-2');
    });

    it('routes clutter/lighting to admin default model', () => {
      expect(
        routeCleanupModel({
          adminDefaultModel: 'gpt-image-2',
          issueCodes: [VALIDATION_CODES.CLUTTERED_BACKGROUND],
          qualityScore: 80,
          width: 1200,
          height: 1200,
        })
      ).toBe('gpt-image-2');
    });

    it('uses gpt-image-2 when admin config is gpt-image-2', () => {
      expect(
        routeCleanupModel({
          adminDefaultModel: 'gpt-image-2',
          issueCodes: [VALIDATION_CODES.POOR_LIGHTING],
          qualityScore: 80,
          width: 1200,
          height: 1200,
        })
      ).toBe('gpt-image-2');
    });

    it('skips when not explicit and no cleanup-worthy codes', () => {
      expect(
        routeCleanupModel({
          adminDefaultModel: 'gpt-image-2',
          issueCodes: [],
          qualityScore: 70,
          width: 1200,
          height: 1200,
        })
      ).toBe('skip');
    });
  });
});
