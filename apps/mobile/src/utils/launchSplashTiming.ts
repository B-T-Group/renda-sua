export function launchSplashTiming(options: {
  signedIn: boolean;
  reduced: boolean;
  firstLaunch?: boolean;
}) {
  if (options.reduced) return { intro: 0, fade: 180 };
  // Same first-launch rule as the welcome heading.
  if (options.firstLaunch && !options.signedIn)
    return { intro: 1650, fade: 350 };
  return { intro: 950, fade: 250 };
}
