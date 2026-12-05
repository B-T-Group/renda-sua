import { StyleSheet } from 'react-native';
import { Text } from 'react-native-paper';
import { getEnv, getEnvName } from '../../config/auth0';
import { isNonProdEnv } from '../../config/envSwitch';
import { useRuntimeEnv } from '../../hooks/useRuntimeEnv';

function apiHost(apiUrl: string): string {
  try {
    return new URL(apiUrl).host;
  } catch {
    return apiUrl;
  }
}

/** API host under the menu version. Hidden when the app is on production. */
export function MenuConnectedServer({ color }: { color: string }) {
  // Re-render when Developer Options switches the API.
  useRuntimeEnv();
  if (!isNonProdEnv(getEnvName())) return null;
  return (
    <Text variant="bodySmall" style={[styles.host, { color }]}>
      {apiHost(getEnv().apiUrl)}
    </Text>
  );
}

const styles = StyleSheet.create({
  host: {
    textAlign: 'center',
    marginTop: 2,
    letterSpacing: 0.2,
  },
});
