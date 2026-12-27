import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Button } from 'react-native-paper';
import { AppModal } from '../../components/common/AppModal';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useTheme } from '../../contexts/ThemeContext';
import {
  agentApi,
  type SupportTicket,
  type SupportTicketType,
} from '../../services/agentApi';
import { supportBookingNumber } from './supportBookingNumber';
import { useKeyboardFieldNavigation } from '../../hooks/useKeyboardFieldNavigation';

type RouteParams = {
  bookingNumber?: string;
  rentalBookingId?: string;
  create?: boolean;
};

function formatDate(dateString: string): string {
  return new Date(dateString).toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function statusLabel(status: string, t: (k: string, d?: string) => string): string {
  const map: Record<string, string> = {
    open: t('support.status.open', 'Open'),
    in_review: t('support.status.inReview', 'In progress'),
    resolved: t('support.status.resolved', 'Resolved'),
  };
  return map[status] ?? status;
}

function ticketRef(ticket: SupportTicket): string {
  if (ticket.rental_booking?.booking_number) {
    return ticket.rental_booking.booking_number;
  }
  if (ticket.order?.order_number) return `#${ticket.order.order_number}`;
  return '';
}

export default function SupportTicketsScreen({
  route,
}: {
  route?: { params?: RouteParams };
}) {
  const { t } = useTranslation();
  const bookingNumber = supportBookingNumber(route?.params?.bookingNumber);
  const rentalBookingId = route?.params?.rentalBookingId?.trim() || '';
  const openCreate = route?.params?.create === true && !!rentalBookingId;
  const { colors, typography, borderRadius, spacing } = useTheme();
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedTicket, setSelectedTicket] = useState<SupportTicket | null>(null);
  const [creating, setCreating] = useState(openCreate);
  const [ticketType, setTicketType] = useState<SupportTicketType>('complaint');
  const [subject, setSubject] = useState(
    bookingNumber
      ? t('support.rentalProblemSubject', 'Problem with rental {{booking}}', {
          booking: bookingNumber,
        })
      : ''
  );
  const [description, setDescription] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const fetchTickets = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await agentApi.support.getTickets();
      setTickets(Array.isArray(list) ? list : []);
    } catch (e: any) {
      setError(e?.message ?? t('common.error', 'Something went wrong'));
      setTickets([]);
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    void fetchTickets();
  }, [fetchTickets]);

  const submitTicket = async () => {
    if (!subject.trim()) {
      setFormError(t('support.subjectRequired', 'Subject is required.'));
      return;
    }
    if (!rentalBookingId && !bookingNumber) {
      setFormError(
        t('support.rentalLinkRequired', 'Open Report a problem from the rental booking.')
      );
      return;
    }
    setSubmitting(true);
    setFormError(null);
    try {
      await agentApi.support.createTicket({
        rentalBookingId: rentalBookingId || undefined,
        type: ticketType,
        subject: subject.trim(),
        description: description.trim() || undefined,
      });
      setCreating(false);
      setNotice(t('support.ticketCreated', 'Your request was sent to support.'));
      setDescription('');
      await fetchTickets();
    } catch (e: any) {
      setFormError(e?.message ?? t('common.error', 'Something went wrong'));
    } finally {
      setSubmitting(false);
    }
  };

  if (loading && tickets.length === 0 && !creating) {
    return (
      <View style={[styles.centered, { backgroundColor: colors.pageBackground }]}>
        <ActivityIndicator size="large" color={colors.primary.main} />
        <Text style={[styles.loadingText, { color: colors.text.secondary }, typography.body2]}>
          {t('common.loading', 'Loading...')}
        </Text>
      </View>
    );
  }

  return (
    <>
      <ScrollView
        style={[styles.container, { backgroundColor: colors.pageBackground }]}
        contentContainerStyle={[styles.content, { gap: spacing.md }]}
        refreshControl={
          <RefreshControl
            refreshing={loading}
            onRefresh={() => void fetchTickets()}
            colors={[colors.primary.main]}
          />
        }
        keyboardShouldPersistTaps="handled"
      >
        {bookingNumber ? (
          <Text style={[typography.body2, { color: colors.text.secondary }]}>
            {t('support.bookingContext', 'This is about booking {{booking}}.', {
              booking: bookingNumber,
            })}
          </Text>
        ) : null}

        {notice ? (
          <Text style={[typography.body2, { color: colors.primary.main }]}>{notice}</Text>
        ) : null}

        {creating && rentalBookingId ? (
          <CreateTicketForm
            ticketType={ticketType}
            subject={subject}
            description={description}
            submitting={submitting}
            formError={formError}
            onType={setTicketType}
            onSubject={setSubject}
            onDescription={setDescription}
            onSubmit={() => void submitTicket()}
            onCancel={() => setCreating(false)}
          />
        ) : null}

        {error ? (
          <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.divider }]}>
            <MaterialCommunityIcons name="alert-circle-outline" size={40} color={colors.error.main} />
            <Text style={[styles.errorText, { color: colors.error.main }, typography.body2]}>
              {error}
            </Text>
          </View>
        ) : tickets.length === 0 && !creating ? (
          <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.divider }]}>
            <MaterialCommunityIcons name="ticket-outline" size={48} color={colors.text.disabled} />
            <Text style={[styles.emptyText, { color: colors.text.secondary }, typography.body2]}>
              {t('support.noTickets', 'No support tickets')}
            </Text>
            <Text style={[styles.emptyHint, { color: colors.text.disabled }, typography.caption]}>
              {bookingNumber
                ? t(
                    'support.noTicketsHintRental',
                    'Describe the problem above to open a ticket for this rental.'
                  )
                : t(
                    'support.noTicketsHint',
                    'Tap Report a problem to open a ticket.'
                  )}
            </Text>
          </View>
        ) : tickets.length > 0 ? (
          <View style={styles.list}>
            {tickets.map((ticket) => (
              <Pressable
                key={ticket.id}
                onPress={() => setSelectedTicket(ticket)}
                style={({ pressed }) => [
                  styles.ticketRow,
                  {
                    backgroundColor: colors.surface,
                    borderColor: colors.divider,
                    opacity: pressed ? 0.9 : 1,
                  },
                ]}
              >
                <View style={[styles.ticketIconWrap, { backgroundColor: colors.primaryTint }]}>
                  <MaterialCommunityIcons
                    name="ticket-outline"
                    size={22}
                    color={colors.primary.main}
                  />
                </View>
                <View style={styles.ticketBody}>
                  <Text
                    style={[styles.ticketSubject, { color: colors.text.primary }, typography.subtitle2]}
                    numberOfLines={2}
                  >
                    {ticket.subject}
                  </Text>
                  <Text style={[styles.ticketMeta, { color: colors.text.secondary }, typography.caption]}>
                    {ticketRef(ticket) ? `${ticketRef(ticket)} · ` : ''}
                    {statusLabel(ticket.status, t)} · {formatDate(ticket.created_at)}
                  </Text>
                </View>
                <MaterialCommunityIcons name="chevron-right" size={20} color={colors.text.disabled} />
              </Pressable>
            ))}
          </View>
        ) : null}
      </ScrollView>

      <AppModal visible={!!selectedTicket} transparent animationType="fade">
        <Pressable style={styles.modalOverlay} onPress={() => setSelectedTicket(null)}>
          <Pressable
            style={[
              styles.modalContent,
              { backgroundColor: colors.surface, borderRadius: borderRadius.lg },
            ]}
            onPress={(e) => e.stopPropagation()}
          >
            {selectedTicket ? (
              <>
                <View style={styles.modalHeader}>
                  <Text
                    style={[styles.modalTitle, { color: colors.text.primary }, typography.subtitle1]}
                    numberOfLines={2}
                  >
                    {selectedTicket.subject}
                  </Text>
                  <Pressable onPress={() => setSelectedTicket(null)} hitSlop={12}>
                    <MaterialCommunityIcons name="close" size={24} color={colors.text.secondary} />
                  </Pressable>
                </View>
                <Text style={[styles.modalMeta, { color: colors.text.secondary }, typography.caption]}>
                  {ticketRef(selectedTicket) ? `${ticketRef(selectedTicket)} · ` : ''}
                  {statusLabel(selectedTicket.status, t)} · {formatDate(selectedTicket.created_at)}
                </Text>
                {selectedTicket.description ? (
                  <Text
                    style={[styles.modalDescription, { color: colors.text.primary }, typography.body2]}
                  >
                    {selectedTicket.description}
                  </Text>
                ) : null}
              </>
            ) : null}
          </Pressable>
        </Pressable>
      </AppModal>
    </>
  );
}

