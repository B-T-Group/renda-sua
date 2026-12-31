import React, { useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { Button, Icon, Text } from 'react-native-paper';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../contexts/ThemeContext';
import TermsScreen from '../../screens/shared/TermsScreen';
import PrivacyPolicyScreen from '../../screens/shared/PrivacyPolicyScreen';
import SignupErrorBoundary from '../common/SignupErrorBoundary';
import { SignupCountryPicker } from '../signup/SignupCountryPicker';
import { socialSignupBody, socialSignupCopy } from '../../utils/socialSignup';
import { SocialSigningInOverlay } from './SocialSigningInOverlay';

type Props = {
  visible: boolean;
  email?: string;
  firstName: string;
  lastName: string;
  country: string;
  acceptedTerms: boolean;
  busy: boolean;
  error: string | null;
  onFirstName: (v: string) => void;
  onLastName: (v: string) => void;
  onCountry: (v: string) => void;
  onTerms: (v: boolean) => void;
  onCreate: () => void;
  onLink: () => void;
  onCancel: () => void;
  linking: boolean;
  onBackFromLink: () => void;
  linkContent: React.ReactNode;
};

function Content(props: Props) {
  const { i18n } = useTranslation();
  const copy = socialSignupCopy(i18n?.language);
  const { colors, spacing, typography } = useTheme();
  const insets = useSafeAreaInsets();
  const [legal, setLegal] = useState<'terms' | 'privacy' | null>(null);

  const back = () => {
    if (legal) return setLegal(null);
    if (props.busy) return;
    if (props.linking) return props.onBackFromLink();
    props.onCancel();
  };
  const inputStyle = [
    styles.input,
    {
      backgroundColor: colors.surface,
      borderColor: colors.divider,
      color: colors.text.primary,
    },
  ];

  return (
    <View
      style={[
        styles.root,
        {
          backgroundColor: colors.pageBackground,
          paddingTop: insets.top + spacing.sm,
          paddingLeft: insets.left,
          paddingRight: insets.right,
        },
      ]}
      testID="social-signup-page"
    >
      <View style={{ paddingHorizontal: spacing.md, flexDirection: 'row' }}>
        <Pressable
          onPress={back}
          disabled={props.busy && !legal}
          accessibilityRole="button"
          accessibilityLabel={
            legal || props.linking
              ? i18n?.language?.startsWith('fr')
                ? 'Retour'
                : 'Back'
              : copy.back
          }
          accessibilityState={{ disabled: props.busy && !legal }}
          style={styles.back}
          testID="social-signup-back"
        >
          <Icon source="arrow-left" size={24} color={colors.text.primary} />
        </Pressable>
      </View>
      {legal ? (
        <View style={{ flex: 1, paddingBottom: insets.bottom }}>
          {legal === 'terms' ? <TermsScreen /> : <PrivacyPolicyScreen />}
        </View>
      ) : (
        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <ScrollView
            contentContainerStyle={{
              paddingHorizontal: spacing.lg,
              paddingBottom: insets.bottom + spacing.xl,
            }}
            keyboardShouldPersistTaps="handled"
          >
            {props.linking ? (
              <>
                {props.linkContent}
                <Pressable
                  onPress={props.onCancel}
                  disabled={props.busy}
                  accessibilityRole="button"
                  style={styles.secondary}
                >
                  <Text
                    style={[
                      styles.secondaryText,
                      { color: colors.text.secondary },
                    ]}
                  >
                    {copy.cancel}
                  </Text>
                </Pressable>
              </>
            ) : (
              <>
                <Text
                  accessibilityRole="header"
                  style={{
                    fontSize: typography.h1.fontSize,
                    lineHeight: typography.h1.lineHeight,
                    fontWeight: '700',
                    color: colors.text.primary,
                    marginBottom: spacing.xs,
                  }}
                >
                  {copy.title}
                </Text>
                <Text
                  style={[styles.subtitle, { color: colors.text.secondary }]}
                >
                  {socialSignupBody(props.email, i18n?.language)}
                </Text>
                {props.error ? (
                  <Text accessibilityRole="alert" style={styles.error}>
                    {props.error}
                  </Text>
                ) : null}
                <View
                  style={[styles.card, { backgroundColor: colors.surface }]}
                >
                  <Text style={[styles.label, { color: colors.text.primary }]}>
                    {copy.firstName}
                  </Text>
                  <TextInput
                    style={inputStyle}
                    value={props.firstName}
                    onChangeText={props.onFirstName}
                    accessibilityLabel={copy.firstName}
                    placeholder={copy.firstName}
                    placeholderTextColor={colors.text.secondary}
                    autoComplete="given-name"
                    textContentType="givenName"
                    autoCapitalize="words"
                    maxLength={100}
                    editable={!props.busy}
                    testID="social-signup-first-name"
                  />
                  <Text style={[styles.label, { color: colors.text.primary }]}>
                    {copy.lastName}
                  </Text>
                  <TextInput
                    style={inputStyle}
                    value={props.lastName}
                    onChangeText={props.onLastName}
                    accessibilityLabel={copy.lastName}
                    placeholder={copy.lastName}
                    placeholderTextColor={colors.text.secondary}
                    autoComplete="family-name"
                    textContentType="familyName"
                    autoCapitalize="words"
                    maxLength={100}
                    editable={!props.busy}
                    testID="social-signup-last-name"
                  />
                  <SignupCountryPicker
                    value={props.country}
                    onChange={props.onCountry}
                    disabled={props.busy}
                    wrap
                  />
                </View>
                <View style={styles.terms}>
                  <Pressable
                    accessibilityRole="checkbox"
                    accessibilityLabel={
                      copy.accept +
                      copy.terms +
                      copy.and +
                      copy.privacy +
                      copy.end
                    }
                    accessibilityState={{
                      checked: props.acceptedTerms,
                      disabled: props.busy,
                    }}
                    disabled={props.busy}
                    hitSlop={8}
                    onPress={() => props.onTerms(!props.acceptedTerms)}
                    testID="social-signup-terms"
                  >
                    <Icon
                      source={
                        props.acceptedTerms
                          ? 'checkbox-marked'
                          : 'checkbox-blank-outline'
                      }
                      size={24}
                      color={
                        props.acceptedTerms
                          ? colors.primary.main
                          : colors.text.secondary
                      }
                    />
                  </Pressable>
                  <Text
                    style={{
                      flex: 1,
                      color: colors.text.primary,
                      lineHeight: 21,
                    }}
                  >
                    <Text
                      onPress={() =>
                        !props.busy && props.onTerms(!props.acceptedTerms)
                      }
                    >
                      {copy.accept}
                    </Text>
                    <Text
                      accessibilityRole="link"
                      onPress={() => setLegal('terms')}
                      style={{
                        color: colors.primary.main,
                        textDecorationLine: 'underline',
                      }}
                    >
                      {copy.terms}
                    </Text>
                    {copy.and}
                    <Text
                      accessibilityRole="link"
                      onPress={() => setLegal('privacy')}
                      style={{
                        color: colors.primary.main,
                        textDecorationLine: 'underline',
                      }}
                    >
                      {copy.privacy}
                    </Text>
                    {copy.end}
                  </Text>
                </View>
                <Button
                  mode="contained"
                  onPress={props.onCreate}
                  disabled={props.busy}
                  loading={props.busy}
                  style={styles.cta}
                  testID="social-signup-create"
                >
                  {props.busy ? copy.creating : copy.create}
                </Button>
                <Pressable
                  onPress={props.onLink}
                  disabled={props.busy}
                  accessibilityRole="link"
                  style={styles.secondary}
                  testID="social-signup-link"
                >
                  <Text
                    style={[
                      styles.secondaryText,
                      { color: colors.primary.main },
                    ]}
                  >
                    {copy.link}
                  </Text>
                </Pressable>
              </>
            )}
          </ScrollView>
        </KeyboardAvoidingView>
      )}
      <SocialSigningInOverlay />
    </View>
  );
}

export function SocialSignupPage(props: Props) {
  return (
    <Modal
      visible={props.visible}
      animationType="slide"
      presentationStyle="fullScreen"
      transparent={false}
      statusBarTranslucent
      onRequestClose={() => {
        if (props.busy) return;
        if (props.linking) props.onBackFromLink();
        else props.onCancel();
      }}
    >
      <SignupErrorBoundary onBack={props.onCancel}>
        <Content {...props} />
      </SignupErrorBoundary>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  back: { padding: 8, minWidth: 44, minHeight: 44, justifyContent: 'center' },
  subtitle: { fontSize: 15, marginBottom: 20 },
  card: { borderRadius: 16, padding: 16, marginBottom: 16 },
  label: { fontWeight: '600', marginBottom: 6 },
  input: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 16,
    marginBottom: 12,
  },
  terms: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    marginBottom: 8,
  },
  cta: { marginTop: 16, borderRadius: 12 },
  secondary: { alignItems: 'center', paddingVertical: 16 },
  secondaryText: { fontWeight: '600', textAlign: 'center' },
  error: { color: '#DC2626', marginBottom: 8, fontWeight: '600' },
});
