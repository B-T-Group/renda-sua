import ExpoModulesCore
import FBSDKCoreKit

/// Forwards iOS universal links (NSUserActivityTypeBrowsingWeb) to the Meta SDK.
///
/// Meta's Aggregated Event Measurement guide (Facebook SDK for iOS 14+) asks apps to call
/// `ApplicationDelegate.shared.application(_:continue:)` from
/// `application(_:continue:restorationHandler:)`. The react-native-fbsdk-next Expo adapter
/// only forwards `didFinishLaunching` and custom-scheme `open url`, so universal-link opens
/// from Meta app ads would otherwise never reach AEM. `continue` hands the webpage URL to
/// the SDK's `open url` path, which calls `AEMReporter.handle(url)`.
///
/// Registered as an Expo app delegate subscriber; Expo's AppDelegate already forwards
/// `continue userActivity` to subscribers. Returns false so React Native linking still
/// receives the URL.
public class RendasuaMetaAemSubscriber: ExpoAppDelegateSubscriber {
  public func application(
    _ application: UIApplication,
    continue userActivity: NSUserActivity,
    restorationHandler: @escaping ([any UIUserActivityRestoring]?) -> Void
  ) -> Bool {
    if userActivity.activityType == NSUserActivityTypeBrowsingWeb, userActivity.webpageURL != nil {
      ApplicationDelegate.shared.application(application, continue: userActivity)
    }
    return false
  }
}