function CreateTicketForm({
  ticketType,
  subject,
  description,
  submitting,
  formError,
  onType,
  onSubject,
  onDescription,
  onSubmit,
  onCancel,
}: {
  ticketType: SupportTicketType;
  subject: string;
  description: string;
  submitting: boolean;
  formError: string | null;
  onType: (type: SupportTicketType) => void;
  onSubject: (value: string) => void;
  onDescription: (value: string) => void;
  onSubmit: () => void;
  onCancel: () => void;
}) {
  const keyboard = useKeyboardFieldNavigation([
    { name: 'subject' },
    { name: 'description', multiline: true },
  ]);

  const { t } = useTranslation();
  const { colors, typography, borderRadius, spacing } = useTheme();
  const types: Array<{ id: SupportTicketType; label: string }> = [
    { id: 'complaint', label: t('support.types.complaint', 'Complaint') },
    { id: 'dispute', label: t('support.types.dispute', 'Dispute') },
    { id: 'question', label: t('support.types.question', 'Question') },
  ];

  return (
    <View
      style={[
        styles.formCard,
        {
          backgroundColor: colors.surface,
          borderColor: colors.divider,
          borderRadius: borderRadius.md,
          gap: spacing.sm,
        },
      ]}
    >
      <Text style={[typography.subtitle1, { color: colors.text.primary, fontWeight: '700' }]}>
        {t('support.reportIssue', 'Report a problem')}
      </Text>
      <View style={styles.typeRow}>
        {types.map((opt) => {
          const selected = ticketType === opt.id;
          return (
            <Pressable
              key={opt.id}
              onPress={() => onType(opt.id)}
              disabled={submitting}
              style={[
                styles.typeChip,
                {
                  borderColor: selected ? colors.primary.main : colors.divider,
                  backgroundColor: selected ? colors.primaryTint : 'transparent',
                },
              ]}
            >
              <Text
                style={[
                  typography.caption,
                  { color: selected ? colors.primary.main : colors.text.secondary },
                ]}
              >
                {opt.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
      <TextInput
        {...keyboard('subject')}
        value={subject}
        onChangeText={onSubject}
        placeholder={t('support.subjectPlaceholder', 'Short summary')}
        placeholderTextColor={colors.text.disabled}
        editable={!submitting}
        style={[
          styles.input,
          {
            borderColor: colors.divider,
            color: colors.text.primary,
            borderRadius: borderRadius.sm,
          },
          typography.body2,
        ]}
      />
      <TextInput
        {...keyboard('description')}
        value={description}
        onChangeText={onDescription}
        placeholder={t('support.descriptionPlaceholder', 'Describe what happened...')}
        placeholderTextColor={colors.text.disabled}
        editable={!submitting}
        multiline
        style={[
          styles.notes,
          {
            borderColor: colors.divider,
            color: colors.text.primary,
            borderRadius: borderRadius.sm,
          },
          typography.body2,
        ]}
      />
      {formError ? (
        <Text style={[typography.caption, { color: colors.error.main }]}>{formError}</Text>
      ) : null}
      <View style={styles.formActions}>
        <Button mode="outlined" onPress={onCancel} disabled={submitting}>
          {t('common.cancel', 'Cancel')}
        </Button>
        <Button
          mode="contained"
          onPress={onSubmit}
          loading={submitting}
          disabled={submitting || !subject.trim()}
        >
          {t('support.submit', 'Send')}
        </Button>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: 20, paddingBottom: 40 },
  centered: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24 },
  loadingText: { marginTop: 12 },
  card: {
    padding: 24,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 140,
  },
  formCard: { padding: 16, borderWidth: 1 },
  typeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  typeChip: { borderWidth: 1, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999 },
  input: { borderWidth: 1, minHeight: 44, paddingHorizontal: 12 },
  notes: { borderWidth: 1, minHeight: 96, paddingHorizontal: 12, paddingTop: 10, textAlignVertical: 'top' },
  formActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8, marginTop: 4 },
  errorText: { marginTop: 12, textAlign: 'center' },
  emptyText: { marginTop: 12, textAlign: 'center' },
  emptyHint: { marginTop: 8, textAlign: 'center' },
  list: { gap: 10 },
  ticketRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 14,
    borderRadius: 12,
    borderWidth: 1,
  },
  ticketIconWrap: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  ticketBody: { flex: 1, minWidth: 0 },
  ticketSubject: {},
  ticketMeta: { marginTop: 4 },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    padding: 24,
  },
  modalContent: { padding: 20, maxHeight: '80%' },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  modalTitle: { flex: 1, marginRight: 12 },
  modalMeta: { marginBottom: 12 },
  modalDescription: {},
});
