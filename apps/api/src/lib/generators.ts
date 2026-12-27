import type {
  AndroidWorkflowConfig,
  FlutterBuildSettings,
  IosWorkflowConfig,
} from "../db/schema.js";

export interface GeneratedFile {
  path: string;
  language: "yaml" | "ruby" | "xml" | "bash" | "text";
  description: string;
  content: string;
}

export interface GeneratorInput {
  project: {
    name: string;
    slug: string;
    projectType?: "flutter" | "kotlin" | "java";
    gitProvider?: "gitlab" | "github";
    androidPackageName: string;
    iosBundleId: string;
    appleTeamId: string;
    gitlabDefaultBranch: string;
    gitlabRunnerTagAndroid: string;
    gitlabRunnerTagIos: string;
    slackWebhookUrl?: string;
    discordWebhookUrl?: string;
  };
  flutter: FlutterBuildSettings;
  android: AndroidWorkflowConfig;
  ios: IosWorkflowConfig;
  release?: {
    platforms: ("android" | "ios")[];
    branch: string;
    flavor: string;
    versionName: string;
    buildNumber: number;
    androidTrack: "internal" | "alpha" | "beta" | "production";
    androidRolloutPercentage: number;
    androidReleaseStatus: "completed" | "draft" | "inProgress" | "halted";
    iosDistributionTarget: "testflight_internal" | "testflight_external" | "app_store_review";
    iosAutoSubmitReview: boolean;
    releaseNotesId: string;
    releaseNotesEn: string;
    extraDartDefines?: Record<string, string>;
  };
  envVars?: Array<{ key: string; isDartDefine: boolean; isSecret: boolean }>;
  provisioningProfileName?: string;
}

