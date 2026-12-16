import {
  absoluteImageUrl,
  frenchTypography,
  isAlcoholInventory,
  pickBoostMedia,
  ruleBasedPolicyIssues,
  sanitizeVariant,
  templateVariant,
} from './boost-ai.util';

const row = (id: string, name: string, extra: Record<string, unknown> = {}) => ({
  id,
  computed_available_quantity: 3,
  item: { name, item_images: [{ image_url: `https://img/${id}.jpg` }], item_sub_category: { name: 'Main Dishes', item_category: { name: 'Restaurant & Cooked Food' } }, ...extra },
});

describe('boost AI helpers', () => {
  it('never picks alcohol (category, tax code or name)', () => {
    const rows = [
      row('a', 'Ndolé'),
      row('b', 'Castel', { item_sub_category: { name: 'Bières', item_category: { name: 'Boissons' } } }),
      row('c', 'Red label', { stripe_tax_code_id: 'txcd_41020002' }),
      row('d', 'Whisky maison'),
      row('e', 'Jus de bissap', { item_sub_category: { name: 'Drinks & Juices', item_category: { name: 'Boissons' } } }),
    ];
    expect(pickBoostMedia(rows, { origin: 'https://rendasua.com' }).map((m) => m.inventory_id)).toEqual(['a', 'e']);
    expect(isAlcoholInventory(rows[1])).toBe(true);
  });

  it('prefers in-stock, AI-cleaned and (at restaurants) cooked items, max 5', () => {
    const rows = [
      row('a', 'Out', { item_images: [{ image_url: 'https://img/a.jpg' }] }),
      row('b', 'Clean', { item_images: [{ image_url: 'https://img/b.jpg', is_ai_cleaned: true }] }),
      row('c', 'Dish', { is_cooked_food: true }),
    ];
    rows[0].computed_available_quantity = 0;
    const picks = pickBoostMedia(rows, { origin: 'https://rendasua.com', isRestaurant: true });
    expect(picks.map((p) => p.inventory_id)).toEqual(['b', 'c', 'a']);
    const many = Array.from({ length: 9 }, (_, i) => row(`r${i}`, `Item ${i}`));
    expect(pickBoostMedia(many, { origin: 'https://x' })).toHaveLength(5);
  });

  it('makes relative image paths absolute and drops non-https', () => {
    expect(absoluteImageUrl('/uploads/a.jpg', 'https://rendasua.com/')).toBe('https://rendasua.com/uploads/a.jpg');
    expect(absoluteImageUrl('http://insecure/a.jpg', 'https://x')).toBeNull();
  });

  it('applies French typography without breaking URLs', () => {
    expect(frenchTypography("C'est prêt ! Commandez : https://rendasua.com/store/1?menu=food")).toBe(
      'C’est prêt\u00a0! Commandez\u00a0: https://rendasua.com/store/1?menu=food'
    );
  });

  it('keeps the business name in the headline and clips lengths', () => {
    const v = sanitizeVariant({ headline: 'Delicious food awaits you right now', primary_text: 'x'.repeat(400), description: 'y'.repeat(50) }, 'en', 'Chez X');
    expect(v.headline).toBe('Chez X on Rendasua');
    expect(v.primary_text.length).toBeLessThanOrEqual(300);
    expect(v.description.length).toBeLessThanOrEqual(30);
  });

  it('has template copy in both languages', () => {
    expect(templateVariant('fr', 'Chez X', ['Ndolé']).primary_text).toContain('Ndolé');
    expect(templateVariant('en', 'Chez X', []).headline).toBe('Chez X on Rendasua');
  });

  it('flags restricted words, caps, claims and payment wording, ignoring the business name', () => {
    expect(ruleBasedPolicyIssues('Bières fraîches chez nous')).toContain('restricted_product_mention');
    expect(ruleBasedPolicyIssues('MEGA PROMO today')).toContain('all_caps');
    expect(ruleBasedPolicyIssues('KFCDOUALA on Rendasua', 'KFCDOUALA')).toEqual([]);
    expect(ruleBasedPolicyIssues('The best ndolé, guaranteed')).toContain('unverifiable_claim');
    expect(ruleBasedPolicyIssues('Your money is held safely')).toContain('payment_claim');
    expect(ruleBasedPolicyIssues('Wow!! now')).toContain('excessive_punctuation');
  });
});
