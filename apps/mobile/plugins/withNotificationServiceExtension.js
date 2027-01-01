/**
 * Expo config plugin: adds an iOS Notification Service Extension
 * (`NotificationServiceExtension`) so APNs pushes with `mutable-content: 1`
 * and an image URL (e.g. `richContent.image` / `body.image` / `imageUrl`)
 * download and attach the image inside the iOS notification banner.
 *
 * Also registers the extension in `extra.eas.build.experimental.ios.appExtensions`
 * so EAS Build automatically provisions and signs
 * `com.rendasua.agent.NotificationServiceExtension` under team `A289B23AXW`.
 *
 * Android displays `richContent.image` natively via FCM without native changes.
 */
const fs = require('fs');
const path = require('path');
const { withDangerousMod, withXcodeProject } = require('expo/config-plugins');

const EXTENSION_NAME = 'NotificationServiceExtension';
const DEFAULT_DEPLOYMENT_TARGET = '15.1';

const NOTIFICATION_SERVICE_SWIFT = `import Foundation
import UserNotifications

class NotificationService: UNNotificationServiceExtension {
    private var contentHandler: ((UNNotificationContent) -> Void)?
    private var bestAttemptContent: UNMutableNotificationContent?
    private var activeTask: URLSessionDownloadTask?

    override func didReceive(
        _ request: UNNotificationRequest,
        withContentHandler contentHandler: @escaping (UNNotificationContent) -> Void
    ) {
        self.contentHandler = contentHandler
        guard let mutableContent = request.content.mutableCopy() as? UNMutableNotificationContent else {
            contentHandler(request.content)
            return
        }
        self.bestAttemptContent = mutableContent

        guard let imageUrl = extractImageUrl(from: request.content.userInfo) else {
            contentHandler(mutableContent)
            return
        }

        downloadAndAttach(imageUrl: imageUrl, to: mutableContent, contentHandler: contentHandler)
    }

    override func serviceExtensionTimeWillExpire() {
        activeTask?.cancel()
        if let contentHandler = contentHandler, let bestAttemptContent = bestAttemptContent {
            contentHandler(bestAttemptContent)
        }
    }

    private func extractImageUrl(from userInfo: [AnyHashable: Any]) -> URL? {
        let candidates: [Any?] = [
            (userInfo["richContent"] as? [String: Any])?["image"],
            (userInfo["body"] as? [String: Any])?["image"],
            (userInfo["body"] as? [String: Any])?["imageUrl"],
            (userInfo["body"] as? [String: Any])?["agentPhotoUrl"],
            (userInfo["fcm_options"] as? [String: Any])?["image"],
            userInfo["image"],
            userInfo["imageUrl"],
            userInfo["agentPhotoUrl"],
        ]

        for candidate in candidates {
            guard let raw = candidate as? String else { continue }
            let trimmed = raw.trimmingCharacters(in: .whitespacesAndNewlines)
            guard !trimmed.isEmpty,
                  let url = URL(string: trimmed),
                  url.scheme?.lowercased() == "https",
                  let host = url.host, !host.isEmpty else {
                continue
            }
            return url
        }
        return nil
    }

    private func fileExtension(for url: URL, mimeType: String?) -> String {
        if let mime = mimeType?.lowercased() {
            if mime.contains("png") { return "png" }
            if mime.contains("webp") { return "webp" }
            if mime.contains("gif") { return "gif" }
            if mime.contains("jpeg") || mime.contains("jpg") { return "jpg" }
        }
        let ext = url.pathExtension.lowercased()
        if ["jpg", "jpeg", "png", "gif", "webp"].contains(ext) {
            return ext == "jpeg" ? "jpg" : ext
        }
        return "jpg"
    }

    private func downloadAndAttach(
        imageUrl: URL,
        to content: UNMutableNotificationContent,
        contentHandler: @escaping (UNNotificationContent) -> Void
    ) {
        let config = URLSessionConfiguration.ephemeral
        config.timeoutIntervalForRequest = 10
        config.timeoutIntervalForResource = 15
        let session = URLSession(configuration: config)

        let task = session.downloadTask(with: imageUrl) { [weak self] tempUrl, response, error in
            defer { session.finishTasksAndInvalidate() }
            guard error == nil,
                  let self = self,
                  let tempUrl = tempUrl,
                  let http = response as? HTTPURLResponse,
                  (200...299).contains(http.statusCode) else {
                contentHandler(content)
                return
            }

            let fileManager = FileManager.default
            if let attrs = try? fileManager.attributesOfItem(atPath: tempUrl.path),
               let size = attrs[.size] as? NSNumber,
               size.int64Value <= 0 || size.int64Value > 5 * 1024 * 1024 {
                contentHandler(content)
                return
            }

            let ext = self.fileExtension(for: imageUrl, mimeType: http.mimeType)
            let localUrl = fileManager.temporaryDirectory
                .appendingPathComponent(UUID().uuidString)
                .appendingPathExtension(ext)

            do {
                if fileManager.fileExists(atPath: localUrl.path) {
                    try fileManager.removeItem(at: localUrl)
                }
                try fileManager.moveItem(at: tempUrl, to: localUrl)
                let attachment = try UNNotificationAttachment(
                    identifier: UUID().uuidString,
                    url: localUrl,
                    options: nil
                )
                content.attachments = [attachment]
            } catch {
                // Fall back to text-only notification on attachment failure.
            }

            contentHandler(content)
        }
        self.activeTask = task
        task.resume()
    }
}
`;

