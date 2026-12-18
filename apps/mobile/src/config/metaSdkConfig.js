"use strict";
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
Object.defineProperty(exports, "__esModule", { value: true });
exports.META_SDK_DISPLAY_NAME = exports.RENDASUA_META_APP_ID = void 0;
exports.resolveMetaAppId = resolveMetaAppId;
exports.resolveMetaClientToken = resolveMetaClientToken;
exports.buildMetaSdkPluginProps = buildMetaSdkPluginProps;
exports.RENDASUA_META_APP_ID = '2312235419578713';
exports.META_SDK_DISPLAY_NAME = 'Rendasua';
function firstNonEmpty(...values) {
    for (const v of values) {
        const t = typeof v === 'string' ? v.trim() : '';
        if (t)
            return t;
    }
    return undefined;
}
/** Meta App ID: env override when it is numeric, otherwise the public Rendasua app id. */
function resolveMetaAppId(env = process.env) {
    const fromEnv = firstNonEmpty(env.FACEBOOK_APP_ID, env.EXPO_PUBLIC_FACEBOOK_APP_ID);
    return fromEnv && /^\d+$/.test(fromEnv) ? fromEnv : exports.RENDASUA_META_APP_ID;
}
/** Meta client token from env, or undefined when not configured. */
function resolveMetaClientToken(env = process.env) {
    return firstNonEmpty(env.FACEBOOK_CLIENT_TOKEN, env.EXPO_PUBLIC_FACEBOOK_CLIENT_TOKEN);
}
/**
 * Props for the Meta SDK Expo config plugin entry.
 * No ATT prompt: `iosUserTrackingPermission: false` adds no NSUserTrackingUsageDescription,
 * and advertiser ID (IDFA) collection stays off. AEM does not need ATT.
 */
function buildMetaSdkPluginProps(env = process.env) {
    const appID = resolveMetaAppId(env);
    const clientToken = resolveMetaClientToken(env);
    return {
        appID,
        ...(clientToken ? { clientToken } : {}),
        displayName: exports.META_SDK_DISPLAY_NAME,
        scheme: `fb${appID}`,
        // Android SDK auto-init (iOS initializes natively via the Expo adapter AppDelegate).
        isAutoInitEnabled: true,
        // Install / activate / launch events, which Meta uses to verify the app.
        autoLogAppEventsEnabled: true,
        advertiserIDCollectionEnabled: false,
        iosUserTrackingPermission: false,
    };
}