function escapeSingleQuotes(val: string): string {
  return val.replace(/'/g, "'\\''");
}

function buildDartDefineFlags(
  flutter: FlutterBuildSettings,
  extraDefines?: Record<string, string>,
  envVars?: Array<{ key: string; isDartDefine: boolean; isSecret: boolean }>
): string[] {
  const flags: string[] = [];
  const merged: Record<string, string> = {
    ...(flutter.dartDefines || {}),
    ...(extraDefines || {}),
  };

  for (const [k, v] of Object.entries(merged)) {
    if (!k.trim()) continue;
    flags.push(`--dart-define=${k.trim()}=${escapeSingleQuotes(v)}`);
  }

  for (const ev of envVars || []) {
    if (ev.isDartDefine && !(ev.key in merged)) {
      flags.push(`--dart-define=${ev.key}=$${ev.key}`);
    }
  }

  return flags;
}

export function generateCicdFiles(input: GeneratorInput): GeneratedFile[] {
  const { project, flutter, android, ios, release, envVars } = input;
  const activePlatforms = release?.platforms ?? [
    ...(android.enabled ? (["android"] as const) : []),
    ...(ios.enabled ? (["ios"] as const) : []),
  ];
  const enableAndroid = activePlatforms.includes("android");
  const enableIos = activePlatforms.includes("ios");

  const flavor = release?.flavor ?? flutter.flavor ?? "";
  const versionName = release?.versionName ?? "1.0.0";
  const buildNumber = release?.buildNumber ?? 1;
  const branch = release?.branch ?? project.gitlabDefaultBranch ?? "main";
  const androidTrack = release?.androidTrack ?? android.playTrack;
  const androidRollout = release?.androidRolloutPercentage ?? android.rolloutPercentage;
  const androidStatus = release?.androidReleaseStatus ?? android.releaseStatus;
  const iosTarget = release?.iosDistributionTarget ?? ios.distributionTarget;
  const iosAutoSubmit = release?.iosAutoSubmitReview ?? ios.autoSubmitForReview;
  const profileName =
    input.provisioningProfileName ||
    ios.provisioningProfileName ||
    `${project.slug}_AppStore`;

  const dartDefineFlags = buildDartDefineFlags(
    flutter,
    release?.extraDartDefines,
    envVars
  );
  const flavorArg = flavor ? ` --flavor ${flavor}` : "";
  const targetArg =
    flutter.entrypoint && flutter.entrypoint !== "lib/main.dart"
      ? ` --target ${flutter.entrypoint}`
      : "";
  const obfuscateArg = flutter.obfuscate
    ? ` --obfuscate --split-debug-info=${flutter.splitDebugInfoPath || "build/app/outputs/symbols"}`
    : "";
  const treeShakeArg = flutter.treeShakeIcons ? "" : " --no-tree-shake-icons";
  const extraArgs = flutter.additionalBuildArgs
    ? ` ${flutter.additionalBuildArgs.trim()}`
    : "";
  const dartDefineStr = dartDefineFlags.length
    ? ` ${dartDefineFlags.join(" ")}`
    : "";

  const projectType = project.projectType || "flutter";
  const isNativeAndroid = projectType === "java" || projectType === "kotlin";
  const flavorCap = flavor
    ? `${flavor.charAt(0).toUpperCase()}${flavor.slice(1)}`
    : "";

  const androidBuildFolder = flavor
    ? `${flavor}Release`
    : "release";
  const aabPath = isNativeAndroid
    ? flavor
      ? `app/build/outputs/bundle/${androidBuildFolder}/app-${flavor}-release.aab`
      : `app/build/outputs/bundle/release/app-release.aab`
    : flavor
      ? `build/app/outputs/bundle/${androidBuildFolder}/app-${flavor}-release.aab`
      : `build/app/outputs/bundle/release/app-release.aab`;
  const apkPath = isNativeAndroid
    ? flavor
      ? `app/build/outputs/apk/${flavor}/release/app-${flavor}-release.apk`
      : `app/build/outputs/apk/release/app-release.apk`
    : flavor
      ? `build/app/outputs/flutter-apk/app-${flavor}-release.apk`
      : `build/app/outputs/flutter-apk/app-release.apk`;

  // ---------------------------------------------------------------------------
  // 1. .gitlab-ci.yml
  // ---------------------------------------------------------------------------
  const stages: string[] = ["prepare", "quality"];
  if (enableAndroid) stages.push("build_android", "publish_android");
  if (enableIos) stages.push("build_ios", "publish_ios");

  const prepCommands: string[] = [];
  if (flutter.preBuildScript?.trim()) {
    prepCommands.push(`    - ${flutter.preBuildScript.trim()}`);
  }
  if (isNativeAndroid) {
    prepCommands.push("    - chmod +x ./gradlew", "    - ./gradlew --version");
  } else {
    if (flutter.runPubGet) prepCommands.push("    - flutter pub get");
    if (flutter.runGenL10n) prepCommands.push("    - flutter gen-l10n");
    if (flutter.runBuildRunner) {
      prepCommands.push(
        "    - dart run build_runner build --delete-conflicting-outputs"
      );
    }
  }

  const qualityCommands: string[] = isNativeAndroid
    ? [
        "    - chmod +x ./gradlew",
        ...(flutter.runFlutterAnalyze
          ? [`    - ./gradlew lint${flavorCap}Release`]
          : []),
        ...(flutter.runFlutterTest
          ? [`    - ./gradlew test${flavorCap}ReleaseUnitTest`]
          : []),
      ]
    : [
        "    - flutter pub get",
        ...(flutter.runFlutterAnalyze
          ? ["    - flutter analyze --no-fatal-infos"]
          : []),
        ...(flutter.runFlutterTest
          ? ["    - flutter test --reporter expanded"]
          : []),
      ];

  const androidBuildCommands: string[] = isNativeAndroid
    ? [
        "    - chmod +x ./gradlew",
        '    - echo "$ANDROID_KEYSTORE_BASE64" | base64 -d > app/upload-keystore.jks',
        "    - |",
        "      cat <<EOF > keystore.properties",
        "      storePassword=$ANDROID_KEYSTORE_PASSWORD",
        "      keyPassword=$ANDROID_KEY_PASSWORD",
        "      keyAlias=$ANDROID_KEY_ALIAS",
        "      storeFile=app/upload-keystore.jks",
        "      EOF",
        ...(android.outputFormat === "aab" || android.outputFormat === "both"
          ? [
              `    - ./gradlew bundle${flavorCap}Release -PversionName=$APP_VERSION_NAME -PversionCode=$APP_BUILD_NUMBER${extraArgs}`,
            ]
          : []),
        ...(android.outputFormat === "apk" || android.outputFormat === "both"
          ? [
              `    - ./gradlew assemble${flavorCap}Release -PversionName=$APP_VERSION_NAME -PversionCode=$APP_BUILD_NUMBER${extraArgs}`,
            ]
          : []),
        ...(flutter.postBuildScript?.trim()
          ? [`    - ${flutter.postBuildScript.trim()}`]
          : []),
      ]
    : [
        "    - flutter pub get",
        ...(flutter.runGenL10n ? ["    - flutter gen-l10n"] : []),
        ...(flutter.runBuildRunner
          ? ["    - dart run build_runner build --delete-conflicting-outputs"]
          : []),
        '    - echo "$ANDROID_KEYSTORE_BASE64" | base64 -d > android/app/upload-keystore.jks',
        "    - |",
        "      cat <<EOF > android/key.properties",
        "      storePassword=$ANDROID_KEYSTORE_PASSWORD",
        "      keyPassword=$ANDROID_KEY_PASSWORD",
        "      keyAlias=$ANDROID_KEY_ALIAS",
        "      storeFile=upload-keystore.jks",
        "      EOF",
        ...(android.outputFormat === "aab" || android.outputFormat === "both"
          ? [
              `    - flutter build appbundle --${flutter.buildMode}${flavorArg}${targetArg} --build-name=$APP_VERSION_NAME --build-number=$APP_BUILD_NUMBER${obfuscateArg}${treeShakeArg}${dartDefineStr}${extraArgs}`,
            ]
          : []),
        ...(android.outputFormat === "apk" || android.outputFormat === "both"
          ? [
              `    - flutter build apk --${flutter.buildMode}${flavorArg}${targetArg} --build-name=$APP_VERSION_NAME --build-number=$APP_BUILD_NUMBER${obfuscateArg}${treeShakeArg}${dartDefineStr}${extraArgs}`,
            ]
          : []),
        ...(flutter.postBuildScript?.trim()
          ? [`    - ${flutter.postBuildScript.trim()}`]
          : []),
      ];

  const baseTemplateName = isNativeAndroid
    ? ".android_gradle_base"
    : ".flutter_linux_base";
  const baseImage = isNativeAndroid
    ? "ghcr.io/cirruslabs/android-sdk:34"
    : `ghcr.io/cirruslabs/flutter:${flutter.flutterVersion}`;

  const gitlabCiLines: string[] = [
    `# ==============================================================================`,
    `# Generated by SHIPBRICK ${projectType.toUpperCase()} CI/CD Platform`,
    `# Project : ${project.name} (${[project.androidPackageName, project.iosBundleId].filter(Boolean).join(" / ")})`,
    `# Stack   : ${projectType.toUpperCase()} (${flutter.flutterVersion})`,
    `# Release : v${versionName}+${buildNumber} | Branch: ${branch}${flavor ? ` | Flavor: ${flavor}` : ""}`,
    `# ==============================================================================`,
    ``,
    `stages:`,
    ...stages.map((s) => `  - ${s}`),
    ``,
    `variables:`,
    `  PROJECT_STACK: "${projectType}"`,
    `  SDK_TOOLCHAIN: "${flutter.flutterVersion}"`,
    `  APP_VERSION_NAME: "${versionName}"`,
    `  APP_BUILD_NUMBER: "${buildNumber}"`,
    `  APP_FLAVOR: "${flavor}"`,
    `  ANDROID_PLAY_TRACK: "${androidTrack}"`,
    `  ANDROID_ROLLOUT_FRACTION: "${(androidRollout / 100).toFixed(2)}"`,
    `  ANDROID_RELEASE_STATUS: "${androidStatus}"`,
    `  IOS_DISTRIBUTION_TARGET: "${iosTarget}"`,
    `  IOS_AUTO_SUBMIT_REVIEW: "${iosAutoSubmit ? "true" : "false"}"`,
    `  LC_ALL: "en_US.UTF-8"`,
    `  LANG: "en_US.UTF-8"`,
    ``,
    `default:`,
    `  interruptible: true`,
    ``,
    `${baseTemplateName}:`,
    `  image: ${baseImage}`,
    `  tags:`,
    `    - ${project.gitlabRunnerTagAndroid || "docker"}`,
    `  cache:`,
    ...(isNativeAndroid
      ? [
          `    key: "gradle-${projectType}-$CI_COMMIT_REF_SLUG"`,
          `    paths:`,
          `      - .gradle/wrapper/`,
          `      - .gradle/caches/`,
        ]
      : [
          `    key: "flutter-${flutter.flutterVersion}-$CI_COMMIT_REF_SLUG"`,
          `    paths:`,
          `      - .pub-cache/`,
          `      - .dart_tool/`,
        ]),
    `  before_script:`,
    ...(isNativeAndroid
      ? [
          `    - export GRADLE_USER_HOME="$CI_PROJECT_DIR/.gradle"`,
          `    - java -version`,
        ]
      : [
          `    - export PUB_CACHE="$CI_PROJECT_DIR/.pub-cache"`,
          `    - flutter --version`,
        ]),
    ``,
    `prepare_workspace:`,
    `  stage: prepare`,
    `  extends: ${baseTemplateName}`,
    `  script:`,
    ...(prepCommands.length > 0
      ? prepCommands
      : [isNativeAndroid ? "    - ./gradlew --version" : "    - flutter pub get"]),
    `  artifacts:`,
    `    expire_in: 1 day`,
    `    paths:`,
    ...(isNativeAndroid
      ? [`      - .gradle/`]
      : [`      - .dart_tool/`, `      - lib/`]),
    ``,
    `quality_gate:`,
    `  stage: quality`,
    `  extends: ${baseTemplateName}`,
    `  needs: ["prepare_workspace"]`,
    `  script:`,
    ...(qualityCommands.length > 0
      ? qualityCommands
      : ['    - echo "Quality gates skipped"']),
  ];

  if (enableAndroid) {
    gitlabCiLines.push(
      ``,
      `build_android_release:`,
      `  stage: build_android`,
      `  extends: ${baseTemplateName}`,
      `  needs: ["quality_gate"]`,
      `  script:`,
      ...androidBuildCommands,
      `  after_script:`,
      isNativeAndroid
        ? `    - rm -f app/upload-keystore.jks keystore.properties`
        : `    - rm -f android/app/upload-keystore.jks android/key.properties`,
      `  artifacts:`,
      `    name: "${project.slug}-android-v\${APP_VERSION_NAME}+b\${APP_BUILD_NUMBER}"`,
      `    expire_in: 14 days`,
      `    paths:`,
      ...(android.outputFormat === "aab" || android.outputFormat === "both"
        ? [`      - ${aabPath}`]
        : []),
      ...(android.outputFormat === "apk" || android.outputFormat === "both"
        ? [`      - ${apkPath}`]
        : []),
      ...(!isNativeAndroid && flutter.obfuscate
        ? [`      - ${flutter.splitDebugInfoPath || "build/app/outputs/symbols"}/`]
        : []),
      isNativeAndroid
        ? `      - app/build/outputs/mapping/`
        : `      - android/app/build/outputs/mapping/`,
      ``,
      `publish_google_play:`,
      `  stage: publish_android`,
      `  image: ruby:3.3-slim`,
      `  tags:`,
      `    - ${project.gitlabRunnerTagAndroid || "docker"}`,
      `  needs: ["build_android_release"]`,
      `  before_script:`,
      `    - apt-get update -qq && apt-get install -y -qq build-essential`,
      `    - gem install fastlane --no-document`,
      isNativeAndroid
        ? `    - echo "$GOOGLE_PLAY_JSON_BASE64" | base64 -d > fastlane/play-service-account.json`
        : `    - echo "$GOOGLE_PLAY_JSON_BASE64" | base64 -d > android/fastlane/play-service-account.json`,
      `  script:`,
      ...(isNativeAndroid
        ? [
            `    - fastlane deploy_play_store aab_path:"${aabPath}" track:"$ANDROID_PLAY_TRACK" rollout:"$ANDROID_ROLLOUT_FRACTION" release_status:"$ANDROID_RELEASE_STATUS"`,
          ]
        : [
            `    - cd android`,
            `    - fastlane deploy_play_store aab_path:"../${aabPath}" track:"$ANDROID_PLAY_TRACK" rollout:"$ANDROID_ROLLOUT_FRACTION" release_status:"$ANDROID_RELEASE_STATUS"`,
          ]),
      `  after_script:`,
      isNativeAndroid
        ? `    - rm -f fastlane/play-service-account.json`
        : `    - rm -f android/fastlane/play-service-account.json`,
      `  environment:`,
      `    name: google-play/${androidTrack}`
    );
  }

  if (enableIos) {
    gitlabCiLines.push(
      ``,
      `build_ios_release:`,
      `  stage: build_ios`,
      `  tags:`,
      `    - ${project.gitlabRunnerTagIos || "saas-macos-medium-m1"}`,
      `  needs: ["quality_gate"]`,
      `  before_script:`,
      `    - flutter --version`,
      `    - xcodebuild -version`,
      `    - security create-keychain -p "$MACOS_KEYCHAIN_PASSWORD" shipbrick.keychain || true`,
      `    - security default-keychain -s shipbrick.keychain`,
      `    - security unlock-keychain -p "$MACOS_KEYCHAIN_PASSWORD" shipbrick.keychain`,
      `    - security set-keychain-settings -t 3600 -u shipbrick.keychain`,
      `    - echo "$IOS_CERT_P12_BASE64" | base64 --decode > /tmp/dist_cert.p12`,
      `    - security import /tmp/dist_cert.p12 -k shipbrick.keychain -P "$IOS_CERT_PASSWORD" -T /usr/bin/codesign -T /usr/bin/security`,
      `    - security set-key-partition-list -S apple-tool:,apple:,codesign: -s -k "$MACOS_KEYCHAIN_PASSWORD" shipbrick.keychain`,
      `    - mkdir -p "$HOME/Library/MobileDevice/Provisioning Profiles"`,
      `    - echo "$IOS_PROVISION_PROFILE_BASE64" | base64 --decode > "$HOME/Library/MobileDevice/Provisioning Profiles/${profileName}.mobileprovision"`,
      `  script:`,
      `    - flutter pub get`,
      ...(flutter.runGenL10n ? [`    - flutter gen-l10n`] : []),
      ...(flutter.runBuildRunner
        ? [`    - dart run build_runner build --delete-conflicting-outputs`]
        : []),
      `    - cd ios && pod install${ios.podRepoUpdate ? " --repo-update" : ""} && cd ..`,
      `    - flutter build ipa --${flutter.buildMode}${flavorArg}${targetArg} --build-name=$APP_VERSION_NAME --build-number=$APP_BUILD_NUMBER --export-options-plist=ios/ExportOptions.plist${obfuscateArg}${treeShakeArg}${dartDefineStr}${extraArgs}`,
      `  after_script:`,
      `    - rm -f /tmp/dist_cert.p12`,
      `    - security delete-keychain shipbrick.keychain || true`,
      `  artifacts:`,
      `    name: "${project.slug}-ios-v\${APP_VERSION_NAME}+b\${APP_BUILD_NUMBER}"`,
      `    expire_in: 14 days`,
      `    paths:`,
      `      - build/ios/ipa/*.ipa`,
      ``,
      `publish_app_store:`,
      `  stage: publish_ios`,
      `  tags:`,
      `    - ${project.gitlabRunnerTagIos || "saas-macos-medium-m1"}`,
      `  needs: ["build_ios_release"]`,
      `  before_script:`,
      `    - gem install fastlane --no-document || true`,
      `    - echo "$ASC_KEY_CONTENT_BASE64" | base64 --decode > ios/fastlane/AuthKey.p8`,
      `  script:`,
      `    - cd ios`,
      `    - fastlane deploy_app_store ipa_path:"$(ls ../build/ios/ipa/*.ipa | head -n 1)" target:"$IOS_DISTRIBUTION_TARGET" auto_submit:"$IOS_AUTO_SUBMIT_REVIEW"`,
      `  after_script:`,
      `    - rm -f ios/fastlane/AuthKey.p8`,
      `  environment:`,
      `    name: app-store/${iosTarget}`
    );
  }

  // ---------------------------------------------------------------------------
  // 2. android/fastlane/Fastfile & Appfile
  // ---------------------------------------------------------------------------
  const androidFastfile = `# Generated by SHIPBRICK — Android Google Play Fastlane Automation
default_platform(:android)

platform :android do
  desc "Upload signed Flutter AAB to Google Play Console"
  lane :deploy_play_store do |options|
    aab = options[:aab_path] || "../${aabPath}"
    track = options[:track] || "${androidTrack}"
    rollout = (options[:rollout] || "${(androidRollout / 100).toFixed(2)}").to_f
    release_status = options[:release_status] || "${androidStatus}"

    supply_params = {
      package_name: "${project.androidPackageName}",
      json_key: "fastlane/play-service-account.json",
      aab: aab,
      track: track,
      release_status: release_status,
      skip_upload_apk: true,
      skip_upload_metadata: ${!android.uploadMetadata},
      skip_upload_changelogs: false,
      skip_upload_images: true,
      skip_upload_screenshots: true
    }

    if track == "production" && rollout < 1.0
      supply_params[:rollout] = rollout.to_s
    end

    upload_to_play_store(supply_params)
  end
end
`;

  const androidAppfile = `# Generated by SHIPBRICK
json_key_file("fastlane/play-service-account.json")
package_name("${project.androidPackageName}")
`;

  // ---------------------------------------------------------------------------
  // 3. ios/fastlane/Fastfile, Appfile, ExportOptions.plist
  // ---------------------------------------------------------------------------
  const iosFastfile = `# Generated by SHIPBRICK — Apple TestFlight & App Store Fastlane Automation
default_platform(:ios)

platform :ios do
  desc "Upload signed Flutter IPA via App Store Connect API Key (.p8)"
  lane :deploy_app_store do |options|
    ipa = options[:ipa_path]
    target = options[:target] || "${iosTarget}"
    auto_submit = options[:auto_submit].to_s == "true"

    api_key = app_store_connect_api_key(
      key_id: ENV["ASC_KEY_ID"],
      issuer_id: ENV["ASC_ISSUER_ID"],
      key_filepath: "fastlane/AuthKey.p8",
      duration: 1200,
      in_house: false
    )

    if target == "app_store_review"
      upload_to_app_store(
        api_key: api_key,
        app_identifier: "${project.iosBundleId}",
        ipa: ipa,
        skip_screenshots: true,
        skip_metadata: false,
        phased_release: ${ios.phasedRelease},
        submit_for_review: auto_submit,
        automatic_release: false,
        force: true
      )
    else
      upload_to_testflight(
        api_key: api_key,
        app_identifier: "${project.iosBundleId}",
        ipa: ipa,
        distribute_external: target == "testflight_external",
        groups: ${JSON.stringify(ios.testflightGroups?.length ? ios.testflightGroups : ["Internal QA"])},
        notify_external_testers: target == "testflight_external",
        changelog: "${(release?.releaseNotesEn || "Automated release via ShipBrick CI/CD").replace(/"/g, '\\"')}"
      )
    end
  end
end
`;

  const iosAppfile = `# Generated by SHIPBRICK
app_identifier("${project.iosBundleId}")
team_id("${project.appleTeamId || "YOUR_APPLE_TEAM_ID"}")
`;

  const exportOptionsPlist = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>method</key>
  <string>${ios.exportMethod || "app-store-connect"}</string>
  <key>teamID</key>
  <string>${project.appleTeamId || "YOUR_APPLE_TEAM_ID"}</string>
  <key>signingStyle</key>
  <string>${ios.signingMethod === "automatic" ? "automatic" : "manual"}</string>
  <key>uploadSymbols</key>
  <true/>
  <key>compileBitcode</key>
  <false/>
  <key>provisioningProfiles</key>
  <dict>
    <key>${project.iosBundleId}</key>
    <string>${profileName}</string>
  </dict>
</dict>
</plist>
`;

  const changelogId = release?.releaseNotesId?.trim() ||
    `Rilis v${versionName} (Build ${buildNumber}) — Peningkatan stabilitas dan performa aplikasi.`;
  const changelogEn = release?.releaseNotesEn?.trim() ||
    `Release v${versionName} (Build ${buildNumber}) — Stability improvements and performance optimizations.`;

  const files: GeneratedFile[] = [];

  if (project.gitProvider === "github") {
    const ghLines: string[] = [
      `# ==============================================================================`,
      `# Generated by SHIPBRICK (${projectType.toUpperCase()} · GitHub Actions)`,
      `# Project : ${project.name} (${[project.androidPackageName, project.iosBundleId].filter(Boolean).join(" / ")})`,
      `# Release : v${versionName}+${buildNumber} | Branch: ${branch}${flavor ? ` | Flavor: ${flavor}` : ""}`,
      `# ==============================================================================`,
      ``,
      `name: ShipBrick Release (${project.name})`,
      ``,
      `on:`,
      `  workflow_dispatch:`,
      `    inputs:`,
      `      version_name:`,
      `        description: "Release version name"`,
      `        required: false`,
      `        default: "${versionName}"`,
      `      build_number:`,
      `        description: "Build number / versionCode"`,
      `        required: false`,
      `        default: "${buildNumber}"`,
      `      android_track:`,
      `        description: "Google Play track"`,
      `        required: false`,
      `        default: "${androidTrack}"`,
      ``,
      `env:`,
      `  APP_VERSION_NAME: \${{ github.event.inputs.version_name || '${versionName}' }}`,
      `  APP_BUILD_NUMBER: \${{ github.event.inputs.build_number || '${buildNumber}' }}`,
      `  ANDROID_PLAY_TRACK: \${{ github.event.inputs.android_track || '${androidTrack}' }}`,
      `  ANDROID_ROLLOUT_FRACTION: "${(androidRollout / 100).toFixed(2)}"`,
      `  ANDROID_RELEASE_STATUS: "${androidStatus}"`,
      ``,
      `jobs:`,
    ];

    if (enableAndroid) {
      ghLines.push(
        `  build_and_publish_android:`,
        `    name: Build & Publish Android (Google Play)`,
        `    runs-on: ubuntu-latest`,
        `    steps:`,
        `      - uses: actions/checkout@v4`,
        `      - uses: actions/setup-java@v4`,
        `        with:`,
        `          distribution: temurin`,
        `          java-version: "17"`,
        ...(isNativeAndroid
          ? [
              `      - uses: gradle/actions/setup-gradle@v4`,
              ...(flutter.runFlutterAnalyze
                ? [`      - run: ./gradlew lint${flavorCap}Release`]
                : []),
              ...(flutter.runFlutterTest
                ? [`      - run: ./gradlew test${flavorCap}ReleaseUnitTest`]
                : []),
            ]
          : [
              `      - uses: subosito/flutter-action@v2`,
              `        with:`,
              `          flutter-version: "${flutter.flutterVersion}"`,
              `          channel: "${flutter.flutterChannel}"`,
              `          cache: true`,
              `      - run: flutter pub get`,
              ...(flutter.runFlutterAnalyze
                ? [`      - run: flutter analyze --no-fatal-infos`]
                : []),
              ...(flutter.runFlutterTest ? [`      - run: flutter test`] : []),
            ]),
        `      - name: Decode Android Keystore`,
        `        env:`,
        `          ANDROID_KEYSTORE_BASE64: \${{ secrets.ANDROID_KEYSTORE_BASE64 }}`,
        `          ANDROID_KEYSTORE_PASSWORD: \${{ secrets.ANDROID_KEYSTORE_PASSWORD }}`,
        `          ANDROID_KEY_PASSWORD: \${{ secrets.ANDROID_KEY_PASSWORD }}`,
        `          ANDROID_KEY_ALIAS: \${{ secrets.ANDROID_KEY_ALIAS }}`,
        `        run: |`,
        isNativeAndroid
          ? `          echo "$ANDROID_KEYSTORE_BASE64" | base64 -d > app/upload-keystore.jks`
          : `          echo "$ANDROID_KEYSTORE_BASE64" | base64 -d > android/app/upload-keystore.jks`,
        isNativeAndroid
          ? `          cat <<EOF > keystore.properties\n          storePassword=$ANDROID_KEYSTORE_PASSWORD\n          keyPassword=$ANDROID_KEY_PASSWORD\n          keyAlias=$ANDROID_KEY_ALIAS\n          storeFile=app/upload-keystore.jks\n          EOF`
          : `          cat <<EOF > android/key.properties\n          storePassword=$ANDROID_KEYSTORE_PASSWORD\n          keyPassword=$ANDROID_KEY_PASSWORD\n          keyAlias=$ANDROID_KEY_ALIAS\n          storeFile=upload-keystore.jks\n          EOF`,
        `      - name: Build Signed Android Release`,
        `        run: |`,
        ...(isNativeAndroid
          ? [
              `          ./gradlew bundle${flavorCap}Release -PversionName=$APP_VERSION_NAME -PversionCode=$APP_BUILD_NUMBER`,
            ]
          : [
              `          flutter build appbundle --${flutter.buildMode}${flavorArg}${targetArg} --build-name=$APP_VERSION_NAME --build-number=$APP_BUILD_NUMBER${obfuscateArg}${treeShakeArg}${dartDefineStr}${extraArgs}`,
            ]),
        `      - name: Upload to Google Play via Fastlane`,
        `        env:`,
        `          GOOGLE_PLAY_JSON_BASE64: \${{ secrets.GOOGLE_PLAY_JSON_BASE64 }}`,
        `        run: |`,
        `          gem install fastlane --no-document`,
        isNativeAndroid
          ? `          echo "$GOOGLE_PLAY_JSON_BASE64" | base64 -d > fastlane/play-service-account.json`
          : `          echo "$GOOGLE_PLAY_JSON_BASE64" | base64 -d > android/fastlane/play-service-account.json`,
        ...(isNativeAndroid
          ? [
              `          fastlane deploy_play_store aab_path:"${aabPath}" track:"$ANDROID_PLAY_TRACK" rollout:"$ANDROID_ROLLOUT_FRACTION" release_status:"$ANDROID_RELEASE_STATUS"`,
            ]
          : [
              `          cd android && fastlane deploy_play_store aab_path:"../${aabPath}" track:"$ANDROID_PLAY_TRACK" rollout:"$ANDROID_ROLLOUT_FRACTION" release_status:"$ANDROID_RELEASE_STATUS"`,
            ]),
        `      - name: Upload Build Artifact`,
        `        uses: actions/upload-artifact@v4`,
        `        with:`,
        `          name: ${project.slug}-android-aab`,
        `          path: ${aabPath}`,
        ``
      );
    }

    if (enableIos) {
      ghLines.push(
        `  build_and_publish_ios:`,
        `    name: Build & Publish iOS (App Store / TestFlight)`,
        `    runs-on: macos-15`,
        `    steps:`,
        `      - uses: actions/checkout@v4`,
        `      - uses: subosito/flutter-action@v2`,
        `        with:`,
        `          flutter-version: "${flutter.flutterVersion}"`,
        `          channel: "${flutter.flutterChannel}"`,
        `          cache: true`,
        `      - run: flutter pub get`,
        `      - name: Build Signed iOS IPA`,
        `        run: flutter build ipa --${flutter.buildMode}${flavorArg}${targetArg} --build-name=$APP_VERSION_NAME --build-number=$APP_BUILD_NUMBER --export-options-plist=ios/ExportOptions.plist${obfuscateArg}${treeShakeArg}${dartDefineStr}${extraArgs}`,
        `      - name: Upload to App Store Connect via Fastlane`,
        `        env:`,
        `          ASC_KEY_ID: \${{ secrets.ASC_KEY_ID }}`,
        `          ASC_ISSUER_ID: \${{ secrets.ASC_ISSUER_ID }}`,
        `          ASC_KEY_P8_BASE64: \${{ secrets.ASC_KEY_P8_BASE64 }}`,
        `        run: |`,
        `          gem install fastlane --no-document`,
        `          cd ios && fastlane deploy_app_store`,
        ``
      );
    }

    files.push({
      path: ".github/workflows/shipbrick-release.yml",
      language: "yaml",
      description:
        "GitHub Actions workflow otomatis untuk build, code signing, dan publish ke Google Play & App Store.",
      content: ghLines.join("\n") + "\n",
    });
  } else {
    files.push({
      path: ".gitlab-ci.yml",
      language: "yaml",
      description:
        "Pipeline GitLab CI/CD utama untuk build Android (Docker) & iOS (macOS Runner) + auto-publish ke Play Store & App Store.",
      content: gitlabCiLines.join("\n") + "\n",
    });
  }

  if (enableAndroid) {
    files.push(
      {
        path: "android/fastlane/Fastfile",
        language: "ruby",
        description:
          "Automasi Fastlane Supply untuk upload AAB ke Google Play Track, staged rollout, dan changelog.",
        content: androidFastfile,
      },
      {
        path: "android/fastlane/Appfile",
        language: "ruby",
        description: "Konfigurasi package name & path Google Play Service Account JSON.",
        content: androidAppfile,
      },
      {
        path: `android/fastlane/metadata/android/id-ID/changelogs/${buildNumber}.txt`,
        language: "text",
        description: "Release notes Bahasa Indonesia (id-ID) otomatis di Play Store.",
        content: changelogId + "\n",
      },
      {
        path: `android/fastlane/metadata/android/en-US/changelogs/${buildNumber}.txt`,
        language: "text",
        description: "Release notes Bahasa Inggris (en-US) otomatis di Play Store.",
        content: changelogEn + "\n",
      }
    );
  }

  if (enableIos) {
    files.push(
      {
        path: "ios/fastlane/Fastfile",
        language: "ruby",
        description:
          "Automasi Fastlane Pilot/Deliver dengan App Store Connect API Key (.p8) tanpa 2FA manual.",
        content: iosFastfile,
      },
      {
        path: "ios/fastlane/Appfile",
        language: "ruby",
        description: "Konfigurasi Bundle Identifier & Apple Developer Team ID.",
        content: iosAppfile,
      },
      {
        path: "ios/ExportOptions.plist",
        language: "xml",
        description:
          "Konfigurasi Xcode IPA Export Options & mapping Provisioning Profile.",
        content: exportOptionsPlist,
      }
    );
  }

  return files;
}
