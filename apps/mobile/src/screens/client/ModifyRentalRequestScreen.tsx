import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { RentalSlotPicker } from '../../components/rentals/RentalSlotPicker';
import { CardWindowNotice } from '../../components/rentals/request/CardWindowNotice';
import { RentalModifyBlockedSheet } from '../../components/rentals/RentalModifySheets';
import { RentalDayHoursSheet } from '../../components/rentals/dayHours/RentalDayHoursSheet';
import { useDayHoursPicker } from '../../components/rentals/dayHours/useDayHoursPicker';
import { useTheme } from '../../contexts/ThemeContext';
import { useRentalListingDetail } from '../../hooks/useRentalListingDetail';
import { useRentalRequestDates } from '../../hooks/useRentalRequestDates';
import type { ClientRootStackParamList } from '../../navigation/types';
import { getClientRequests, modifyRequest } from '../../services/rentalsApi';
import type { ClientRentalRequestRow, RentalListingRow, RentalSelectionWindow, RentalTakenWindow } from '../../types/rentals';
import type { SelectionRange } from '../../utils/rentals';
import { allDaySelectionsForRange } from '../../utils/rentals/rentalSearchPreset';
import type { RentalDateRange } from '../../utils/rentals/rentalSearchDates';
import { fromHourlyPrice, pickerLang } from '../../utils/rentals/dayHoursCopy';
import { withRateUnit } from '../../utils/rentals/moneyRateUnit';
import { RequestAppBar } from '../shared/RentalRequestScreen';

type Route = { ModifyRentalRequest: { requestId: string } };

export default function ModifyRentalRequestScreen() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const navigation = useNavigation<NativeStackNavigationProp<ClientRootStackParamList>>();
  const route = useRoute<RouteProp<Route, 'ModifyRentalRequest'>>();
  const [request, setRequest] = useState<ClientRentalRequestRow | null>(null);
  const [blocked, setBlocked] = useState<string | null>(null);
  const [race, setRace] = useState(false);
  const listingId = request?.rental_location_listing?.id;
  const { listing, bookedWindows, loading, availabilityError, refetch } =
    useRentalListingDetail(listingId);
  const selections = useMemo(() => windowsToSelections(request?.rental_selection_windows), [request]);

  useEffect(() => {
    void getClientRequests().then((rows) => {
      setRequest(rows.find((row) => row.id === route.params.requestId) ?? null);
    });
  }, [route.params.requestId]);

  const onSave = useCallback(
    async (body: {
      rentalLocationListingId: string;
      requestedStartAt: string;
      requestedEndAt: string;
      windows: Array<{ requestedStartAt: string; requestedEndAt: string; billing?: 'all_day'; calendarDate?: string }>;
      unitsRequested: number;
      clientRequestNote?: string;
      confirmedTotal?: { amount: number; currency: string };
    }) => {
      if (!request) return;
      try {
        await modifyRequest(request.id, { ...body, expectedVersion: request.edit_version ?? 1 });
        navigation.navigate('ClientMyRentals', { notice: 'updated' });
      } catch (error: unknown) {
        const code = (error as { code?: string }).code;
        if (code === 'RENTAL_REQUEST_ALREADY_ACCEPTED') {
          setRace(true);
          return;
        }
        if (code === 'RENTAL_REQUEST_UNAVAILABLE') {
          setBlocked(t('rentals.modify.unavailable', 'Not available for these dates'));
          return;
        }
        throw error;
      }
    },
    [navigation, request, t]
  );

  const viewRental = useCallback(async () => {
    const rows = await getClientRequests();
    const fresh = rows.find((row) => row.id === route.params.requestId);
    const bookingId = fresh?.rental_booking?.id;
    if (bookingId) navigation.replace('RentalBookingDetail', { bookingId });
    else navigation.navigate('ClientMyRentals');
  }, [navigation, route.params.requestId]);

  if (!request || (loading && !listing)) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.pageBackground }}>
        <ActivityIndicator color={colors.primary.main} />
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.pageBackground }}>
      <ModifyRequestForm
        request={request}
        listing={listing}
        bookedWindows={bookedWindows}
        savedSelections={selections}
        openedRange={exclusiveRange(request.rental_selection_windows)}
        blocked={blocked}
        availabilityError={availabilityError}
        onRetryAvailability={() => void refetch()}
        onClearBlocked={() => setBlocked(null)}
        onSave={onSave}
      />
      <RentalModifyBlockedSheet
        visible={race}
        title={t('rentals.modify.raceTitle', "Can't update this request")}
        body={t(
          'rentals.modify.raceBody',
          'The business already accepted this rental. Changes can no longer be made here. Your edits have been discarded.'
        )}
        actionLabel={t('rentals.modify.viewRental', 'View rental')}
        onAction={() => void viewRental()}
      />
    </View>
  );
}

