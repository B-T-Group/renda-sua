export function launchSplashTiming(options: {
  signedIn: boolean;
  reduced: boolean;
}) {
  if (options.reduced) return { intro: 0, fade: 180 };
  if (options.signedIn) return { intro: 300, fade: 200 };
  return { intro: 750, fade: 250 };
}
