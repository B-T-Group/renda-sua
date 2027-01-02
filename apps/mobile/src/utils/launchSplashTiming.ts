/** Never leave the launch overlay blocking the app longer than this. */
export const LAUNCH_SPLASH_WATCHDOG_MS = 8000;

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