function ModifyRequestForm({
  request,
  listing,
  bookedWindows,
  savedSelections,
  openedRange,
  blocked,
  availabilityError,
  onRetryAvailability,
  onClearBlocked,
  onSave,
}: {
  request: ClientRentalRequestRow;
  listing: RentalListingRow | null;
  bookedWindows: RentalTakenWindow[];
  savedSelections: SelectionRange[];
  openedRange: { startDate: string; endDate: string } | null;
  blocked: string | null;
  availabilityError: boolean;
  onRetryAvailability: () => void;
  onClearBlocked: () => void;
  onSave: (body: {
    rentalLocationListingId: string;
    requestedStartAt: string;
    requestedEndAt: string;
    windows: Array<{ requestedStartAt: string; requestedEndAt: string; billing?: 'all_day'; calendarDate?: string }>;
    unitsRequested: number;
    clientRequestNote?: string;
  }) => Promise<void>;
}) {
  const { t, i18n } = useTranslation();
  const navigation = useNavigation<NativeStackNavigationProp<ClientRootStackParamList>>();
  const dates = useRentalRequestDates(listing, openedRange?.startDate, openedRange?.endDate);
  const item = listing?.rental_item ?? request.rental_location_listing?.rental_item;
  const dayRate = Number(listing?.base_price_per_day ?? request.rental_location_listing?.base_price_per_day) || 0;
  const previous = Number(request.quoted_total);
  const previousTotal = Number.isFinite(previous) ? previous : dayRate * Math.max(savedSelections.length, 1);
  const draft = draftSelections(dates.stay, openedRange, listing, dayRate, savedSelections);
  const image = listing?.rental_item?.rental_item_images?.[0];
  const picker = useDayHoursPicker({
    listing,
    booked: bookedWindows,
    seed: savedSelections,
    language: i18n.language,
  });
  const picked = picker.rows;
  const openDates = () => picker.setOpen(true);

  return (
    <>
      <RequestAppBar
        heading={t('rentals.modify.title', 'Modify request')}
        title={item?.name ?? ''}
        onBack={() => navigation.goBack()}
      />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <RentalSlotPicker
          key={`${request.id}:${dates.stay?.startDate ?? ''}:${dates.stay?.endDate ?? ''}:${picker.selectionKey}`}
          submitMode="modify"
          listingId={listing?.id ?? request.rental_location_listing?.id ?? ''}
          isAuthenticated
          bookedWindows={bookedWindows}
          unitsAvailable={Number(listing?.units_available) || 1}
          basePricePerDay={dayRate}
          basePricePerHour={Number(listing?.base_price_per_hour) || 0}
          currency={item?.currency || 'XAF'}
          initialSelections={picked ?? draft}
          minRentalHours={listing?.min_rental_hours}
          maxRentalHours={listing?.max_rental_hours}
          savedSelections={savedSelections}
          initialUnits={request.units_requested ?? 1}
          initialNotes={request.client_request_note ?? ''}
          previousTotal={previousTotal}
          datesFilled
          dateLine={picked ? picker.dateLine : dates.dateLine}
          itemName={item?.name}
          itemMeta={itemMeta(request, dayRate, i18n.language, t, listing ?? request.rental_location_listing)}
          imageUrl={image?.display_url || image?.image_url || null}
          requestBlocked={Boolean(blocked) || availabilityError}
          unavailableLabel={blocked ?? undefined}
          onSeeDates={() => {
            onClearBlocked();
            openDates();
          }}
          onEditDates={openDates}
          onServerRuleError={picker.reopenWithError}
          notice={
            availabilityError ? (
              <CardWindowNotice
                tone="warn"
                body={t(
                  'rentals.availabilityUnknown',
                  'Availability is unknown right now. Retry before requesting dates.'
                )}
                action={t('common.retry', 'Retry')}
                onAction={onRetryAvailability}
              />
            ) : undefined
          }
          onModifySave={onSave}
        />
      </KeyboardAvoidingView>
      {picker.model ? (
        <RentalDayHoursSheet
          visible={picker.open}
          listing={picker.model}
          currency={item?.currency || 'XAF'}
          language={i18n.language}
          timeZone={listing?.timezone}
          city={listing?.business_location?.address?.city}
          initialDays={picker.initialDays}
          onClose={picker.close}
          serverError={picker.serverError}
          onContinue={(rows, days) => {
            onClearBlocked();
            picker.onContinue(rows, days);
          }}
        />
      ) : null}
    </>
  );
}

