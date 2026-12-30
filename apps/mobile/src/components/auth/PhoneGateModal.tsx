import React, { useEffect, useState } from 'react';
import { Modal, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { Text } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import { api } from '../../services/apiClient';
import { subscribePhoneGate, type PhoneGateTrigger } from '../../utils/phoneGateEvents';

export const PhoneGateModal: React.FC = () => {
  const { i18n } = useTranslation();
  const isFr = i18n?.language?.toLowerCase().startsWith('fr');

  const [visible, setVisible] = useState(false);
  const [trigger, setTrigger] = useState<PhoneGateTrigger>('order');
  const [step, setStep] = useState<'phone' | 'code'>('phone');
  const [phoneInput, setPhoneInput] = useState('');
  const [code, setCode] = useState('');
  const [maskedPhone, setMaskedPhone] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [phoneTaken, setPhoneTaken] = useState(false);

  useEffect(() => {
    return subscribePhoneGate((nextTrigger) => {
      setTrigger(nextTrigger);
      setStep('phone');
      setCode('');
      setError(null);
      setPhoneTaken(false);
      setVisible(true);
    });
  }, []);

  const handleSend = async () => {
    const e164 = phoneInput.trim();
    if (!e164.startsWith('+') || e164.length < 8) {
      setError(
        isFr
          ? 'Entrez votre numéro au format international (ex. +237690000000).'
          : 'Enter your phone number in international format (e.g. +237690000000).'
      );
      return;
    }
    setError(null);
    setPhoneTaken(false);
    setBusy(true);
    try {
      const res = await api.post<{ alreadyVerified?: boolean; maskedPhone?: string }>(
        '/users/me/phone/verification/start',
        { phone_number: e164 }
      );
      if (res?.alreadyVerified) {
        setVisible(false);
        return;
      }
      setMaskedPhone(res?.maskedPhone || e164);
      setStep('code');
    } catch (e: any) {
      if (e?.status === 409 || e?.code === 'PHONE_TAKEN') {
        setPhoneTaken(true);
        setError(
          isFr
            ? 'Ce numéro appartient déjà à un autre compte. Connectez-vous à ce compte.'
            : 'This phone number belongs to another account. Log in to that account instead.'
        );
      } else {
        setError(e?.message || 'Could not send SMS code');
      }
    } finally {
      setBusy(false);
    }
  };

  const handleConfirm = async () => {
    if (code.trim().length < 4) return;
    setError(null);
    setBusy(true);
    try {
      await api.post('/users/me/phone/verification/confirm', {
        phone_number: phoneInput.trim(),
        code: code.trim(),
      });
      setVisible(false);
    } catch (e: any) {
      setError(e?.message || 'Invalid or expired code');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      transparent
      onRequestClose={() => !busy && setVisible(false)}
    >
      <View style={styles.backdrop}>
        <View style={styles.card}>
          <Text style={styles.title}>
            {isFr ? 'Vérifiez votre numéro de téléphone' : 'Verify your phone number'}
          </Text>
          <Text style={styles.sub}>
            {isFr
              ? 'Utilisez un numéro WhatsApp pour recevoir les mises à jour de commande.'
              : 'Use a WhatsApp number to receive order updates.'}
          </Text>
          {error ? <Text style={styles.error}>{error}</Text> : null}
          {step === 'phone' ? (
            <>
              <TextInput
                style={styles.input}
                placeholder="+237 6XX XXX XXX"
                value={phoneInput}
                onChangeText={setPhoneInput}
                keyboardType="phone-pad"
              />
              <Pressable
                style={styles.btn}
                disabled={busy}
                onPress={() => void handleSend()}
              >
                <Text style={styles.btnLabel}>
                  {isFr ? 'Envoyer le code SMS' : 'Send SMS code'}
                </Text>
              </Pressable>
            </>
          ) : (
            <>
              <Text style={styles.hint}>
                {isFr ? `Code envoyé au ${maskedPhone}` : `Code sent to ${maskedPhone}`}
              </Text>
              <TextInput
                style={styles.input}
                placeholder={isFr ? 'Code à 4 chiffres' : '4-digit code'}
                value={code}
                onChangeText={(v) => setCode(v.replace(/\D/g, '').slice(0, 8))}
                keyboardType="number-pad"
              />
              <Pressable
                style={styles.btn}
                disabled={busy || code.length < 4}
                onPress={() => void handleConfirm()}
              >
                <Text style={styles.btnLabel}>
                  {isFr ? 'Confirmer le numéro' : 'Confirm phone number'}
                </Text>
              </Pressable>
            </>
          )}
          <Pressable
            style={styles.cancel}
            disabled={busy}
            onPress={() => setVisible(false)}
          >
            <Text style={styles.cancelText}>
              {phoneTaken
                ? isFr ? 'Fermer et se connecter' : 'Close to log in instead'
                : isFr ? 'Plus tard' : 'Later'}
            </Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    padding: 20,
  },
  card: { backgroundColor: '#FFFFFF', borderRadius: 16, padding: 20, gap: 10 },
  title: { fontSize: 18, fontWeight: '700', color: '#0F172A' },
  sub: { fontSize: 13.5, color: '#475569' },
  hint: { fontSize: 12.5, color: '#64748B' },
  error: { color: '#B91C1C', fontSize: 13 },
  input: {
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 10,
    paddingHorizontal: 12,
    height: 44,
    fontSize: 15,
  },
  btn: {
    height: 46,
    borderRadius: 10,
    backgroundColor: '#0A4FB5',
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnLabel: { color: '#FFFFFF', fontWeight: '700', fontSize: 15 },
  cancel: { alignItems: 'center', paddingVertical: 8 },
  cancelText: { color: '#64748B', fontWeight: '600' },
});
