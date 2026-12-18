/**
 * Build-time config for the Meta (Facebook) SDK Expo config plugin.
 *
 * Used by `app.config.ts` only (never imported by app JS). The Meta SDK lets Meta verify
 * the iOS app for Aggregated Event Measurement (AEM), so iOS 14.5+ ad clicks can open
 * the app.
 *
 * - App ID: public (backend default `META_APP_ID`), overridable with
 *   `FACEBOOK_APP_ID` / `EXPO_PUBLIC_FACEBOOK_APP_ID`.
 * - Client token: read from `FACEBOOK_CLIENT_TOKEN` (preferred) or
 *   `EXPO_PUBLIC_FACEBOOK_CLIENT_TOKEN`. Never committed. When unset (local, CI, OTA
 *   config evaluation) the plugin still runs; `FacebookClientToken` is simply omitted
 *   from Info.plist / strings.xml, so `expo config` and prebuild never fail.
 */
export declare const RENDASUA_META_APP_ID = "2312235419578713";
export declare const META_SDK_DISPLAY_NAME = "Rendasua";
type EnvLike = Record<string, string | undefined>;
/** Meta App ID: env override when it is numeric, otherwise the public Rendasua app id. */
export declare function resolveMetaAppId(env?: EnvLike): string;
/** Meta client token from env, or undefined when not configured. */
export declare function resolveMetaClientToken(env?: EnvLike): string | undefined;
export interface MetaSdkPluginProps {
    appID: string;
    clientToken?: string;
    displayName: string;
    scheme: string;
    isAutoInitEnabled: boolean;
    autoLogAppEventsEnabled: boolean;
    advertiserIDCollectionEnabled: boolean;
    iosUserTrackingPermission: false;
}
/**
 * Props for the Meta SDK Expo config plugin entry.
 * No ATT prompt: `iosUserTrackingPermission: false` adds no NSUserTrackingUsageDescription,
 * and advertiser ID (IDFA) collection stays off. AEM does not need ATT.
 */
export declare function buildMetaSdkPluginProps(env?: EnvLike): MetaSdkPluginProps;
export {};