function draftSelections(
  stay: RentalDateRange | null,
  opened: { startDate: string; endDate: string } | null,
  listing: RentalListingRow | null,
  dayRate: number,
  saved: SelectionRange[]
): SelectionRange[] {
  if (!stay || (opened && stay.startDate === opened.startDate && stay.endDate === opened.endDate)) return saved;
  const next = allDaySelectionsForRange(stay, listing?.weekly_availability ?? [], dayRate);
  return next.length ? next : saved;
}

function exclusiveRange(windows: RentalSelectionWindow[] | null | undefined): { startDate: string; endDate: string } | null {
  const days = (windows ?? [])
    .map((row) => row.calendar_date || row.start_at?.slice(0, 10) || '')
    .filter((day) => /^\d{4}-\d{2}-\d{2}$/.test(day))
    .sort();
  if (!days.length) return null;
  return { startDate: days[0], endDate: addOneDay(days[days.length - 1]) };
}

function addOneDay(iso: string): string {
  const [year, month, day] = iso.split('-').map(Number);
  const next = new Date(Date.UTC(year, month - 1, day + 1));
  return next.toISOString().slice(0, 10);
}

function itemMeta(
  request: ClientRentalRequestRow,
  dayRate: number,
  language: string,
  t: (key: string, fallback: string, options?: Record<string, unknown>) => string,
  rates?: { offers_daily?: boolean | null; base_price_per_hour?: number | string | null; rental_item?: { currency?: string | null } | null } | null
): string {
  const place = request.rental_location_listing?.business_location?.name ?? '';
  if (rates?.offers_daily === false) {
    const currency = rates.rental_item?.currency || 'XAF';
    return [place, fromHourlyPrice(Number(rates.base_price_per_hour) || 0, currency, pickerLang(language))].filter(Boolean).join(' · ');
  }
  const unit = language.toLowerCase().startsWith('fr') ? 'jour' : 'day';
  const rate = withRateUnit(`${dayRate} FCFA`, unit);
  return [place, rate]
    .filter(Boolean)
    .join(' · ');
}

function windowsToSelections(raw: RentalSelectionWindow[] | null | undefined): SelectionRange[] {
  return (raw ?? []).map((row, index) => ({
    id: `saved-${index}`,
    startMs: wallClockMs(row.start_at),
    endMs: wallClockMs(row.end_at),
    billing: row.billing === 'all_day' ? 'all_day' : 'hourly',
    calendarDate: row.calendar_date,
  }));
}

function wallClockMs(iso: string): number {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(iso);
  if (!match) return Date.parse(iso);
  return new Date(+match[1], +match[2] - 1, +match[3], +match[4], +match[5]).getTime();
}
