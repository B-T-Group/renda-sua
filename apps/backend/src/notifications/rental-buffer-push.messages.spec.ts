import {
  buildRentalBookingCancelledPush,
  buildRentalBookingConfirmedPush,
  buildRentalNoShowNotice,
  buildRentalPastGracePush,
  buildRentalPeriodEndedPush,
  buildRentalPickupClosingPush,
  buildRentalStartDayReminder,
} from './rental-push.messages';

const item = 'JBL PartyBox 310';
const number = 'RB-1';
const NBSP = '\u00a0';
const pickup = { at: '2026-11-26T16:00:00.000Z', hours: 2, timeZone: 'Africa/Douala' };

describe('rental buffer push copy (en/fr)', () => {
  it('adds the pickup deadline to the confirmed and start-day client copy', () => {
    const en = buildRentalBookingConfirmedPush({ rentalItemName: item, bookingNumber: number, pickupDeadline: pickup });
    expect(en.body).toBe(
      `${item} (${number}) is confirmed. On the pickup day, tap Start rental at the business. Pick up within 2h of the start (by 26 Nov · 16:00 (Douala time)).`
    );
    const fr = buildRentalStartDayReminder({ rentalItemName: item, preferredLanguage: 'fr', pickupDeadline: pickup });
    expect(fr.body).toContain("Retirez l’article dans les 2\u00A0h suivant le début (avant 26 nov. · 16:00 (heure de Douala)).");
    const business = buildRentalStartDayReminder({ rentalItemName: item, persona: 'business', pickupDeadline: pickup });
    expect(business.body).toBe(`Pickup is today for ${item}. At the business, tap Start rental.`);
  });

  it('keeps the legacy copy when no deadline was frozen', () => {
    expect(buildRentalBookingConfirmedPush({ rentalItemName: item, bookingNumber: number }).body).toBe(
      `${item} (${number}) is confirmed. On the pickup day, tap Start rental at the business.`
    );
  });

  it('names the kept reservation fee on a no-show and on a system cancel', () => {
    const kept = { amount: 150, currency: 'XAF' };
    expect(buildRentalNoShowNotice({ rentalItemName: item, bookingNumber: number, keptFee: kept, pickupMissed: true }).body).toBe(
      `The rental of ${item} (${number}) was cancelled because it was not started before the pickup window ended. The 150${NBSP}FCFA reservation fee was kept by the business.`
    );
    expect(buildRentalNoShowNotice({ rentalItemName: item, bookingNumber: number, preferredLanguage: 'fr' }).body).toBe(
      `La location de ${item} (${number}) a été annulée car elle n’a pas démarré. Aucun frais.`
    );
    const fr = buildRentalBookingCancelledPush({
      rentalItemName: item,
      bookingNumber: number,
      cancelledBy: 'system',
      preferredLanguage: 'fr',
      keptFee: kept,
      pickupMissed: true,
    });
    expect(fr.body).toBe(
      `La réservation de ${item} (${number}) a expiré car le créneau de retrait est terminé. Les frais de réservation de 150${NBSP}FCFA ont été conservés par le commerce.`
    );
    expect(buildRentalBookingCancelledPush({ rentalItemName: item, bookingNumber: number, cancelledBy: 'system' }).body).toBe(
      `The reservation for ${item} (${number}) expired because payment was not completed at pickup. No charge.`
    );
  });

  it('pickup closing and past grace notices for both personas', () => {
    expect(buildRentalPickupClosingPush({ rentalItemName: item, deadline: '16:00', forBusiness: false })).toEqual({
      title: 'Pickup window ends soon',
      body: `Pick up ${item} by 16:00 or your booking will be cancelled.`,
    });
    expect(buildRentalPickupClosingPush({ rentalItemName: item, deadline: '16:00', forBusiness: true, preferredLanguage: 'fr' }).title).toBe(
      'Fin du créneau de retrait proche'
    );
    expect(buildRentalPastGracePush({ rentalItemName: item, forBusiness: false, preferredLanguage: 'fr', lateFees: true })).toEqual({
      title: 'Location en retard',
      body: `Le délai de grâce pour ${item} est terminé. Des frais horaires s’appliquent jusqu’au retour.`,
    });
    expect(buildRentalPastGracePush({ rentalItemName: item, forBusiness: false }).body).toBe(
      `The return time for ${item} has passed. Please return it as soon as you can.`
    );
    expect(buildRentalPastGracePush({ rentalItemName: item, forBusiness: false, preferredLanguage: 'fr' }).body).toBe(
      `Le délai de retour de ${item} est dépassé. Retournez l’article dès que possible.`
    );
    expect(buildRentalPastGracePush({ rentalItemName: item, forBusiness: true }).body).toBe(
      `${item} has passed its return grace period and has not been reported returned.`
    );
  });

  it('period ended copy names the grace end for the renter only', () => {
    expect(buildRentalPeriodEndedPush({ rentalItemName: item, forBusiness: false, graceEnd: '20:00', lateFees: true }).body).toBe(
      `The rental period for ${item} has ended. Return it by 20:00 to avoid late fees.`
    );
    expect(buildRentalPeriodEndedPush({ rentalItemName: item, forBusiness: false, graceEnd: '20:00' }).body).toBe(
      `The rental period for ${item} has ended. Please return it by 20:00.`
    );
    expect(
      buildRentalPeriodEndedPush({ rentalItemName: item, forBusiness: false, graceEnd: '20:00', preferredLanguage: 'fr' }).body
    ).toBe(`La période de location de ${item} est terminée. Retournez l’article avant 20:00.`);
    expect(buildRentalPeriodEndedPush({ rentalItemName: item, forBusiness: true, graceEnd: '20:00' }).body).toBe(
      `The rental period for ${item} has ended. Confirm the return.`
    );
  });
});
