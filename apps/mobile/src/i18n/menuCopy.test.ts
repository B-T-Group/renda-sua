import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import en from './locales/en.json';
import fr from './locales/fr.json';

function lookup(tree: unknown, key: string): unknown {
  return key.split('.').reduce<unknown>(
    (value, part) =>
      value && typeof value === 'object'
        ? (value as Record<string, unknown>)[part]
        : undefined,
    tree
  );
}

describe('mobile menu translations', () => {
  it('translates every business menu label into English and French', () => {
    const source = readFileSync(
      join(__dirname, '../screens/business/BusinessMenuTabScreen.tsx'),
      'utf8'
    );
    const keys = [...source.matchAll(/\bt\(\s*['"]([\w.]+)['"]/g)].map(
      (match) => match[1]
    );
    expect(keys.length).toBeGreaterThan(0);
    for (const key of keys) {
      expect(typeof lookup(en, key), 'en ' + key).toBe('string');
      expect(typeof lookup(fr, key), 'fr ' + key).toBe('string');
    }
    expect(lookup(fr, 'menuTab.sections.catalog')).toBe('Catalogue');
  });

  it('has French section headers for the client, agent and delegate menus', () => {
    for (const file of [
      '../screens/client/ClientMenuTabScreen.tsx',
      '../screens/agent/MenuTabScreen.tsx',
      '../navigation/DelegateRootNavigator.tsx',
    ]) {
      const source = readFileSync(join(__dirname, file), 'utf8');
      for (const match of source.matchAll(
        /<UserMenuSection\s+title=\{\s*t\(\s*['"]([\w.]+)['"]/g
      )) {
        expect(typeof lookup(fr, match[1]), file + ' ' + match[1]).toBe('string');
      }
    }
  });
});
