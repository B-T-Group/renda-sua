import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Platform, RefreshControl, ScrollView, StyleSheet, View, Linking, Alert } from 'react-native';
import {
  ActivityIndicator,
  Avatar,
  Banner,
  Button,
  Card,
  Chip,
  Dialog,
  IconButton,
  Menu,
  Portal,
  Snackbar,
  Text,
  TextInput,
} from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useTheme } from '../../contexts/ThemeContext';
import type { BusinessRootStackParamList } from '../../navigation/types';
import { useNetworkStatus } from '../../hooks/useNetworkStatus';
import dedicatedAgentsService from '../../services/dedicatedAgentsService';
import {
  extractDedicatedAgentsError,
  mapDedicatedAgentsErrorCode,
  isDedicatedAgentsFeatureHidden,
} from '../../utils/dedicatedAgentsErrors';
import { dedicatedAgentsAnalytics } from '../../services/dedicatedAgentsAnalytics';
import type {
  ApplicantCard,
  DedicatedPostingView,
} from '../../types/dedicatedAgents';
import { spacing } from '../../theme/spacing';
import { LocationEditorBack } from '../../components/business/locations/LocationEditorBack';
import { formatKmSuffix } from '../../utils/formatKm';

/** Shows the applicant's profile picture, falling back to their initial. */
export function ApplicantAvatar({
  photoUrl,
  firstName,
  backgroundColor,
}: {
  photoUrl: string | null | undefined;
  firstName: string;
  backgroundColor: string;
}) {
  const [failed, setFailed] = useState(false);
  if (photoUrl && !failed) {
    return (
      <Avatar.Image
        testID="applicant-avatar-image"
        size={40}
        source={{ uri: photoUrl }}
        onError={() => setFailed(true)}
      />
    );
  }
  return (
    <Avatar.Text
      testID="applicant-avatar-text"
      size={40}
      label={(firstName || '?')[0]}
      style={{ backgroundColor }}
    />
  );
}

type Props = NativeStackScreenProps<BusinessRootStackParamList, 'DedicatedApplicants'>;

