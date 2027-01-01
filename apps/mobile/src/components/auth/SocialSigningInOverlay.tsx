import React, {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { BackHandler, Keyboard, StyleSheet, View } from 'react-native';
import { Portal } from 'react-native-paper';
import {
  SafeAreaInsetsContext,
  useSafeAreaInsets,
} from 'react-native-safe-area-context';
import { observer } from 'mobx-react-lite';
import { useStore } from '../../stores/RootStore';
import { PersonaLoadingView } from '../../screens/shared/PersonaSessionGate';
import { socialSignInTransition } from '../../utils/socialSignInTransition';

/** Stays mounted across the guest-to-authenticated navigation switch. */
export const SocialSigningInOverlay = observer(function SocialSigningInOverlay({
  root = false,
}: {
  root?: boolean;
}) {
  const state = useSyncExternalStore(
    socialSignInTransition.subscribe,
    socialSignInTransition.getSnapshot,
    socialSignInTransition.getSnapshot
  );
  const { auth, persona } = useStore();
  const insets = useSafeAreaInsets();
  const wasAuthenticated = useRef(false);
  const [authSeen, setAuthSeen] = useState(false);

  const handedOff =
    auth.isAuthenticated &&
    (auth.hasSocialSignupOnboarding ||
      auth.businessOnboardingPending ||
      auth.signupWelcomePending ||
      auth.signupCreditsPending ||
      persona.showMainApp ||
      persona.showPersonaError ||
      persona.showPersonaPicker ||
      persona.showNoAgent);
  const loggedOut =
    !auth.isAuthenticated && (authSeen || wasAuthenticated.current);

  useEffect(() => {
    if (!state.active) {
      wasAuthenticated.current = false;
      setAuthSeen(false);
      return;
    }
    Keyboard.dismiss();
    if (auth.isAuthenticated) {
      wasAuthenticated.current = true;
      setAuthSeen(true);
    }
    if (handedOff || (!auth.isAuthenticated && wasAuthenticated.current)) {
      socialSignInTransition.end(state.id);
    }
  }, [state.active, state.id, auth.isAuthenticated, handedOff]);

  useEffect(() => {
    if (!root || !state.active) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => true);
    return () => sub.remove();
  }, [root, state.active]);

  if (!state.active || handedOff || loggedOut) return null;

  const content = (
    <View
      testID="social-signing-in-overlay"
      style={styles.overlay}
      accessibilityViewIsModal
      onStartShouldSetResponder={() => true}
    >
      <PersonaLoadingView
        key={state.id + ':' + String(auth.isAuthenticated)}
        signingIn={!auth.isAuthenticated}
        signingInRetry={
          auth.isAuthenticated
            ? undefined
            : () => socialSignInTransition.abandon(true)
        }
        signingInSignOut={
          auth.isAuthenticated
            ? undefined
            : () => {
                socialSignInTransition.abandon(false);
                void auth.logout();
              }
        }
      />
    </View>
  );
  return root ? (
    <Portal>
      <SafeAreaInsetsContext.Provider value={insets}>
        {content}
      </SafeAreaInsetsContext.Provider>
    </Portal>
  ) : (
    content
  );
});

const styles = StyleSheet.create({
  overlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    zIndex: 10000,
    elevation: 10000,
  },
});
