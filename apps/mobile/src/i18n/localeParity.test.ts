import { describe, expect, it } from 'vitest';
import en from './locales/en.json';
import fr from './locales/fr.json';

function flattenKeys(value: unknown, prefix = ''): string[] {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    return Object.entries(value as Record<string, unknown>).flatMap(([key, child]) =>
      flattenKeys(child, prefix ? `${prefix}.${key}` : key)
    );
  }
  return prefix ? [prefix] : [];
}

describe('locale EN/FR key parity (#948)', () => {
  it('includes every EN key in FR', () => {
    const enKeys = new Set(flattenKeys(en));
    const frKeys = new Set(flattenKeys(fr));
    const missingInFr = [...enKeys].filter((key) => !frKeys.has(key)).sort();
    expect(missingInFr).toEqual([]);
  });
});
