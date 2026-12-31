import { describe, expect, it, vi } from 'vitest';
import {
  emitPhoneNumberRequired,
  registerInlineCheckoutPhone,
  subscribePhoneNumberRequired,
} from './phoneNumberRequiredEvents';
import en from '../i18n/locales/en.json';
import fr from '../i18n/locales/fr.json';

describe('inline checkout phone events', () => {
  it('routes purchase errors inline while preserving withdrawal prompts', () => {
    const global = vi.fn();
    const inline = vi.fn();
    const unsubscribe = subscribePhoneNumberRequired(global);
    const unregister = registerInlineCheckoutPhone(inline);
    try {
      emitPhoneNumberRequired('purchase');
      expect(inline).toHaveBeenCalledTimes(1);
      expect(global).not.toHaveBeenCalled();

      emitPhoneNumberRequired('withdrawal');
      expect(global).toHaveBeenCalledWith('withdrawal');

      unregister();
      emitPhoneNumberRequired('purchase');
      expect(global).toHaveBeenLastCalledWith('purchase');
    } finally {
      unregister();
      unsubscribe();
    }
  });

  it('provides matching English and French checkout phone copy', () => {
    expect(Object.keys(fr.checkoutInlinePhone)).toEqual(Object.keys(en.checkoutInlinePhone));
    expect(fr.checkoutInlinePhone.required).toBe('Ajoutez un numéro de téléphone pour passer votre commande.');
  });
});
