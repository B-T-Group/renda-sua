import { Pressable, View } from 'react-native';
import { Checkbox, Text } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../contexts/ThemeContext';

interface Props {
  acknowledged: boolean;
  onChange: (value: boolean) => void;
  disabled?: boolean;
}

export function TakeHomeDisclaimer({ acknowledged, onChange, disabled }: Props) {
  const { t } = useTranslation();
  const { colors, spacing } = useTheme();
  return (
    <View style={{ marginBottom: spacing.md }}>
      <Text style={{ color: colors.text.secondary, marginBottom: spacing.sm }}>
        {t(
          'business.rentals.takeHomeDisclaimer',
          'Only list items you’re comfortable letting someone take away and use without you. Choose safe, working items that are easy to replace. If the item needs a trained operator, choose “With an operator.” Payment does not guarantee compensation for loss or damage.'
        )}
      </Text>
      <Pressable
        onPress={() => !disabled && onChange(!acknowledged)}
        style={{ flexDirection: 'row', alignItems: 'center' }}
      >
        <Checkbox
          status={acknowledged ? 'checked' : 'unchecked'}
          disabled={disabled}
          onPress={() => !disabled && onChange(!acknowledged)}
        />
        <Text style={{ flex: 1, color: colors.text.primary }}>
          {t(
            'business.rentals.takeHomeConfirm',
            'I understand and want to list this item as take-home.'
          )}
        </Text>
      </Pressable>
    </View>
  );
}