const EXTENSION_INFO_PLIST = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
	<key>CFBundleDevelopmentRegion</key>
	<string>$(DEVELOPMENT_LANGUAGE)</string>
	<key>CFBundleDisplayName</key>
	<string>NotificationServiceExtension</string>
	<key>CFBundleExecutable</key>
	<string>$(EXECUTABLE_NAME)</string>
	<key>CFBundleIdentifier</key>
	<string>$(PRODUCT_BUNDLE_IDENTIFIER)</string>
	<key>CFBundleInfoDictionaryVersion</key>
	<string>6.0</string>
	<key>CFBundleName</key>
	<string>$(PRODUCT_NAME)</string>
	<key>CFBundlePackageType</key>
	<string>$(PRODUCT_BUNDLE_PACKAGE_TYPE)</string>
	<key>CFBundleShortVersionString</key>
	<string>$(MARKETING_VERSION)</string>
	<key>CFBundleVersion</key>
	<string>$(CURRENT_PROJECT_VERSION)</string>
	<key>NSExtension</key>
	<dict>
		<key>NSExtensionPointIdentifier</key>
		<string>com.apple.usernotifications.service</string>
		<key>NSExtensionPrincipalClass</key>
		<string>$(PRODUCT_MODULE_NAME).NotificationService</string>
	</dict>
