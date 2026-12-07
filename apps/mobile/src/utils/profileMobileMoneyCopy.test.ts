import { describe, expect, it } from 'vitest';
import en from '../i18n/locales/en.json';
import fr from '../i18n/locales/fr.json';

const PHONE = '+237670123456';

function interpolate(template: string, phone: string): string {
  return template.replace(/\{\{phone\}\}/g, phone);
}

describe('mobilePaymentPhone.useProfilePhone copy', () => {
  it('keeps the full phone number visible with short EN and FR labels', () => {
    const enLabel = interpolate(en.mobilePaymentPhone.useProfilePhone, PHONE);
    const frLabel = interpolate(fr.mobilePaymentPhone.useProfilePhone, PHONE);

    expect(en.mobilePaymentPhone.useProfilePhone).toBe('Use {{phone}}');
    expect(fr.mobilePaymentPhone.useProfilePhone).toBe('Utiliser le {{phone}}');
    expect(enLabel).toBe('Use +237670123456');
    expect(frLabel).toBe('Utiliser le +237670123456');
    expect(enLabel).not.toMatch(/for Mobile Money/);
    expect(frLabel).not.toMatch(/pour le Mobile Money/);
  });
});
