import { Linking, Pressable, StyleSheet, View } from 'react-native';
import { Text } from 'react-native-paper';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../../contexts/ThemeContext';
import { StatusPill } from '../../common/StatusPill';
import { formatCurrency } from '../../../utils/formatters';
import type { EarningItem, MerchantOnboardingView, MerchantReferralStructure } from '../../../types/agentPayBoard';

export function MerchantCommissionCard({
  item,
  structure,
}: {
  item: EarningItem;
  structure: MerchantReferralStructure;
}) {
  const { t } = useTranslation();
  const { colors, spacing, borderRadius, shadows } = useTheme();
  const onboarding = structure.onboarding;
  const status = portfolioStatus(onboarding, t, colors);

  return (
    <View
      style={[
        styles.card,
        shadows.sm,
        {
          backgroundColor: colors.surface,
          borderRadius: borderRadius.lg,
          padding: spacing.md,
          marginHorizontal: spacing.md,
          marginBottom: spacing.sm,
          gap: spacing.sm,
        },
      ]}
    >
      <View style={styles.header}>
        <Text variant="titleMedium" numberOfLines={2} style={[styles.title, { color: colors.text.primary }]}>
          {item.title}
        </Text>
        <StatusPill compact label={status.label} backgroundColor={status.backgroundColor} textColor={status.textColor} />
      </View>
      <MerchantContacts ownerName={structure.ownerName} phone={structure.phone} email={structure.email} />
      <Text variant="bodyMedium" style={{ color: colors.text.primary }}>
        {portfolioAction(onboarding, t)}
      </Text>
      {onboarding.status === 'paid' && onboarding.paidAmount != null && onboarding.paidAmount > 0 ? (
        <Text variant="bodySmall" style={{ color: colors.text.secondary }}>
          {t('agent.pay.previousBonus', 'Previous referral bonus: {{amount}}', {
            amount: formatCurrency(onboarding.paidAmount, item.currency),
          })}
        </Text>
      ) : null}
      {structure.salePercentEarned > 0 ? (
        <Text variant="bodySmall" style={{ color: colors.text.secondary }}>
          {t('agent.pay.previousCommission', 'Previous sales commission: {{amount}}', {
            amount: formatCurrency(structure.salePercentEarned, item.currency),
          })}
        </Text>
      ) : null}
    </View>
  );
}

function MerchantContacts({
  ownerName,
  phone,
  email,
}: {
  ownerName: string | null;
  phone: string | null;
  email: string | null;
}) {
  const { colors, spacing } = useTheme();
  if (!ownerName && !phone && !email) return null;
  return (
    <View style={{ gap: spacing.xxs }}>
      {ownerName ? <Text variant="bodySmall" style={{ color: colors.text.secondary }}>{ownerName}</Text> : null}
      {phone ? <ContactLink icon="phone" value={phone} href={telHref(phone)} labelKey="agent.pay.callMerchant" fallback="Call {{phone}}" /> : null}
      {email ? <ContactLink icon="email-outline" value={email} href={`mailto:${email}`} labelKey="agent.pay.emailMerchant" fallback="Email {{email}}" /> : null}
    </View>
  );
}

function ContactLink({
  icon,
  value,
  href,
  labelKey,
  fallback,
}: {
  icon: 'phone' | 'email-outline';
  value: string;
  href: string;
  labelKey: string;
  fallback: string;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={t(labelKey, fallback, { phone: value, email: value })}
      hitSlop={8}
      onPress={() => void Linking.openURL(href)}
      style={styles.contact}
    >
      <MaterialCommunityIcons pointerEvents="none" name={icon} size={16} color={colors.primary.main} />
      <Text pointerEvents="none" variant="bodyMedium" style={{ color: colors.primary.main }}>{value}</Text>
    </Pressable>
  );
}

function telHref(phone: string): string {
  return `tel:${phone.replace(/[^\d+]/g, '')}`;
}

function portfolioStatus(
  onboarding: MerchantOnboardingView,
  t: (key: string, fallback: string) => string,
  colors: { successTint: string; success: { dark: string }; primaryTint: string; primary: { main: string } }
) {
  const kind = portfolioKind(onboarding);
  if (kind === 'selling') return pill(t('agent.pay.portfolioSelling', 'Selling'), colors.successTint, colors.success.dark);
  if (kind === 'list') return pill(t('agent.pay.portfolioList', 'Add a product'), colors.primaryTint, colors.primary.main);
  return pill(t('agent.pay.portfolioSale', 'Get a sale'), colors.primaryTint, colors.primary.main);
}

function portfolioAction(onboarding: MerchantOnboardingView, t: (key: string, fallback: string) => string) {
  const kind = portfolioKind(onboarding);
  if (kind === 'selling') return t('agent.pay.portfolioSellingBody', 'Sales from this shop count this month.');
  if (kind === 'list') return t('agent.pay.portfolioListBody', 'Help this shop publish a product, then ask them to sell.');
  return t('agent.pay.portfolioSaleBody', 'Ask this shop for a sale. Call or email them above.');
}

function portfolioKind(onboarding: MerchantOnboardingView): 'list' | 'sale' | 'selling' {
  if (onboarding.itemsApproved <= 0) return 'list';
  if (onboarding.salesTotal <= 0) return 'sale';
  return 'selling';
}

function pill(label: string, backgroundColor: string, textColor: string) {
  return { label, backgroundColor, textColor };
}

const styles = StyleSheet.create({
  card: {},
  header: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  title: { flex: 1, minWidth: 0 },
  contact: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-start',
    minHeight: 32,
    paddingVertical: 4,
  },
});
