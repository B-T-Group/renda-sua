import React, { useEffect, useState, useSyncExternalStore } from 'react';
import {
  BackHandler,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  View,
} from 'react-native';
import type { CountryCode } from 'libphonenumber-js';
import PhoneNumberInput from '../PhoneNumberInput';
import { useProfileMe } from '../../hooks/useProfileMe';
import { pickDefaultPhoneCountry } from '../../utils/deviceDefaultCountry';
import { nationalDigitsToE164 } from '../../utils/phoneLoginUsername';
import { Portal, Text } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import { agentApi } from '../../services/agentApi';
import {
  consumeSocialAddPhonePrompt,
  finishSocialAddPhonePrompt,
  isSocialAddPhonePromptActive,
  subscribeSocialAddPhonePromptActive,
  subscribePhoneNumberRequired,
  subscribeSocialAddPhonePrompt,
} from '../../utils/phoneNumberRequiredEvents';

const IOS_SOCIAL_PHONE_DELAY_MS = 600;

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
  const socialPromptActive = useSyncExternalStore(
    subscribeSocialAddPhonePromptActive,
    isSocialAddPhonePromptActive,
    isSocialAddPhonePromptActive
  );
  useEffect(() => {
    if (optional && !socialPromptActive) {
      setVisible(false);
      setOptional(false);
    }
  }, [optional, socialPromptActive]);

  useEffect(
    () =>
      subscribePhoneNumberRequired((next) => {
        finishSocialAddPhonePrompt();
        setAction(next);
        setOptional(false);
        setError(null);
        setVisible(true);
      }),
    []
  );

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const open = () => {
      timer = null;
      if (!consumeSocialAddPhonePrompt()) return;
      Keyboard.dismiss();
      setOptional(true);
      setError(null);
      setVisible(true);
    };
    const openIfPending = () => {
      if (timer) return;
      // Give the previous screen and any native authentication sheet time to close.
      timer = setTimeout(
        open,
        Platform.OS === 'ios' ? IOS_SOCIAL_PHONE_DELAY_MS : 0
      );
    };
    openIfPending();
    const unsubscribe = subscribeSocialAddPhonePrompt(openIfPending);
    return () => {
      unsubscribe();
      if (timer) clearTimeout(timer);
    };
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
      close();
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

  const close = () => {
    Keyboard.dismiss();
    setVisible(false);
    if (optional) finishSocialAddPhonePrompt();
  };

  const dismissOptional = () => {
    if (!busy) close();
  };

  useEffect(() => {
    if (!visible || !optional) return undefined;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!busy) {
        Keyboard.dismiss();
        setVisible(false);
        finishSocialAddPhonePrompt();
      }
      return true;
    });
    return () => sub.remove();
  }, [visible, optional, busy]);

  const card = (
    <View style={styles.card} accessibilityViewIsModal={optional}>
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
        <Pressable onPress={close} disabled={busy}>
          <Text>
            {optional
              ? isFr
                ? 'Passer'
                : 'Skip'
              : isFr
              ? 'Annuler'
              : 'Cancel'}
          </Text>
        </Pressable>
        <Pressable onPress={() => void save()} disabled={busy}>
          <Text style={styles.save}>{isFr ? 'Enregistrer' : 'Save'}</Text>
        </Pressable>
      </View>
    </View>
  );

  if (optional) {
    // An in-app overlay cannot conflict with iOS native modal transitions.
    // Closing it unmounts both the card and its touch-blocking backdrop.
    if (!visible) return null;
    return (
      <Portal>
        <KeyboardAvoidingView
          testID="social-phone-prompt"
          style={[styles.overlay, styles.backdrop]}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <Pressable
            testID="social-phone-backdrop"
            accessibilityRole="button"
            accessibilityLabel={isFr ? 'Passer' : 'Skip'}
            style={StyleSheet.absoluteFill}
            onPress={dismissOptional}
          />
          {card}
        </KeyboardAvoidingView>
      </Portal>
    );
  }

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={close}
    >
      <View style={styles.backdrop}>{card}</View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    zIndex: 10001,
    elevation: 10001,
  },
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
