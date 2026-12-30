import React, { useEffect, useState } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import type { CountryCode } from 'libphonenumber-js';
import PhoneNumberInput from '../PhoneNumberInput';
import { useProfileMe } from '../../hooks/useProfileMe';
import { pickDefaultPhoneCountry } from '../../utils/deviceDefaultCountry';
import { nationalDigitsToE164 } from '../../utils/phoneLoginUsername';
import { Text } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import { agentApi } from '../../services/agentApi';
import {
  consumeSocialAddPhonePrompt,
  subscribePhoneNumberRequired,
  subscribeSocialAddPhonePrompt,
} from '../../utils/phoneNumberRequiredEvents';

export function PhoneNumberRequiredModal() {
  const { i18n } = useTranslation();
  const isFr = i18n.language?.toLowerCase().startsWith('fr');
  const [visible, setVisible] = useState(false);
  const [action, setAction] = useState<'purchase' | 'withdrawal'>('purchase');
  const [countryIso, setCountryIso] = useState<CountryCode>('CM');
  const [nationalDigits, setNationalDigits] = useState('');
  const { me } = useProfileMe(visible);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [optional, setOptional] = useState(false);

  useEffect(
    () =>
      subscribePhoneNumberRequired((next) => {
        setAction(next);
        setOptional(false);
        setError(null);
        setVisible(true);
      }),
    []
  );

  useEffect(() => {
    const openIfPending = () => {
      if (!consumeSocialAddPhonePrompt()) return;
      setOptional(true);
      setError(null);
      setVisible(true);
    };
    openIfPending();
    return subscribeSocialAddPhonePrompt(openIfPending);
  }, []);

  useEffect(() => {
    if (!visible) return;
    setCountryIso(pickDefaultPhoneCountry(me?.country));
  }, [visible, me?.country]);

  const save = async () => {
    const trimmed = nationalDigitsToE164(countryIso, nationalDigits);
    if (!trimmed) {
      setError(
        isFr
          ? 'Entrez un numéro de téléphone valide.'
          : 'Enter a valid phone number.'
      );
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await agentApi.users.setMyPhone({ phoneNumber: trimmed });
      setVisible(false);
      setNationalDigits('');
    } catch (e: any) {
      setError(
        e?.message ||
          (isFr
            ? 'Impossible d’enregistrer ce numéro. Veuillez réessayer.'
            : 'Could not save this phone number. Please try again.')
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={() => setVisible(false)}>
      <View style={styles.backdrop}>
        <View style={styles.card}>
          <Text variant="titleMedium">
            {isFr ? 'Ajoutez votre numéro de téléphone' : 'Add your phone number'}
          </Text>
          <Text style={styles.body}>
            {optional
              ? isFr
                ? 'Facultatif. Votre numéro sert aux mises à jour de commande. Vous pouvez passer cette étape.'
                : 'Optional. Your number is used for order updates. You can skip this step.'
              : action === 'withdrawal'
              ? isFr
                ? 'Ajoutez un numéro de téléphone pour demander un retrait. Aucun code SMS n’est requis.'
                : 'Add a phone number to request a withdrawal. No SMS code is required.'
              : isFr
                ? 'Ajoutez un numéro de téléphone pour passer votre commande. Aucun code SMS n’est requis.'
                : 'Add a phone number to place your order. No SMS code is required.'}
          </Text>
          <PhoneNumberInput
            countryIso={countryIso}
            nationalDigits={nationalDigits}
            onCountryIsoChange={setCountryIso}
            onNationalDigitsChange={setNationalDigits}
            disabled={busy}
          />
          {error ? <Text style={styles.error}>{error}</Text> : null}
          <View style={styles.row}>
            <Pressable onPress={() => setVisible(false)} disabled={busy}>
              <Text>{optional ? (isFr ? 'Passer' : 'Skip') : isFr ? 'Annuler' : 'Cancel'}</Text>
            </Pressable>
            <Pressable onPress={() => void save()} disabled={busy}>
              <Text style={styles.save}>{isFr ? 'Enregistrer' : 'Save'}</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.4)',
    justifyContent: 'center',
    padding: 24,
  },
  card: { backgroundColor: '#fff', borderRadius: 16, padding: 20, gap: 12 },
  body: { color: '#444' },
  input: {
    borderWidth: 1,
    borderColor: '#ccc',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  error: { color: '#b00020' },
  row: { flexDirection: 'row', justifyContent: 'flex-end', gap: 20 },
  save: { fontWeight: '700' },
});
