import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../../contexts/ThemeContext';

type Props = { children: React.ReactNode; onBack: () => void };

class Boundary extends React.Component<Props, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: unknown, info: React.ErrorInfo) {
    console.error('Signup flow error', error, info.componentStack);
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <SignupFallback
        onRetry={() => this.setState({ failed: false })}
        onBack={() => {
          this.setState({ failed: false });
          this.props.onBack();
        }}
      />
    );
  }
}

function SignupFallback({
  onRetry,
  onBack,
}: {
  onRetry: () => void;
  onBack: () => void;
}) {
  const { t, i18n } = useTranslation();
  const fr = i18n?.language?.toLowerCase().startsWith('fr');
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <View
      testID="signup-error-boundary"
      style={[
        styles.container,
        { backgroundColor: colors.pageBackground, paddingTop: insets.top + 24 },
      ]}
    >
      <Text
        accessibilityRole="header"
        style={[styles.title, { color: colors.text.primary }]}
      >
        {t(
          'presignup.errorTitle',
          fr ? 'Impossible d’afficher cette étape' : 'Couldn’t show this step'
        )}
      </Text>
      <Text style={[styles.body, { color: colors.text.secondary }]}>
        {t(
          'presignup.errorBody',
          fr
            ? 'Réessayez ou revenez en arrière pour continuer votre inscription.'
            : 'Try again or go back to continue signing up.'
        )}
      </Text>
      <Pressable
        accessibilityRole="button"
        onPress={onRetry}
        style={[styles.retry, { backgroundColor: colors.primary.main }]}
      >
        <Text style={{ color: colors.primary.contrast, fontWeight: '700' }}>
          {t('common.retry', fr ? 'Réessayer' : 'Retry')}
        </Text>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        onPress={onBack}
        style={styles.back}
      >
        <Text style={{ color: colors.primary.main }}>
          {t('common.back', fr ? 'Retour' : 'Back')}
        </Text>
      </Pressable>
    </View>
  );
}

export default function SignupErrorBoundary(props: Props) {
  return <Boundary {...props} />;
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 24,
  },
  title: {
    fontSize: 22,
    fontWeight: '700',
    textAlign: 'center',
    marginBottom: 12,
  },
  body: { fontSize: 16, textAlign: 'center', marginBottom: 24 },
  retry: {
    minWidth: 200,
    paddingVertical: 14,
    paddingHorizontal: 24,
    alignItems: 'center',
    borderRadius: 12,
  },
  back: { marginTop: 16, padding: 12 },
});
