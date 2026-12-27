import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Button, Text } from 'react-native-paper';
import type { CountryCode } from 'libphonenumber-js';
import { isValidPhoneNumber } from 'libphonenumber-js';
import PhoneNumberInput from '../../PhoneNumberInput';
import { SignupTextField } from '../SignupTextField';
import {
  SearchablePickerModal,
  type PickerRow,
} from '../../forms/SearchablePickerModal';
import { useTheme } from '../../../contexts/ThemeContext';
import { spacing } from '../../../theme';
import { isoToFlagEmoji } from '../../../utils/countryFlagEmoji';
import { nationalDigitsToE164 } from '../../../utils/phoneLoginUsername';
import { useKeyboardFieldNavigation } from '../../../hooks/useKeyboardFieldNavigation';

export interface ContactStepProps {
  country: string;
  countryLabel: string;
  countryRows: PickerRow[];
  countryPickerOpen: boolean;
  onOpenCountryPicker: () => void;
  onCloseCountryPicker: () => void;
  onSelectCountry: (code: string) => void;
  firstName: string;
  lastName: string;
  email: string;
  phoneCountry: CountryCode;
  phoneNationalDigits: string;
  emailTaken: boolean;
  checkingEmail: boolean;
  phoneTaken?: boolean;
  checkingPhone?: boolean;
  disabled?: boolean;
  /** When market country is known, Stripe countries make phone optional. */
  phoneOptional?: boolean;
  /** Lock dial-code to market/device country (signup keeps phone tied to market). */
  disableCountryPicker?: boolean;
  onChangeFirstName: (v: string) => void;
  onChangeLastName: (v: string) => void;
  onChangeEmail: (v: string) => void;
  onChangePhoneCountry: (v: CountryCode) => void;
  onChangePhoneNationalDigits: (v: string) => void;
  onLoginInstead?: () => void;
  loginInsteadBusy?: boolean;
  /** Opens the "log in with this phone" handoff for a taken phone number. */
  onPhoneLoginInstead?: () => void;
}

