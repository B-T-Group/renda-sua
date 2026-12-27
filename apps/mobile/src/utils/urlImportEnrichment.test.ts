import { describe, expect, it } from 'vitest';

import type {
  UrlImportCandidate,
  UrlImportSession,
} from '../types/business/urlImport';
import {
  changedUrlImportAttributes,
  initialUrlImportAttributes,
  mergeUrlImportEnrichment,
  parseUrlImportWeight,
  urlImportLanguage,
  withUrlImportTimeout,
} from './urlImportEnrichment';

const candidate = (candidateId: string): UrlImportCandidate =>
  ({
    candidateId,
    name: 'Bag',
    description: 'Original description',
    weight: 500,
    weightUnit: 'g',
    dimensions: '30 × 20 × 10 cm',
    color: 'Brown',
  } as UrlImportCandidate);

const session = {
  sessionId: 's1',
  candidates: [candidate('c1'), candidate('c2')],
} as UrlImportSession;

describe('URL import autofill data', () => {
  it('merges only selected candidates', () => {
    const merged = mergeUrlImportEnrichment(session, ['c1'], {
      success: true,
      data: {
        session,
        candidates: [
          { ...candidate('c1'), color: 'Blue' },
          { ...candidate('c2'), color: 'Red' },
        ],
      },
    });
    expect(merged.candidates.map((c) => c.color)).toEqual(['Blue', 'Brown']);
    expect(session.candidates[0].color).toBe('Brown');
  });

  it('rejects responses for another session', () => {
    expect(() =>
      mergeUrlImportEnrichment(session, ['c1'], {
        success: true,
        data: { session: { ...session, sessionId: 'other' }, candidates: [] },
      })
    ).toThrow();
  });

  it('sends only changed attributes and allows clearing them', () => {
    const c = candidate('c1');
    const form = initialUrlImportAttributes(c);
    expect(changedUrlImportAttributes(form, c)).toEqual({});
    expect(
      changedUrlImportAttributes(
        { ...form, weight: '1,5', weightUnit: 'kg', color: '' },
        c
      )
    ).toEqual({ weight: 1.5, weight_unit: 'kg', color: null });
    expect(changedUrlImportAttributes({ ...form, weight: '' }, c)).toEqual({
      weight: null,
      weight_unit: null,
    });
    expect(parseUrlImportWeight('0')).toBeUndefined();
    expect(parseUrlImportWeight('abc')).toBeUndefined();
  });

  it('uses the current UI language', () => {
    expect(urlImportLanguage('fr-CA')).toBe('fr');
    expect(urlImportLanguage('en-US')).toBe('en');
    expect(urlImportLanguage(undefined)).toBe('en');
  });

  it('aborts a request that takes too long', async () => {
    let aborted = false;
    await expect(
      withUrlImportTimeout((signal) => {
        signal.addEventListener('abort', () => {
          aborted = true;
        });
        return new Promise(() => undefined);
      }, 10)
    ).rejects.toThrow('timed out');
    expect(aborted).toBe(true);
  });
});
