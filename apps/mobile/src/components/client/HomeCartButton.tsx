import { Pressable } from 'react-native';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { Badge } from 'react-native-paper';
import { useNavigation } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import { observer } from 'mobx-react-lite';
import { useTheme } from '@/contexts/ThemeContext';
import { useStore } from '../../stores/RootStore';

/** Cart shortcut for the client Home lane title row (Shop, Food, Exports). */
export const HomeCartButton = observer(function HomeCartButton() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const navigation = useNavigation();
  const { cart } = useStore();
  const count = cart.lineCount;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t('cart.fabA11y', 'Open cart')}
      onPress={() => (navigation as { navigate: (name: string) => void }).navigate('Cart')}
      style={{ minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' }}
    >
      <MaterialCommunityIcons name="cart-outline" size={24} color={colors.text.primary} />
      {count > 0 ? (
        <Badge style={{ position: 'absolute', top: 4, right: 0, backgroundColor: colors.cta.main }} size={16}>
          {count > 99 ? '99+' : String(count)}
        </Badge>
      ) : null}
    </Pressable>
  );
});
