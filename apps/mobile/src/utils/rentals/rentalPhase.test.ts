import fs from 'fs';
import path from 'path';
import {
  bookingDetailFactLabels,
  bookingDetailStatusLabelKey,
  bookingDetailTimeline,
  bookingDetailTimelineIndex,
  resolveBookingPhase,
  resolveRentalPhase,
} from './rentalPhase';

describe('booking detail status labels', () => {
  it('keeps active and awaiting return distinct on the stepper', () => {
    expect(bookingDetailStatusLabelKey('active')).toBe('rentals.phases.inProgress');
    expect(bookingDetailStatusLabelKey('awaiting_return')).toBe(
      'rentals.bookingStatus.awaiting_return'
    );
    const steps = bookingDetailTimeline('active');
    const labels = steps.map(bookingDetailStatusLabelKey);
    expect(labels.filter((key) => key === 'rentals.phases.inProgress')).toEqual([
      'rentals.phases.inProgress',
    ]);
    expect(labels).toContain('rentals.bookingStatus.awaiting_return');
    expect(bookingDetailTimelineIndex(steps, 'active')).toBe(steps.indexOf('active'));
    expect(bookingDetailTimelineIndex(steps, 'cancelled')).toBe(-1);
    expect(bookingDetailTimeline('reserved')).toEqual([
      'proposed',
      'confirmed',
      'active',
      'awaiting_return',
      'completed',
    ]);
    const reviewSteps = bookingDetailTimeline('reserved', { includeReview: true });
    expect(reviewSteps[2]).toBe('report_review');
    expect(bookingDetailTimelineIndex(reviewSteps, 'reserved', { reviewCurrent: true })).toBe(2);
    expect(bookingDetailStatusLabelKey('report_review')).toBe('rentalInspection.phase.reportReady');
  });

  it('does not change the 6-phase grouping used by lists and hubs', () => {
    expect(resolveBookingPhase('active').phase).toBe('in_progress');
    expect(resolveBookingPhase('awaiting_return').phase).toBe('in_progress');
    expect(resolveBookingPhase('active').labelKey).toBe('rentals.phases.inProgress');
    expect(resolveBookingPhase('awaiting_return').labelKey).toBe('rentals.phases.inProgress');
  });

  it('labels a reported return "Awaiting confirmation" on client list and detail', () => {
    const reportedAt = '2026-11-26T20:40:00.000Z';
    const key = 'rentals.phases.awaitingConfirmation';
    for (const status of ['active', 'awaiting_return']) {
      const info = resolveRentalPhase({ bookingStatus: status, returnReportedAt: reportedAt }, 'client');
      expect(info.labelKey).toBe(key);
      expect(info.phase).toBe('in_progress');
      expect(info.hubGroup).toBe('active');
      expect(info.nextStepKey).toBe('rentals.returnReport.waitingTitle');
      expect(bookingDetailStatusLabelKey(status, { returnReportedAt: reportedAt })).toBe(key);
    }
    const business = resolveRentalPhase(
      { bookingStatus: 'awaiting_return', returnReportedAt: reportedAt },
      'business'
    );
    expect(business.nextStepKey).toBe('rentals.nextStep.awaitingReturnBusiness');
  });

  it('keeps every other status label when no return is reported', () => {
    expect(resolveRentalPhase({ bookingStatus: 'active', returnReportedAt: null }).labelKey).toBe(
      'rentals.phases.inProgress'
    );
    expect(bookingDetailStatusLabelKey('awaiting_return', { returnReportedAt: null })).toBe(
      'rentals.bookingStatus.awaiting_return'
    );
    expect(
      resolveRentalPhase({ bookingStatus: 'completed', returnReportedAt: '2026-11-26T20:40:00.000Z' })
        .labelKey
    ).toBe('rentals.phases.done');
    expect(bookingDetailStatusLabelKey('confirmed', { returnReportedAt: '2026-11-26T20:40:00.000Z' })).toBe(
      'rentals.phases.readyForPickup'
    );
  });

  it('uses Awaiting confirmation / En attente de confirmation', () => {
    expect(readLocale('en').rentals.phases.awaitingConfirmation).toBe('Awaiting confirmation');
    expect(readLocale('fr').rentals.phases.awaitingConfirmation).toBe('En attente de confirmation');
  });

  it('uses In progress / En cours and Return due / Retour dû', () => {
    const en = readLocale('en');
    const fr = readLocale('fr');
    expect(en.rentals.phases.inProgress).toBe('In progress');
    expect(fr.rentals.phases.inProgress).toBe('En cours');
    expect(en.rentals.bookingStatus.active).toBe('In progress');
    expect(fr.rentals.bookingStatus.active).toBe('En cours');
    expect(en.rentals.bookingStatus.awaiting_return).toBe('Return due');
    expect(fr.rentals.bookingStatus.awaiting_return).toBe('Retour dû');
  });
});

describe('booking detail fact labels', () => {
  it('keeps request wording while the offer is waiting for payment', () => {
    expect(bookingDetailFactLabels('proposed', 'pending')).toEqual({
      periodKey: 'rentals.clientRequests.requestedPeriod',
      amountKey: 'rentals.clientRequests.quotedTotal',
    });
  });

  it('says Your dates and Total once booked but unpaid', () => {
    expect(bookingDetailFactLabels('reserved', 'pending')).toEqual({
      periodKey: 'rentals.bookingDetail.yourDates',
      amountKey: 'rentals.bookingDetail.total',
    });
  });

  it('says Paid once the payment is paid or authorized', () => {
    expect(bookingDetailFactLabels('active', 'paid').amountKey).toBe('rentals.bookingDetail.paid');
    expect(bookingDetailFactLabels('confirmed', 'authorized').amountKey).toBe(
      'rentals.bookingDetail.paid'
    );
    expect(bookingDetailFactLabels('active', 'paid').periodKey).toBe('rentals.bookingDetail.yourDates');
  });

  it('keeps request wording when a proposed offer looks paid, and Total otherwise', () => {
    expect(bookingDetailFactLabels('proposed', 'paid').amountKey).toBe(
      'rentals.clientRequests.quotedTotal'
    );
    expect(bookingDetailFactLabels('proposed', 'authorized').amountKey).toBe(
      'rentals.clientRequests.quotedTotal'
    );
    for (const payment of [null, undefined, '', 'pending', 'failed', 'PAID', ' Paid ']) {
      expect(bookingDetailFactLabels('reserved', payment).amountKey).toBe(
        'rentals.bookingDetail.total'
      );
    }
  });

  it('has EN and FR copy for the new keys', () => {
    const en = readLocale('en').rentals.bookingDetail;
    const fr = readLocale('fr').rentals.bookingDetail;
    expect([en.yourDates, en.total, en.paid]).toEqual(['Your dates', 'Total', 'Paid']);
    expect([fr.yourDates, fr.total, fr.paid]).toEqual(['Vos dates', 'Total', 'Payé']);
  });
});

function readLocale(language: 'en' | 'fr'): {
  rentals: {
    phases: { inProgress: string; awaitingConfirmation: string };
    bookingStatus: { active: string; awaiting_return: string };
    bookingDetail: { yourDates: string; total: string; paid: string };
  };
} {
  const file = path.resolve(__dirname, '../../i18n/locales', `${language}.json`);
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}
