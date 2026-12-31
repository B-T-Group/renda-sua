import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  View,
} from 'react-native';
import { Text } from 'react-native-paper';
import { observer } from 'mobx-react-lite';
import { useTranslation } from 'react-i18next';
import { useStore } from '../../stores/RootStore';
import {
  applyPendingBusinessDraft,
  dismissPendingBusinessDraft,
} from '../../services/pendingBusinessDraftService';
import {
  getPendingBusinessDraft,
  subscribePendingBusinessDraft,
} from '../../utils/pendingBusinessDraft';

export const PendingBusinessDraftModal = observer(
  function PendingBusinessDraftModal() {
    const { t } = useTranslation();
    const { auth, persona } = useStore();
    const [pending, setPending] = useState(getPendingBusinessDraft);
    const [ready, setReady] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [notice, setNotice] = useState<{
      userId: string;
      name: string;
    } | null>(null);
    const inFlight = useRef(false);

    useEffect(() => {
      setPending(getPendingBusinessDraft());
      return subscribePendingBusinessDraft((next) => {
        setPending(next);
        setError(null);
      });
    }, []);

    useEffect(() => {
      setReady(false);
      if (!pending) return;
      // Let navigation and any linking modal finish before presenting on iOS.
      const timer = setTimeout(
        () => setReady(true),
        Platform.OS === 'ios' ? 500 : 0
      );
      return () => clearTimeout(timer);
    }, [pending]);

    useEffect(() => {
      if (
        notice &&
        (!auth.isAuthenticated || auth.user?.id !== notice.userId)
      ) {
        setNotice(null);
      }
      if (pending) setNotice(null);
    }, [auth.isAuthenticated, auth.user?.id, notice, pending]);

    const current =
      pending && auth.isAuthenticated && auth.user?.id === pending.userId
        ? pending
        : null;
    const currentNotice =
      notice && auth.isAuthenticated && auth.user?.id === notice.userId
        ? notice
        : null;
    const visible = Boolean((current && ready) || currentNotice);

    const dismiss = () => {
      if (inFlight.current) return;
      setNotice(null);
      if (current) dismissPendingBusinessDraft(current);
    };

    const confirm = async () => {
      if (!current || inFlight.current) return;
      inFlight.current = true;
      setBusy(true);
      setError(null);
      try {
        const result = await applyPendingBusinessDraft(current);
        if (!auth.isAuthenticated || auth.user?.id !== current.userId) return;
        if (result.status === 'applied') {
          try {
            await persona.refreshPersonasFromServer();
            if (auth.isAuthenticated && auth.user?.id === current.userId) {
              await persona.selectPersona('business');
            }
          } catch {
            // The business was created; the next persona load will pick it up.
          }
        } else if (result.status === 'already_exists') {
          setNotice({ userId: current.userId, name: result.existingName });
        } else {
          setError(
            t('presignup.addBusinessFailed', 'Could not add this business.')
          );
        }
      } catch {
        setError(
          t('presignup.addBusinessFailed', 'Could not add this business.')
        );
      } finally {
        inFlight.current = false;
        setBusy(false);
      }
    };

    return (
      <Modal
        visible={visible}
        animationType="fade"
        transparent
        onRequestClose={dismiss}
      >
        <View style={styles.backdrop}>
          <View style={styles.card} accessibilityViewIsModal>
            <Text style={styles.title} accessibilityRole="header">
              {currentNotice
                ? t(
                    'presignup.addBusinessExistsTitle',
                    'You already have a business'
                  )
                : t('presignup.addBusinessTitle', {
                    defaultValue: 'Add {{name}} to your account?',
                    name:
                      current?.name ||
                      t('presignup.addBusinessFallbackName', 'your business'),
                  })}
            </Text>
            <Text style={styles.subtitle}>
              {currentNotice
                ? currentNotice.name
                  ? t('presignup.addBusinessExists', {
                      defaultValue:
                        'Your account already has a business ({{name}}). It was not changed.',
                      name: currentNotice.name,
                    })
                  : t(
                      'presignup.addBusinessExistsGeneric',
                      'Your account already has a business. It was not changed.'
                    )
                : t(
                    'presignup.addBusinessSubtitle',
                    'You are signed in. Would you like to add this business to your existing account?'
                  )}
            </Text>
            {error ? (
              <Text style={styles.error} accessibilityRole="alert">
                {error}
              </Text>
            ) : null}
            {!currentNotice ? (
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ disabled: busy, busy }}
                disabled={busy}
                onPress={() => void confirm()}
                style={styles.primary}
                testID="pending-business-confirm"
              >
                {busy ? (
                  <ActivityIndicator color="#fff" />
                ) : (
                  <Text style={styles.primaryText}>
                    {t('presignup.addBusinessConfirm', 'Add business')}
                  </Text>
                )}
              </Pressable>
            ) : null}
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ disabled: busy }}
              disabled={busy}
              onPress={dismiss}
              style={styles.secondary}
              testID="pending-business-dismiss"
            >
              <Text style={styles.secondaryText}>
                {currentNotice
                  ? t('presignup.addBusinessClose', 'Close')
                  : t('presignup.addBusinessNotNow', 'Not now')}
              </Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    );
  }
);

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: 'center',
    padding: 24,
    backgroundColor: 'rgba(0,0,0,0.45)',
  },
  card: { backgroundColor: '#fff', borderRadius: 16, padding: 20 },
  title: { fontSize: 18, fontWeight: '700', marginBottom: 8, color: '#111827' },
  subtitle: { color: '#4B5563', marginBottom: 16 },
  error: { color: '#B91C1C', marginBottom: 12 },
  primary: {
    backgroundColor: '#2563EB',
    borderRadius: 10,
    paddingVertical: 12,
    alignItems: 'center',
    marginBottom: 8,
  },
  primaryText: { color: '#fff', fontWeight: '700' },
  secondary: { borderRadius: 10, paddingVertical: 10, alignItems: 'center' },
  secondaryText: { color: '#4B5563', fontWeight: '600' },
});
