import {
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  Inter_700Bold,
  useFonts,
} from '@expo-google-fonts/inter';

/** Loads brand faces before the first paint. Resolves true on failure so the app still opens. */
export function useBrandFonts(): boolean {
  const [loaded, error] = useFonts({
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
    // Sora ships inside the app (assets/fonts), so it loads from the bundle and updates over the air.
    Sora_600SemiBold: require('../../assets/fonts/Sora_600SemiBold.ttf'),
    Sora_700Bold: require('../../assets/fonts/Sora_700Bold.ttf'),
  });
  return loaded || error != null;
}
