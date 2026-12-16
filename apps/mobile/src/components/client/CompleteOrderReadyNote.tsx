import { StyleSheet, View } from 'react-native';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { Text } from 'react-native-paper';
import { useTheme } from '../../contexts/ThemeContext';
import { fontFamily } from '../../theme/fonts';

export interface CompleteOrderReadyNoteProps {
  message: string;
  marginBottom?: number;
}

/** Small, calm "ready" note above the order card. It says the order is ready, not how to complete it. */
export function CompleteOrderReadyNote({ message, marginBottom = 12 }: CompleteOrderReadyNoteProps) {
  const { colors } = useTheme();
  return (
    <View
      accessible
      accessibilityRole="text"
      accessibilityLabel={message}
      style={[styles.row, { backgroundColor: colors.cta.soft, marginBottom }]}
    >
      <MaterialCommunityIcons name="check-circle" size={18} color={colors.cta.main} />
      <Text style={[styles.text, { color: colors.cta.dark, fontFamily: fontFamily.displayBold }]}>{message}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 8,
    borderRadius: 999,
    paddingVertical: 6,
    paddingHorizontal: 12,
  },
  text: { fontSize: 13, lineHeight: 18 },
});
