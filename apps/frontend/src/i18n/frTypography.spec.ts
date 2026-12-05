import fr from '../../public/locales/fr.json';

const PROTECT = /(\{\{[^}]*\}\}|\{[^{}]+\}|<\/?[0-9A-Za-z]+[^>]*>|https?:\/\/\S+|mailto:\S+)/g;

function walk(o: unknown, path = ''): Array<[string, string]> {
  if (o && typeof o === 'object' && !Array.isArray(o)) {
    return Object.entries(o as Record<string, unknown>).flatMap(([k, v]) =>
      walk(v, path ? `${path}.${k}` : k)
    );
  }
  if (Array.isArray(o)) return o.flatMap((v, i) => walk(v, `${path}[${i}]`));
  if (typeof o === 'string') return [[path, o]];
  return [];
}

describe('French typography in locale values', () => {
  const values = walk(fr);

  it('has no straight apostrophes in user-facing FR strings', () => {
    const leftover: string[] = [];
    for (const [path, value] of values) {
      const unprotected = value.replace(PROTECT, '');
      if (unprotected.includes("'")) leftover.push(path);
    }
    expect(leftover).toEqual([]);
  });

  it('uses a non-breaking space before : ? ! in French prose that already spaced them', () => {
    const bad: string[] = [];
    for (const [path, value] of values) {
      const unprotected = value.replace(PROTECT, '');
      if (/ (?:vous|votre|commande|livraison|adresse)\b/i.test(value) && / [:?!]/.test(unprotected)) {
        bad.push(path);
      }
    }
    expect(bad).toEqual([]);
  });
});
