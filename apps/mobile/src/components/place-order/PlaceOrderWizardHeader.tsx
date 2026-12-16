import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Text } from 'react-native-paper';
import { ProgressTrail } from '../common/ProgressTrail';
import { useTheme } from '../../contexts/ThemeContext';

export interface PlaceOrderWizardHeaderProps {
  step: 1 | 2 | 3;
  totalSteps?: number;
}

export function PlaceOrderWizardHeader({ step, totalSteps = 3 }: PlaceOrderWizardHeaderProps) {
  const { t } = useTranslation();
  const { colors, spacing } = useTheme();
  const stepLabel = t('client.placeOrder.wizard.stepLabel', 'Step {{current}} of {{total}}', {
    current: step,
    total: totalSteps,
  });

  return (
    <View style={{ marginBottom: spacing.lg }}>
      <Text variant="labelLarge" style={{ color: colors.primary.main, fontWeight: '700', marginBottom: spacing.xs }}>
        {stepLabel}
      </Text>
      <Text variant="titleLarge" style={{ color: colors.text.primary, fontWeight: '700', marginBottom: spacing.sm }}>
        {step === 1
          ? t('client.placeOrder.wizard.titleAddress', 'Delivery address')
          : step === 2
            ? t('client.placeOrder.wizard.titlePhone', 'Mobile Money number')
            : t('client.placeOrder.wizard.titleCheckout', 'Review and place order')}
      </Text>
      <ProgressTrail steps={totalSteps} current={step - 1} accessibilityLabel={stepLabel} />
    </View>
  );
}