export default function DedicatedApplicantsScreen({ route, navigation }: Props) {
  const { locationId, postingId } = route.params;
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { isOffline } = useNetworkStatus();

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [posting, setPosting] = useState<DedicatedPostingView | null>(null);
  const [applications, setApplications] = useState<ApplicantCard[]>([]);
  const [editingTerms, setEditingTerms] = useState(false);
  const [savingTerms, setSavingTerms] = useState(false);
  const [newTerms, setNewTerms] = useState('');
  const [menuVisible, setMenuVisible] = useState(false);
  const [confirmClose, setConfirmClose] = useState(false);
  const [closingPosting, setClosingPosting] = useState(false);
  const [confirmAccept, setConfirmAccept] = useState<{ id: string; name: string } | null>(null);
  const [acceptingApp, setAcceptingApp] = useState<string | null>(null);
  const [snackbarMessage, setSnackbarMessage] = useState<string | null>(null);
  const [notFound, setNotFound] = useState(false);
  const analyticsTracked = useRef(false);

  const loadData = useCallback(async (opts?: { silent?: boolean }) => {
    if (!opts?.silent) {
      setLoading(true);
    }
    try {
      const response = await dedicatedAgentsService.getApplications(locationId, postingId);
      setPosting(response.posting);
      
      // Keep local auto_declined rows when merging poll result (the API doesn't return them)
      setApplications((prev) => {
        const localAutoDeclined = prev.filter((app) => app.status === 'auto_declined');
        const serverApps = response.applications;
        
        // Merge: keep server apps + local auto_declined not in server
        const merged = [...serverApps];
        localAutoDeclined.forEach((autoApp) => {
          if (!serverApps.some((sApp) => sApp.applicationId === autoApp.applicationId)) {
            merged.push(autoApp);
          }
        });
        return merged;
      });
      
      setNewTerms(response.posting.terms || '');
      setNotFound(false);

      // Fire analytics once per visit
      if (!analyticsTracked.current) {
        const pending = response.applications.filter((a) => a.status === 'applied');
        const accepted = response.applications.filter((a) => a.status === 'accepted');
        dedicatedAgentsAnalytics.applicantsViewed({
          platform: Platform.OS as 'ios' | 'android',
          role: 'business',
          locationId,
          postingId,
          pending: pending.length,
          accepted: accepted.length,
        });
        analyticsTracked.current = true;
      }
    } catch (err: any) {
      if (isDedicatedAgentsFeatureHidden(err)) {
        setNotFound(true);
      }
      console.error('Error loading applications:', err);
    } finally {
      if (!opts?.silent) {
        setLoading(false);
      }
      setRefreshing(false);
    }
  }, [locationId, postingId]);

  useEffect(() => {
    loadData();
    const interval = setInterval(() => loadData({ silent: true }), 30000);
    return () => clearInterval(interval);
  }, [loadData]);

  const handleRefresh = useCallback(() => {
    setRefreshing(true);
    loadData();
  }, [loadData]);

  const handleAccept = async (applicationId: string) => {
    try {
      setAcceptingApp(applicationId);
      const response = await dedicatedAgentsService.acceptApplication(locationId, postingId, applicationId);
      
      // Immediately update posting status from response (spec item 2)
      setPosting(response.posting);
      
      // Update applications list: if filled, mark remaining pending as auto_declined
      if (response.posting.status === 'filled') {
        setApplications((prev) =>
          prev.map((app) => {
            if (app.applicationId === applicationId) {
              return { ...app, status: 'accepted', phone: response.application.phone };
            }
            if (app.status === 'applied') {
              return { ...app, status: 'auto_declined' };
            }
            return app;
          })
        );
      } else {
        // Just update the accepted application
        setApplications((prev) =>
          prev.map((app) =>
            app.applicationId === applicationId
              ? { ...app, status: 'accepted', phone: response.application.phone }
              : app
          )
        );
      }
      
      setConfirmAccept(null);

      dedicatedAgentsAnalytics.applicantAccepted({
        platform: Platform.OS as 'ios' | 'android',
        role: 'business',
        locationId,
        postingId,
        applicationId,
        filled: response.posting.status === 'filled',
      });
    } catch (err: any) {
      const { code } = extractDedicatedAgentsError(err);

      const errorCodes = [
        'posting_filled',
        'posting_not_open',
        'posting_expired',
        'application_not_pending',
        'agent_holds_slot',
        'dedicated_agent_assignment_cap_exceeded',
        'slot_disabled',
        'agent_ineligible',
      ];

      if (code && errorCodes.includes(code)) {
        const errorKey = mapDedicatedAgentsErrorCode(code);
        Alert.alert(t('common.error', 'Error'), t(errorKey, 'An error occurred'));
        await loadData({ silent: true });

        dedicatedAgentsAnalytics.actionConflict({
          platform: Platform.OS as 'ios' | 'android',
          role: 'business',
          endpoint: 'accept',
          code: code,
        });
      } else {
        Alert.alert(
          t('common.error', 'Error'),
          t('dedicatedAgents.generic', 'Something went wrong')
        );
      }

      console.error('Error accepting application:', err);
      setConfirmAccept(null);
    } finally {
      setAcceptingApp(null);
    }
  };

  const handleDecline = async (applicationId: string) => {
    try {
      await dedicatedAgentsService.declineApplication(locationId, postingId, applicationId);
      await loadData({ silent: true });

      dedicatedAgentsAnalytics.applicantDeclined({
        platform: Platform.OS as 'ios' | 'android',
        role: 'business',
        locationId,
        postingId,
        applicationId,
      });
    } catch (err: any) {
      const { code } = extractDedicatedAgentsError(err);
      const errorKey = code ? mapDedicatedAgentsErrorCode(code) : 'dedicatedAgents.generic';
      Alert.alert(t('common.error', 'Error'), t(errorKey, 'Something went wrong'));
      console.error('Error declining application:', err);
    }
  };

  const handleUpdateTerms = async () => {
    try {
      setSavingTerms(true);
      await dedicatedAgentsService.updatePosting(locationId, postingId, {
        terms: newTerms.trim() || null,
      });
      await loadData({ silent: true });
      setEditingTerms(false);
      setSnackbarMessage(t('dedicatedAgents.applicant.termsEdited', 'Applicants were notified'));

      dedicatedAgentsAnalytics.postingTermsEdited({
        platform: Platform.OS as 'ios' | 'android',
        role: 'business',
        locationId,
        postingId,
      });
    } catch (err: any) {
      const { code } = extractDedicatedAgentsError(err);
      const errorKey = code ? mapDedicatedAgentsErrorCode(code) : 'dedicatedAgents.generic';
      Alert.alert(t('common.error', 'Error'), t(errorKey, 'Something went wrong'));
      console.error('Error updating terms:', err);
    } finally {
      setSavingTerms(false);
    }
  };

  const handleClose = async () => {
    try {
      setClosingPosting(true);
      const response = await dedicatedAgentsService.closePosting(locationId, postingId);
      setConfirmClose(false);
      navigation.goBack();

      dedicatedAgentsAnalytics.postingClosed({
        platform: Platform.OS as 'ios' | 'android',
        role: 'business',
        locationId,
        postingId,
        autoDeclined: response.autoDeclined,
      });
    } catch (err: any) {
      const { code } = extractDedicatedAgentsError(err);
      const errorKey = code ? mapDedicatedAgentsErrorCode(code) : 'dedicatedAgents.generic';
      Alert.alert(t('common.error', 'Error'), t(errorKey, 'Something went wrong'));
      console.error('Error closing posting:', err);
      setConfirmClose(false);
    } finally {
      setClosingPosting(false);
    }
  };

  if (loading) {
    return (
      <View style={[styles.center, { backgroundColor: colors.background.default }]}>
        <LocationEditorBack onPress={() => navigation.goBack()} />
        <ActivityIndicator size="large" />
      </View>
    );
  }

  if (!posting || notFound) {
    return (
      <View style={[styles.center, { backgroundColor: colors.background.default }]}>
        <LocationEditorBack onPress={() => navigation.goBack()} />
        <Text variant="titleMedium" style={{ color: colors.text.secondary }}>
          {t('dedicatedAgents.noLongerAvailable', 'This posting is no longer available')}
        </Text>
      </View>
    );
  }

  const pending = applications.filter((a) => a.status === 'applied');
  const accepted = applications.filter((a) => a.status === 'accepted');
  const autoDeclined = applications.filter((a) => a.status === 'auto_declined');
  const isOpen = posting.status === 'open';
  const isLastAccept = isOpen && posting.acceptedCount + 1 === posting.headcount;

  return (
    <View style={{ flex: 1, backgroundColor: colors.background.default }}>
      <LocationEditorBack onPress={() => navigation.goBack()} />
      {isOffline && (
        <Banner
          visible
          icon="wifi-off"
          style={{ backgroundColor: colors.warningTint }}
        >
          {t('dedicatedAgents.offline', 'Offline · showing last update')}
        </Banner>
      )}
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingBottom: insets.bottom + spacing.xl },
        ]}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={handleRefresh} />
        }
      >
        <Card style={{ marginBottom: spacing.md }}>
          <Card.Content>
            <View style={styles.header}>
              <View style={{ flex: 1 }}>
                <View style={styles.chips}>
                  {posting.slotKeys.map((slotKey) => (
                    <Chip key={slotKey} compact>
                      {t(`dedicatedAgents.slots.${slotKey}`, slotKey)}
                    </Chip>
                  ))}
                </View>
                <Text variant="bodySmall" style={{ marginTop: spacing.xs }}>
                  {posting.status === 'filled' 
                    ? t('dedicatedAgents.posting.status.filled', 'Filled')
                    : t('dedicatedAgents.posting.progress', '{{accepted}}/{{needed}} accepted', {
                        accepted: posting.acceptedCount,
                        needed: posting.headcount,
                      })}
                </Text>
              </View>

              {isOpen && (
                <Menu
                  visible={menuVisible}
                  onDismiss={() => setMenuVisible(false)}
                  anchor={
                    <IconButton
                      icon="dots-vertical"
                      onPress={() => setMenuVisible(true)}
                      disabled={isOffline}
                      accessibilityLabel={t('dedicatedAgents.accessibilityLabels.moreOptions', 'More options')}
                    />
                  }
                >
                  <Menu.Item
                    leadingIcon="close"
                    onPress={() => {
                      setMenuVisible(false);
                      setConfirmClose(true);
                    }}
                    title={t('common.close', 'Close')}
                  />
                </Menu>
              )}
            </View>

            <View style={{ marginTop: spacing.md }}>
              <View style={styles.termsHeader}>
                <Text variant="titleSmall">
                  {t('dedicatedAgents.form.termsField', 'Terms / notes')}
                </Text>
                {isOpen && !editingTerms && (
                  <IconButton
                    icon="pencil"
                    size={16}
                    onPress={() => setEditingTerms(true)}
                    disabled={isOffline}
                    accessibilityLabel={t('dedicatedAgents.accessibilityLabels.editTerms', 'Edit terms')}
                  />
                )}
              </View>

              {editingTerms ? (
                <View>
                  <TextInput
                    value={newTerms}
                    onChangeText={(text: string) => setNewTerms(text.slice(0, 1000))}
                    multiline
                    numberOfLines={3}
                    mode="outlined"
                    disabled={savingTerms}
                    style={{ marginBottom: spacing.sm }}
                  />
                  <View style={styles.termsActions}>
                    <Button mode="text" onPress={() => setEditingTerms(false)} disabled={savingTerms}>
                      {t('common.cancel', 'Cancel')}
                    </Button>
                    <Button mode="contained" onPress={handleUpdateTerms} loading={savingTerms} disabled={savingTerms}>
                      {t('common.save', 'Save')}
                    </Button>
                  </View>
                </View>
              ) : posting.terms ? (
                <Text variant="bodyMedium" style={{ color: colors.text.secondary }}>
                  {posting.terms}
                </Text>
              ) : (
                <Text
                  variant="bodyMedium"
                  style={{ color: colors.text.secondary, fontStyle: 'italic' }}
                >
                  {t('dedicatedAgents.agent.noTerms', 'No extra terms')}
                </Text>
              )}
            </View>
          </Card.Content>
        </Card>

        {(pending.length > 0 || autoDeclined.length > 0) && (
          <View style={{ marginBottom: spacing.md }}>
            <Text variant="titleMedium" style={{ marginBottom: spacing.sm, marginLeft: spacing.xs }}>
              {t('dedicatedAgents.applicant.title', 'Pending')} ({pending.length})
              {autoDeclined.length > 0 && ` · ${autoDeclined.length} ${t('dedicatedAgents.applicant.autoDeclined', 'auto-declined')}`}
            </Text>
            {autoDeclined.map((app) => (
              <Card
                key={app.applicationId}
                style={{ marginBottom: spacing.sm, opacity: 0.6 }}
              >
                <Card.Content>
                  <View style={styles.applicantRow}>
                    <ApplicantAvatar
                      photoUrl={app.agent.photoUrl}
                      firstName={app.agent.firstName}
                      backgroundColor={colors.primary.main}
                    />
                    <View style={{ flex: 1, marginLeft: spacing.md }}>
                      <Text variant="titleSmall" style={{ fontWeight: '600' }}>
                        {app.agent.firstName}
                      </Text>
                      <Chip compact mode="outlined" style={{ alignSelf: 'flex-start' }}>
                        {t('dedicatedAgents.applicant.autoDeclined', 'Auto-declined')}
                      </Chip>
                    </View>
                  </View>
                </Card.Content>
              </Card>
            ))}
            {pending.map((app) => (
              <Card key={app.applicationId} style={{ marginBottom: spacing.sm }}>
                <Card.Content>
                  <View style={styles.applicantRow}>
                    <ApplicantAvatar
                      photoUrl={app.agent.photoUrl}
                      firstName={app.agent.firstName}
                      backgroundColor={colors.primary.main}
                    />
                    <View style={{ flex: 1, marginLeft: spacing.md }}>
                      <Text variant="titleSmall" style={{ fontWeight: '600' }}>
                        {app.agent.firstName}
                      </Text>
                      <Text variant="bodySmall" style={{ color: colors.text.secondary }}>
                        {t('dedicatedAgents.applicant.stats', 'Joined {{date}} · {{n}} deliveries · {{m}} missed', {
                          date: new Date(app.agent.joinedAt).toLocaleDateString(i18n.language),
                          n: app.deliveriesCompleted,
                          m: app.missedDeliveries,
                        })}
                        {app.onTimePickupPct !== null && ` · ${t('dedicatedAgents.applicant.onTime', '{{pct}}% on-time pickups', { pct: app.onTimePickupPct })}`}
                        {formatKmSuffix(app.distanceKm)}
                      </Text>
                    </View>
                  </View>

                  {isOpen && (
                    <View style={styles.applicantActions}>
                      <Button
                        mode="outlined"
                        onPress={() => handleDecline(app.applicationId)}
                        style={{ flex: 1, marginRight: spacing.xs }}
                        disabled={acceptingApp !== null || isOffline}
                      >
                        {t('dedicatedAgents.applicant.decline', 'Decline')}
                      </Button>
                      <Button
                        mode="contained"
                        onPress={() =>
                          setConfirmAccept({
                            id: app.applicationId,
                            name: app.agent.firstName,
                          })
                        }
                        style={{ flex: 1, marginLeft: spacing.xs }}
                        loading={acceptingApp === app.applicationId}
                        disabled={acceptingApp !== null || isOffline}
                      >
                        {t('dedicatedAgents.applicant.accept', 'Accept')}
                      </Button>
                    </View>
                  )}
                </Card.Content>
              </Card>
            ))}
          </View>
        )}

        {accepted.length > 0 && (
          <View>
            <Text variant="titleMedium" style={{ marginBottom: spacing.sm, marginLeft: spacing.xs }}>
              {t('dedicatedAgents.applicant.accepted', 'Accepted')} ({accepted.length})
            </Text>
            {accepted.map((app) => (
              <Card key={app.applicationId} style={{ marginBottom: spacing.sm }}>
                <Card.Content>
                  <View style={styles.applicantRow}>
                    <ApplicantAvatar
                      photoUrl={app.agent.photoUrl}
                      firstName={app.agent.firstName}
                      backgroundColor={colors.primary.main}
                    />
                    <View style={{ flex: 1, marginLeft: spacing.md }}>
                      <Text variant="titleSmall" style={{ fontWeight: '600' }}>
                        {app.agent.firstName}
                      </Text>
                      {app.phone && (
                        <Button
                          mode="text"
                          icon="phone"
                          onPress={() => Linking.openURL(`tel:${app.phone}`)}
                          compact
                          style={{ alignSelf: 'flex-start', marginLeft: -spacing.sm }}
                        >
                          {app.phone}
                        </Button>
                      )}
                    </View>
                  </View>
                </Card.Content>
              </Card>
            ))}
          </View>
        )}
      </ScrollView>

      <Portal>
        <Dialog visible={!!confirmAccept} onDismiss={() => setConfirmAccept(null)}>
          <Dialog.Title>
            {confirmAccept &&
              (isLastAccept
                ? t(
                    'dedicatedAgents.applicant.acceptLastConfirm',
                    'Accept {{name}}? This fills the request and declines the other applicants.',
                    { name: confirmAccept.name }
                  )
                : t('dedicatedAgents.applicant.acceptConfirm', 'Accept {{name}}?', {
                    name: confirmAccept.name,
                  }))}
          </Dialog.Title>
          <Dialog.Actions>
            <Button onPress={() => setConfirmAccept(null)} disabled={acceptingApp !== null}>
              {t('common.cancel', 'Cancel')}
            </Button>
            <Button 
              onPress={() => confirmAccept && handleAccept(confirmAccept.id)}
              loading={acceptingApp === confirmAccept?.id}
              disabled={acceptingApp !== null}
            >
              {t('dedicatedAgents.applicant.accept', 'Accept')}
            </Button>
          </Dialog.Actions>
        </Dialog>

        <Dialog visible={confirmClose} onDismiss={() => !closingPosting && setConfirmClose(false)}>
          <Dialog.Title>
            {pending.length > 0
              ? t('dedicatedAgents.closeWithCount', 'Close posting ({{count}} will be auto-declined)', {
                  count: pending.length,
                })
              : t(
                  'dedicatedAgents.applicant.closeConfirm',
                  'Close this request? Pending applicants will be declined.'
                )}
          </Dialog.Title>
          <Dialog.Actions>
            <Button onPress={() => setConfirmClose(false)} disabled={closingPosting}>
              {t('common.cancel', 'Cancel')}
            </Button>
            <Button onPress={handleClose} loading={closingPosting} disabled={closingPosting}>
              {t('common.close', 'Close')}
            </Button>
          </Dialog.Actions>
        </Dialog>
      </Portal>

      <Snackbar
        visible={!!snackbarMessage}
        onDismiss={() => setSnackbarMessage(null)}
        duration={3000}
      >
        {snackbarMessage}
      </Snackbar>
    </View>
  );
}

const styles = StyleSheet.create({
  center: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: spacing.md,
  },
  content: {
    padding: spacing.md,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  termsHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.sm,
  },
  termsActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: spacing.sm,
  },
  applicantRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: spacing.sm,
  },
  applicantActions: {
    flexDirection: 'row',
    marginTop: spacing.sm,
  },
});