export function ContactStep({
  country,
  countryLabel,
  countryRows,
  countryPickerOpen,
  onOpenCountryPicker,
  onCloseCountryPicker,
  onSelectCountry,
  firstName,
  lastName,
  email,
  phoneCountry,
  phoneNationalDigits,
  emailTaken,
  checkingEmail,
  phoneTaken = false,
  checkingPhone = false,
  disabled,
  phoneOptional = true,
  disableCountryPicker = false,
  onChangeFirstName,
  onChangeLastName,
  onChangeEmail,
  onChangePhoneCountry,
  onChangePhoneNationalDigits,
  onLoginInstead,
  loginInsteadBusy = false,
  onPhoneLoginInstead,
}: ContactStepProps) {
  const keyboard = useKeyboardFieldNavigation([
    { name: 'firstName' },
    { name: 'lastName' },
    { name: 'email' },
    { name: 'phone' },
  ]);

  const { t } = useTranslation();
  const { colors, borderRadius } = useTheme();
  const phoneE164 = nationalDigitsToE164(phoneCountry, phoneNationalDigits);
  const phoneValid = Boolean(phoneE164 && isValidPhoneNumber(phoneE164));
  const phoneEntered = phoneNationalDigits.trim().length > 0;

  return (
    <View style={styles.wrap}>
      <Pressable
        onPress={onOpenCountryPicker}
        disabled={disabled}
        accessibilityRole="button"
        accessibilityLabel={t('addresses.pickCountry', 'Select country')}
        style={({ pressed }) => [
          styles.countryRow,
          {
            borderRadius: borderRadius.md,
            borderColor: colors.divider,
            backgroundColor: colors.surface,
            opacity: pressed ? 0.85 : disabled ? 0.6 : 1,
          },
        ]}
      >
        <View style={styles.countryLeft}>
          <Text style={styles.countryFlag}>{isoToFlagEmoji(country)}</Text>
          <Text
            variant="bodyMedium"
            style={{ color: colors.text.primary, fontWeight: '600' }}
            numberOfLines={1}
          >
            {countryLabel}
          </Text>
        </View>
        <Text
          variant="labelLarge"
          style={{ color: colors.primary.main, fontWeight: '600' }}
        >
          {t('common.change', 'Change')}
        </Text>
      </Pressable>

      <View style={styles.nameRow}>
        <SignupTextField
          {...keyboard('firstName')}
          label={t('auth.firstName', 'First name')}
          value={firstName}
          onChangeText={onChangeFirstName}
          disabled={disabled}
          autoCapitalize="words"
          textContentType="givenName"
          autoComplete="given-name"
        />
        <SignupTextField
          {...keyboard('lastName')}
          label={t('auth.lastName', 'Last name')}
          value={lastName}
          onChangeText={onChangeLastName}
          disabled={disabled}
          autoCapitalize="words"
          textContentType="familyName"
          autoComplete="family-name"
        />
      </View>

      <SignupTextField
        {...keyboard('email')}
        label={t('auth.email', 'Email')}
        value={email}
        onChangeText={onChangeEmail}
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="email-address"
        textContentType="emailAddress"
        autoComplete="email"
        disabled={disabled}
        hasError={emailTaken}
      />

      {emailTaken ? (
        <View style={styles.emailTakenRow}>
          <Text
            variant="bodySmall"
            style={[styles.emailTakenText, { color: colors.error.main }]}
          >
            {t('auth.signupFlow.emailTaken', 'This email is already in use.')}
          </Text>
          {onLoginInstead ? (
            <Button
              mode="text"
              compact
              onPress={onLoginInstead}
              loading={loginInsteadBusy}
              disabled={disabled || loginInsteadBusy}
              style={styles.loginInsteadBtn}
            >
              {t('auth.signupFlow.logInInstead', 'Log in instead')}
            </Button>
          ) : null}
        </View>
      ) : null}

      {checkingEmail && !emailTaken ? (
        <Text variant="bodySmall" style={{ color: colors.text.secondary }}>
          {t('auth.signupFlow.checkingEmail', 'Checking email availability…')}
        </Text>
      ) : null}

      <View style={styles.phoneSection}>
        <View style={styles.phoneLabelRow}>
          <Text variant="labelLarge" style={{ color: colors.text.secondary }}>
            {t('auth.phone', 'Phone number')}
          </Text>
          {phoneOptional ? (
            <Text variant="bodySmall" style={{ color: colors.text.secondary }}>
              {t('auth.signupFlow.phoneOptional', '(optional)')}
            </Text>
          ) : null}
        </View>
        <PhoneNumberInput
          {...keyboard('phone')}
          countryIso={phoneCountry}
          nationalDigits={phoneNationalDigits}
          onCountryIsoChange={onChangePhoneCountry}
          onNationalDigitsChange={onChangePhoneNationalDigits}
          disabled={disabled}
          disableCountryPicker={disableCountryPicker}
          hasError={(phoneEntered && !phoneValid) || phoneTaken}
        />
        {phoneTaken ? (
          <View style={styles.emailTakenRow}>
            <Text
              variant="bodySmall"
              style={[styles.emailTakenText, { color: colors.error.main }]}
            >
              {t('auth.signupFlow.phoneTaken', 'This phone number is already registered.')}
            </Text>
            {onPhoneLoginInstead ? (
              <Button
                mode="text"
                compact
                onPress={onPhoneLoginInstead}
                disabled={disabled}
                style={styles.loginInsteadBtn}
              >
                {t('auth.signupFlow.logInInstead', 'Log in instead')}
              </Button>
            ) : null}
          </View>
        ) : null}
        {checkingPhone && !phoneTaken ? (
          <Text variant="bodySmall" style={{ color: colors.text.secondary }}>
            {t('auth.signupFlow.checkingPhone', 'Checking phone number availability…')}
          </Text>
        ) : null}
        <Text
          variant="bodySmall"
          style={[styles.phoneHint, { color: colors.text.secondary }]}
        >
          {phoneOptional
            ? t(
                'auth.signupFlow.phoneOptionalShort',
                'Optional — used for order updates.'
              )
            : t(
                'auth.signupFlow.phonePaymentsShort',
                'Used for payments and payouts.'
              )}
        </Text>
      </View>

      <SearchablePickerModal
        visible={countryPickerOpen}
        title={t('addresses.pickCountry', 'Select country')}
        rows={countryRows}
        searchPlaceholder={t('addresses.pickerSearch', 'Search…')}
        onDismiss={onCloseCountryPicker}
        onSelect={(row) => onSelectCountry(row.id)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 10 },
  countryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1,
    paddingHorizontal: 12,
    minHeight: 44,
  },
  countryLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
    minWidth: 0,
  },
  countryFlag: { fontSize: 18 },
  // First and last name each get their own full-width line.
  nameRow: {
    gap: 10,
  },
  phoneSection: { gap: 4 },
  phoneLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  phoneHint: { marginTop: 2 },
  emailTakenRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: spacing.xxs,
    minWidth: 0,
  },
  emailTakenText: { flexShrink: 1, minWidth: 0 },
  loginInsteadBtn: { marginLeft: -spacing.xs },
});
