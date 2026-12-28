import { describe, expect, it, vi } from 'vitest';
import { isDeliveryPinMessage, resolveMessageText } from './resolveMessageText';
import en from '../i18n/locales/en.json';
import fr from '../i18n/locales/fr.json';

describe('resolveMessageText', () => {
  it('returns plain text unchanged', () => {
    const t = vi.fn();
    expect(resolveMessageText('Hello world', t)).toBe('Hello world');
    expect(t).not.toHaveBeenCalled();
  });

  it('resolves mapped plain keys', () => {
    const t = vi.fn((_key, fallback, params) =>
      fallback.replace('{{agentName}}', String(params?.agentName ?? ''))
    );
    const raw = JSON.stringify({
      i18nKey: 'orders.messaging.deliveryPin.shared',
      params: { agentName: 'Alice' },
    });
    expect(resolveMessageText(raw, t)).toBe('Delivery PIN sent to Alice');
    expect(t).toHaveBeenCalledWith(
      'orders.messaging.deliveryPin.sharedPlain',
      'Delivery PIN sent to {{agentName}}',
      { agentName: 'Alice' }
    );
  });

  it('resolves unmapped i18n keys via the key itself', () => {
    const t = vi.fn((_key, fallback, params) =>
      fallback.replace('{{itemName}}', String(params?.itemName ?? ''))
    );
    const raw = JSON.stringify({
      i18nKey: 'items.availability.requestMessage',
      params: { itemName: 'Fanta' },
    });
    expect(resolveMessageText(raw, t)).toBe('Availability check for Fanta');
    expect(t).toHaveBeenCalledWith(
      'items.availability.requestMessage',
      'Availability check for {{itemName}}',
      { itemName: 'Fanta' }
    );
  });

  it('returns raw JSON when parsed object has no i18nKey', () => {
    const t = vi.fn();
    const raw = JSON.stringify({ foo: 'bar' });
    expect(resolveMessageText(raw, t)).toBe(raw);
    expect(t).not.toHaveBeenCalled();
  });
});

describe('isDeliveryPinMessage', () => {
  const shared = (i18nKey: string) =>
    JSON.stringify({ i18nKey, params: { agentName: 'Jean' } });

  it('hides legacy delivery PIN chat messages and notifications', () => {
    expect(
      isDeliveryPinMessage({
        message_type: 'DELIVERY_PIN',
        message: shared('orders.messaging.deliveryPin.shared'),
      })
    ).toBe(true);
    expect(
      isDeliveryPinMessage({ message_type: 'DELIVERY_PIN', message: 'plain' })
    ).toBe(true);
    expect(
      isDeliveryPinMessage({
        message: shared('orders.messaging.deliveryPin.shared'),
      })
    ).toBe(true);
  });

  it('keeps store-pickup PIN messages and other messages', () => {
    expect(
      isDeliveryPinMessage({
        message_type: 'DELIVERY_PIN',
        message: shared('orders.messaging.deliveryPin.sharedPickup'),
      })
    ).toBe(false);
    expect(
      isDeliveryPinMessage({ message_type: 'QUICK_MESSAGE', message: 'hi' })
    ).toBe(false);
    expect(isDeliveryPinMessage({ message: 'Hello' })).toBe(false);
  });
});

type Json = Record<string, unknown>;
const getLocaleValue = (o: unknown, path: string): string =>
  path
    .split('.')
    .reduce<unknown>((acc, k) => (acc as Json)?.[k], o) as string;

const mobileDeliveryCopyKeys = [
  'orders.nextStep.inDeliveryClient',
  'orders.nextStep.ofdClientPin',
  'orders.nextStep.ofdAgent',
  'orders.nextStep.ofdBusiness',
  'orders.actions.sendPin',
  'client.orderJourney.pinHint',
  'client.orderJourney.onTheWay.next',
  'client.orderJourney.outForDelivery.next',
  'client.orderJourney.atDoor.next',
  'client.firstOrder.pinExplainerDelivery',
];

describe('mobile delivery copy no longer mentions a delivery PIN', () => {
  it.each(mobileDeliveryCopyKeys)('%s has no PIN or delivery code wording', (key) => {
    for (const locale of [en, fr]) {
      const value = getLocaleValue(locale, key);
      expect(typeof value).toBe('string');
      expect(value).not.toMatch(/\bpin\b/i);
      expect(value).not.toMatch(/delivery code|code de livraison/i);
      expect(value).not.toMatch(/\b(held|protected)\b/i);
      expect(value).not.toMatch(/get paid|être payé/i);
    }
  });

  it('uses French typographic apostrophes and spaced punctuation', () => {
    for (const key of mobileDeliveryCopyKeys) {
      const value = getLocaleValue(fr, key);
      expect(value).not.toContain("'");
      expect(value).not.toMatch(/ [?!:;]/);
    }
  });
});
