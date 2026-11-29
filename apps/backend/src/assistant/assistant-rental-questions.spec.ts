import { rentalAnswerGrounded, rentalQuestionSay, rentalQuestionTopic } from './assistant-rental-questions';

describe('rental question grounding', () => {
  it('maps deposit and pickup questions', () => {
    expect(rentalQuestionTopic('What is the deposit?')).toBe('deposit');
    expect(rentalQuestionTopic('Où est le retrait ?')).toBe('pickup');
    expect(rentalQuestionTopic('Is the battery included?')).toBe('included');
  });

  it('treats a blank pickup note as ungrounded when the area is empty too', () => {
    const listing = { pickup_instructions: '   ', security_deposit_amount: 10000, rental_item: { description: '' } };
    expect(rentalAnswerGrounded(listing, 'pickup')).toBe(false);
    expect(rentalAnswerGrounded(listing, 'deposit')).toBe(true);
    expect(rentalAnswerGrounded(listing, 'included')).toBe(false);
    expect(rentalQuestionSay(listing, 'included', 'en')).toMatch(/doesn't say/);
    expect(rentalQuestionSay(listing, 'deposit', 'en')).toBeNull();
    const momo = { ...listing, rental_item: { description: '', currency: 'XAF' } };
    expect(rentalAnswerGrounded(momo, 'deposit')).toBe(false);
    expect(rentalQuestionSay(momo, 'deposit', 'en')).toMatch(/doesn't say/);
  });

  it('answers pickup from the listing area when the note is blank', () => {
    const listing = {
      pickup_instructions: '',
      business_location: { address: { city: 'Akwa', state: 'Douala' } },
      rental_item: { description: '' },
    };
    expect(rentalAnswerGrounded(listing, 'pickup')).toBe(true);
    expect(rentalQuestionSay(listing, 'pickup', 'en')).toBe(
      'Pickup is in Akwa, Douala. The exact address is shared once the business accepts.',
    );
    expect(rentalQuestionSay(listing, 'pickup', 'fr')).toContain('Akwa, Douala');
    expect(rentalQuestionSay(listing, 'pickup', 'fr')).toContain('adresse exacte');
  });

  it('quotes the effective pickup window and return grace when the buffer rules are on', () => {
    const buffers = { pickupWindowHours: 3, returnBufferHours: 2 };
    const area = { business_location: { address: { city: 'Akwa', state: 'Douala' } }, rental_item: { description: '' } };
    expect(rentalQuestionSay(area, 'pickup', 'en', buffers)).toBe(
      'Pickup is in Akwa, Douala. The exact address is shared once the business accepts. Start the rental within 3 hours of the booked start time, or the booking is cancelled.'
    );
    const blank = { rental_item: { description: '' }, base_price_per_hour: 500 };
    expect(rentalAnswerGrounded(blank, 'return', buffers)).toBe(true);
    expect(rentalQuestionSay(blank, 'return', 'fr', buffers)).toBe(
      "Vous avez 2\u00A0h après l’heure de fin pour retourner l’article sans frais de retard. Des frais horaires s’appliquent ensuite."
    );
    expect(rentalQuestionSay(blank, 'return', 'en', { pickupWindowHours: 2, returnBufferHours: 0 })).toBe(
      'Return the item by the end time. Hourly late fees apply after that.'
    );
    expect(rentalQuestionSay(blank, 'return', 'en', null)).toMatch(/doesn't say/);
  });

  it('says nothing about late fees for a daily-only listing', () => {
    const daily = { rental_item: { description: '' }, base_price_per_hour: 0, base_price_per_day: 25000 };
    expect(rentalQuestionSay(daily, 'return', 'en', { pickupWindowHours: 2, returnBufferHours: 2 })).toBe(
      'You have 2 hours after the end time to return the item.'
    );
    expect(rentalQuestionSay(daily, 'return', 'fr', { pickupWindowHours: 2, returnBufferHours: 2 })).toBe(
      'Vous avez 2\u00A0h après l’heure de fin pour retourner l’article.'
    );
    expect(rentalQuestionSay(daily, 'return', 'en', { pickupWindowHours: 2, returnBufferHours: 0 })).toBe(
      'Return the item by the end time.'
    );
  });
});
