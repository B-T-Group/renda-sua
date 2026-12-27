import en from '../../../public/locales/en.json';
import fr from '../../../public/locales/fr.json';
import { isDeliveryPinMessage } from './MessageRenderer';

const shared = (i18nKey: string) =>
  JSON.stringify({ i18nKey, params: { agentName: 'Jean' } });

describe('isDeliveryPinMessage', () => {
  it('hides legacy delivery PIN chat messages', () => {
    expect(
      isDeliveryPinMessage({
        message_type: 'DELIVERY_PIN',
        message: shared('orders.messaging.deliveryPin.shared'),
      })
    ).toBe(true);
    expect(
      isDeliveryPinMessage({ message_type: 'DELIVERY_PIN', message: 'plain' })
    ).toBe(true);
  });

  it('keeps store-pickup PIN messages and other message types', () => {
    expect(
      isDeliveryPinMessage({
        message_type: 'DELIVERY_PIN',
        message: shared('orders.messaging.deliveryPin.sharedPickup'),
      })
    ).toBe(false);
    expect(
      isDeliveryPinMessage({ message_type: 'QUICK_MESSAGE', message: 'hi' })
    ).toBe(false);
  });
});

type Json = Record<string, unknown>;
const get = (o: unknown, path: string): string =>
  path.split('.').reduce<unknown>((acc, k) => (acc as Json)?.[k], o) as string;

const webDeliveryCopyKeys = [
  'home.story.pin.title',
  'home.story.pin.desc',
  'home.personas.client.features.pin',
  'home.personas.agent.features.pin',
  'home.features.pin.title',
  'home.features.pin.desc',
  'home.agent.benefits.pin',
  'home.download.benefits.pin',
  'home.faq.pinDelivery.question',
  'home.faq.pinDelivery.answer',
  'becomeAgent.benefits.pin',
  'common.promoTilePin',
  'faq.refundPolicy.window.a',
  'faq.client.deliveryCompletion.a',
  'faq.agent.completeDelivery.a',
  'orders.nextStep.inDeliveryClient',
  'orders.nextStep.ofdClientPin',
  'orders.nextStep.ofdAgent',
  'orders.nextStep.ofdBusiness',
  'orders.recipientNotifiedNotice',
  'checkout.recipient.subtitle',
  'checkout.recipient.phoneHelp',
  'checkout.recipient.pinNotice',
  'forBusiness.security.delivery.desc',
];

describe('web delivery copy no longer mentions a delivery PIN', () => {
  it.each(webDeliveryCopyKeys)('%s has no PIN or delivery code wording', (key) => {
    for (const locale of [en, fr]) {
      const value = get(locale, key);
      expect(typeof value).toBe('string');
      expect(value).not.toMatch(/\bpin\b/i);
      expect(value).not.toMatch(/delivery code|code de livraison/i);
      expect(value).not.toMatch(/\b(held|protected)\b/i);
    }
  });

  it('uses French typographic apostrophes and spaced punctuation', () => {
    for (const key of webDeliveryCopyKeys) {
      const value = get(fr, key);
      expect(value).not.toContain("'");
      expect(value).not.toMatch(/ [?!:;]/);
    }
  });
});
