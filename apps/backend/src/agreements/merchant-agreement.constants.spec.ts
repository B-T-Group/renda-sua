import { readFileSync } from 'fs';
import { join } from 'path';
import {
  MERCHANT_AGREEMENT_TEMPLATE,
  MERCHANT_AGREEMENT_VERSION,
} from './merchant-agreement.constants';

describe('merchant agreement version and EN/FR templates', () => {
  it('is bumped to 2026-12-1 for configurable item/restaurant commissions and no selectable tiers', () => {
    expect(MERCHANT_AGREEMENT_VERSION).toBe('2026-12-1');
  });

  it.each(['en', 'fr'])(
    '%s template uses dynamic itemCommission & restaurantCommission and removes Premium/Elite tiers',
    (locale) => {
      const html = readFileSync(
        join(__dirname, `${MERCHANT_AGREEMENT_TEMPLATE}.${locale}.html`),
        'utf8'
      );
      expect(html).toContain('{{itemCommission}}');
      expect(html).toContain('{{restaurantCommission}}');
      expect(html).not.toContain('{{premiumCommission}}');
      expect(html).not.toContain('{{eliteCommission}}');
      expect(html).not.toContain('{{standardCommission}}');
      expect(html).not.toMatch(/Premium|Élite|Elite/);
    }
  );
});