</dict>
</plist>
`;

function getExtensionBundleIdentifier(config) {
  const baseBundleId = config.ios?.bundleIdentifier || 'com.rendasua.agent';
  return `${baseBundleId}.${EXTENSION_NAME}`;
}

function registerEasAppExtension(config) {
  const extensionBundleId = getExtensionBundleIdentifier(config);
  const existingExtra = config.extra || {};
  const existingEas = existingExtra.eas || {};
  const existingBuild = existingEas.build || {};
  const existingExperimental = existingBuild.experimental || {};
  const existingIos = existingExperimental.ios || {};
  const existingExtensions = Array.isArray(existingIos.appExtensions)
    ? existingIos.appExtensions
    : [];

  const filtered = existingExtensions.filter(
    (ext) => ext && ext.targetName !== EXTENSION_NAME
  );

  return {
    ...config,
    extra: {
      ...existingExtra,
      eas: {
        ...existingEas,
        build: {
          ...existingBuild,
          experimental: {
            ...existingExperimental,
            ios: {
              ...existingIos,
              appExtensions: [
                ...filtered,
                {
                  targetName: EXTENSION_NAME,
                  bundleIdentifier: extensionBundleId,
                },
              ],
            },
          },
        },
      },
    },
  };
}

function withNotificationServiceExtensionFiles(config) {
  return withDangerousMod(config, [
    'ios',
    async (modConfig) => {
      const iosRoot = modConfig.modRequest.platformProjectRoot;
      const extDir = path.join(iosRoot, EXTENSION_NAME);
      fs.mkdirSync(extDir, { recursive: true });
      fs.writeFileSync(
        path.join(extDir, 'NotificationService.swift'),
        NOTIFICATION_SERVICE_SWIFT,
        'utf8'
      );
      fs.writeFileSync(
        path.join(extDir, 'Info.plist'),
        EXTENSION_INFO_PLIST,
        'utf8'
      );
      return modConfig;
    },
  ]);
}

function withNotificationServiceExtensionXcodeTarget(config) {
  return withXcodeProject(config, (modConfig) => {
    const xcodeProject = modConfig.modResults;
    const extensionBundleId = getExtensionBundleIdentifier(modConfig);
    const teamId = modConfig.ios?.appleTeamId || 'A289B23AXW';
    const marketingVersion = modConfig.version || '1.2.0';
    const buildNumber = modConfig.ios?.buildNumber || '1';

    if (
      xcodeProject.pbxTargetByName(EXTENSION_NAME) ||
      xcodeProject.pbxTargetByName(`"${EXTENSION_NAME}"`)
    ) {
      return modConfig;
    }

    const extGroup = xcodeProject.addPbxGroup(
      ['NotificationService.swift', 'Info.plist'],
      EXTENSION_NAME,
      EXTENSION_NAME
    );

    const groups = xcodeProject.hash.project.objects['PBXGroup'] || {};
    Object.keys(groups).forEach((key) => {
      const grp = groups[key];
      if (grp && typeof grp === 'object' && grp.name === undefined && grp.path === undefined) {
        xcodeProject.addToPbxGroup(extGroup.uuid, key);
      }
    });

    const target = xcodeProject.addTarget(
      EXTENSION_NAME,
      'app_extension',
      EXTENSION_NAME,
      extensionBundleId
    );

    xcodeProject.addBuildPhase(
      ['NotificationService.swift'],
      'PBXSourcesBuildPhase',
      'Sources',
      target.uuid
    );

    xcodeProject.addBuildPhase(
      [],
      'PBXResourcesBuildPhase',
      'Resources',
      target.uuid
    );

    xcodeProject.addBuildPhase(
      [],
      'PBXFrameworksBuildPhase',
      'Frameworks',
      target.uuid
    );

    const configurations = xcodeProject.pbxXCBuildConfigurationSection();
    Object.keys(configurations).forEach((key) => {
      const entry = configurations[key];
      if (!entry || typeof entry !== 'object' || !entry.buildSettings) return;
      const productName = entry.buildSettings.PRODUCT_NAME;
      if (
        productName === EXTENSION_NAME ||
        productName === `"${EXTENSION_NAME}"`
      ) {
        entry.buildSettings.PRODUCT_BUNDLE_IDENTIFIER = `"${extensionBundleId}"`;
        entry.buildSettings.DEVELOPMENT_TEAM = teamId;
        entry.buildSettings.IPHONEOS_DEPLOYMENT_TARGET = DEFAULT_DEPLOYMENT_TARGET;
        entry.buildSettings.SWIFT_VERSION = '5.0';
        entry.buildSettings.TARGETED_DEVICE_FAMILY = '"1,2"';
        entry.buildSettings.INFOPLIST_FILE = `"${EXTENSION_NAME}/Info.plist"`;
        entry.buildSettings.MARKETING_VERSION = marketingVersion;
        entry.buildSettings.CURRENT_PROJECT_VERSION = buildNumber;
        entry.buildSettings.CODE_SIGN_STYLE = 'Automatic';
        entry.buildSettings.GENERATE_INFOPLIST_FILE = 'NO';
        entry.buildSettings.SKIP_INSTALL = 'YES';
        entry.buildSettings.APPLICATION_EXTENSION_API_ONLY = 'YES';
      }
    });

    return modConfig;
  });
}

function withNotificationServiceExtension(config) {
  config = registerEasAppExtension(config);
  config = withNotificationServiceExtensionFiles(config);
  config = withNotificationServiceExtensionXcodeTarget(config);
  return config;
}

withNotificationServiceExtension.EXTENSION_NAME = EXTENSION_NAME;
withNotificationServiceExtension.getExtensionBundleIdentifier = getExtensionBundleIdentifier;
withNotificationServiceExtension.registerEasAppExtension = registerEasAppExtension;
withNotificationServiceExtension.NOTIFICATION_SERVICE_SWIFT = NOTIFICATION_SERVICE_SWIFT;

module.exports = withNotificationServiceExtension;
