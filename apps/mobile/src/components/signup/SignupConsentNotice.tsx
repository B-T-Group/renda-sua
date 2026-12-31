import React, { useState } from 'react';
import { Text } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import * as WebBrowser from 'expo-web-browser';
import { useTheme } from '../../contexts/ThemeContext';

export async function openSignupLegalPage(page: 'terms' | 'privacy'): Promise<void> {
  const url = page === 'terms' ? 'https://rendasua.com/terms' : 'https://rendasua.com/privacy';
  await WebBrowser.openBrowserAsync(url);
}

export function SignupConsentNotice({ disabled = false }: { disabled?: boolean }) {
  const { i18n } = useTranslation();
  const fr = i18n?.language?.toLowerCase().startsWith('fr');
  const { colors } = useTheme();
  const [failed, setFailed] = useState(false);
  const open = async (page: 'terms' | 'privacy') => {
    if (disabled) return;
    setFailed(false);
    try {
      await openSignupLegalPage(page);
    } catch {
      setFailed(true);
    }
  };
  const link = { color: colors.primary.main, textDecorationLine: 'underline' as const };
  return (
    <>
      <Text testID="signup-consent-notice" style={{ fontSize: 12.5, lineHeight: 18, color: colors.text.secondary, textAlign: 'center', marginTop: 12, marginBottom: 8 }}>
        {fr ? 'En continuant, vous acceptez nos ' : 'By continuing, you agree to our '}
        <Text accessibilityRole="link" suppressHighlighting={false} onPress={() => void open('terms')} style={link} testID="signup-consent-terms">
          {fr ? 'Conditions d’utilisation' : 'Terms'}
        </Text>
        {fr ? ' et notre ' : ' and '}
        <Text accessibilityRole="link" onPress={() => void open('privacy')} style={link} testID="signup-consent-privacy">
          {fr ? 'Politique de confidentialité' : 'Privacy Policy'}
        </Text>
      </Text>
      {failed ? (
        <Text accessibilityRole="alert" style={{ color: '#DC2626', textAlign: 'center', fontSize: 12.5 }}>
          {fr ? 'Impossible d’ouvrir cette page. Veuillez réessayer.' : 'Could not open this page. Please try again.'}
        </Text>
      ) : null}
    </>
  );
}
