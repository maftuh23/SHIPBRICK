import { count } from "drizzle-orm";
import { db } from "./index.js";
import {
  projects,
  workflows,
  signingCredentials,
  envVariables,
  pipelineRuns,
  pipelineLogs,
} from "./schema.js";
import { encryptSecret, sha256Fingerprint } from "../lib/crypto.js";

export async function seedDemoDataIfEmpty(): Promise<void> {
  if (process.env.SEED_DEMO_DATA === "false") return;

  const [{ value: existingCount }] = await db
    .select({ value: count() })
    .from(projects);

  if (existingCount > 0) return;

  console.log("[SEED] Seeding initial demo Flutter projects for ShipBrick...");

  // Project 1: KopiKilat Mobile (Production-ready Flutter App with full Android + iOS credentials)
  const [kopiProject] = await db
    .insert(projects)
    .values({
      name: "KopiKilat Mobile",
      slug: "kopikilat-mobile",
      description:
        "Aplikasi pemesanan kopi & loyalty member berbasis Flutter 3.29 (Android Play Store + iOS App Store).",
      flutterVersion: "3.29.0",
      flutterChannel: "stable",
      androidPackageName: "id.kopikilat.mobile",
      iosBundleId: "id.kopikilat.mobile",
      appleTeamId: "9K8M2P4Q7R",
      currentVersionName: "2.4.0",
      lastBuildNumber: 142,
      gitlabHost: "https://gitlab.com",
      gitlabProjectId: "kopikilat-tech/mobile-flutter",
      gitlabRepoUrl: "https://gitlab.com/kopikilat-tech/mobile-flutter",
      gitlabDefaultBranch: "main",
      gitlabRunnerTagAndroid: "docker",
      gitlabRunnerTagIos: "saas-macos-medium-m1",
      gitlabConnected: false,
    })
    .returning();

  const [prodWorkflow] = await db
    .insert(workflows)
    .values({
      projectId: kopiProject.id,
      name: "Production Store Release",
      description:
        "Build release ter-obfuscate untuk Google Play Store (Production Staged Rollout) & Apple App Store.",
      isDefault: true,
      triggerBranch: "main",
      autoTriggerOnPush: false,
      autoTriggerOnTag: true,
      tagPattern: "v*",
      flutterConfig: {
        flutterVersion: "3.29.0",
        flutterChannel: "stable",
        entrypoint: "lib/main_prod.dart",
        flavor: "production",
        buildMode: "release",
        obfuscate: true,
        splitDebugInfoPath: "build/app/outputs/symbols",
        treeShakeIcons: true,
        runPubGet: true,
        runBuildRunner: true,
        runGenL10n: true,
        runFlutterAnalyze: true,
        runFlutterTest: true,
        additionalBuildArgs: "",
        preBuildScript: "echo 'Preparing production assets & checking l10n...'",
        postBuildScript: "echo 'Build artifacts verified and ready for store upload.'",
        dartDefines: {
          APP_ENV: "production",
          API_BASE_URL: "https://api.kopikilat.id/v2",
          ENABLE_CRASHLYTICS: "true",
        },
        versionStrategy: "auto_increment",
      },
      androidConfig: {
        enabled: true,
        outputFormat: "aab",
        buildType: "release",
        playTrack: "production",
        releaseStatus: "inProgress",
        rolloutPercentage: 25,
        uploadMappingFile: true,
        uploadMetadata: true,
        signingKeystoreName: "kopikilat-upload.jks",
      },
      iosConfig: {
        enabled: true,
        xcodeVersion: "16.2",
        exportMethod: "app-store-connect",
        signingMethod: "manual_certs",
        matchGitUrl: "",
        distributionTarget: "app_store_review",
        testflightGroups: ["Internal QA", "Executive Reviewers"],
        autoSubmitForReview: false,
        phasedRelease: true,
        podRepoUpdate: true,
        provisioningProfileName: "KopiKilat_AppStore_Prod",
      },
    })
    .returning();

  await db.insert(workflows).values({
    projectId: kopiProject.id,
    name: "Staging Internal QA",
    description:
      "Build cepat untuk internal tester di Play Console Internal Track & Apple TestFlight Internal.",
    isDefault: false,
    triggerBranch: "develop",
    autoTriggerOnPush: true,
    autoTriggerOnTag: false,
    tagPattern: "",
    flutterConfig: {
      flutterVersion: "3.29.0",
      flutterChannel: "stable",
      entrypoint: "lib/main_staging.dart",
      flavor: "staging",
      buildMode: "release",
      obfuscate: false,
      splitDebugInfoPath: "build/symbols",
      treeShakeIcons: true,
      runPubGet: true,
      runBuildRunner: false,
      runGenL10n: true,
      runFlutterAnalyze: true,
      runFlutterTest: false,
      additionalBuildArgs: "",
      preBuildScript: "",
      postBuildScript: "",
      dartDefines: {
        APP_ENV: "staging",
        API_BASE_URL: "https://staging-api.kopikilat.id/v2",
        ENABLE_CRASHLYTICS: "false",
      },
      versionStrategy: "auto_increment",
    },
    androidConfig: {
      enabled: true,
      outputFormat: "both",
      buildType: "release",
      playTrack: "internal",
      releaseStatus: "completed",
      rolloutPercentage: 100,
      uploadMappingFile: false,
      uploadMetadata: false,
      signingKeystoreName: "kopikilat-upload.jks",
    },
    iosConfig: {
      enabled: true,
      xcodeVersion: "16.2",
      exportMethod: "app-store-connect",
      signingMethod: "manual_certs",
      matchGitUrl: "",
      distributionTarget: "testflight_internal",
      testflightGroups: ["Internal QA"],
      autoSubmitForReview: false,
      phasedRelease: false,
      podRepoUpdate: false,
      provisioningProfileName: "KopiKilat_AppStore_Prod",
    },
  });

  // Seed realistic demo encrypted credentials so preflight checks pass out of the box
  const demoKeystorePayload = JSON.stringify({
    keystoreBase64: Buffer.from("DEMO-JKS-KEYSTORE-BINARY-PLACEHOLDER").toString("base64"),
    storePassword: "demo-store-password",
    keyAlias: "kopikilat-upload",
    keyPassword: "demo-key-password",
  });
  const demoPlayJsonPayload = JSON.stringify({
    serviceAccountJson: JSON.stringify({
      type: "service_account",
      project_id: "kopikilat-play-deploy",
      client_email: "fastlane-deploy@kopikilat-play-deploy.iam.gserviceaccount.com",
      private_key: "-----BEGIN PRIVATE KEY-----\\nDEMO\\n-----END PRIVATE KEY-----",
    }),
  });
  const demoAscPayload = JSON.stringify({
    keyId: "8X4L2M9P3Q",
    issuerId: "69a6de71-1234-47e3-e053-5b8c7c11a4d1",
    p8Content: "-----BEGIN PRIVATE KEY-----\nDEMO-ASC-P8-KEY\n-----END PRIVATE KEY-----",
  });
  const demoIosCertPayload = JSON.stringify({
    p12Base64: Buffer.from("DEMO-APPLE-DIST-CERT-P12").toString("base64"),
    p12Password: "demo-p12-pass",
  });
  const demoProvisionPayload = JSON.stringify({
    profileBase64: Buffer.from("DEMO-MOBILEPROVISION-PLIST").toString("base64"),
    profileName: "KopiKilat_AppStore_Prod",
    profileUuid: "f47ac10b-58cc-4372-a567-0e02b2c3d479",
  });

  await db.insert(signingCredentials).values([
    {
      projectId: kopiProject.id,
      platform: "android",
      kind: "android_keystore",
      label: "Production Upload Keystore (Demo)",
      fileName: "kopikilat-upload.jks",
      encryptedPayload: encryptSecret(demoKeystorePayload),
      metadata: {
        keyAlias: "kopikilat-upload",
        algorithm: "RSA-2048",
        mode: "demo_sample",
      },
      fingerprint: sha256Fingerprint(demoKeystorePayload),
      isValid: true,
      validationNote: "Demo sample aktif — ganti dengan file .jks asli sebelum publish live.",
    },
    {
      projectId: kopiProject.id,
      platform: "android",
      kind: "google_play_service_account",
      label: "Play Console Fastlane Robot (Demo)",
      fileName: "play-store-service-account.json",
      encryptedPayload: encryptSecret(demoPlayJsonPayload),
      metadata: {
        clientEmail: "fastlane-deploy@kopikilat-play-deploy.iam.gserviceaccount.com",
        projectId: "kopikilat-play-deploy",
      },
      fingerprint: sha256Fingerprint(demoPlayJsonPayload),
      isValid: true,
      validationNote: "Format JSON Service Account valid (Demo).",
    },
    {
      projectId: kopiProject.id,
      platform: "ios",
      kind: "apple_app_store_connect_api",
      label: "App Store Connect API Key (Demo)",
      fileName: "AuthKey_8X4L2M9P3Q.p8",
      encryptedPayload: encryptSecret(demoAscPayload),
      metadata: {
        keyId: "8X4L2M9P3Q",
        issuerId: "69a6de71-1234-47e3-e053-5b8c7c11a4d1",
      },
      fingerprint: sha256Fingerprint(demoAscPayload),
      isValid: true,
      validationNote: "App Store Connect Key ID & Issuer ID terverifikasi (Demo).",
    },
    {
      projectId: kopiProject.id,
      platform: "ios",
      kind: "ios_distribution_cert",
      label: "Apple Distribution Certificate (Demo)",
      fileName: "AppleDistribution_KopiKilat.p12",
      encryptedPayload: encryptSecret(demoIosCertPayload),
      metadata: {
        teamId: "9K8M2P4Q7R",
        certType: "Apple Distribution",
      },
      fingerprint: sha256Fingerprint(demoIosCertPayload),
      isValid: true,
      validationNote: "Sertifikat .p12 terenkripsi AES-256-GCM (Demo).",
    },
    {
      projectId: kopiProject.id,
      platform: "ios",
      kind: "ios_provisioning_profile",
      label: "KopiKilat AppStore Profile (Demo)",
      fileName: "KopiKilat_AppStore_Prod.mobileprovision",
      encryptedPayload: encryptSecret(demoProvisionPayload),
      metadata: {
        profileName: "KopiKilat_AppStore_Prod",
        profileUuid: "f47ac10b-58cc-4372-a567-0e02b2c3d479",
        bundleId: "id.kopikilat.mobile",
      },
      fingerprint: sha256Fingerprint(demoProvisionPayload),
      isValid: true,
      validationNote: "Provisioning profile cocok dengan Bundle ID id.kopikilat.mobile.",
    },
  ]);

  await db.insert(envVariables).values([
    {
      projectId: kopiProject.id,
      key: "API_BASE_URL",
      valueEnc: encryptSecret("https://api.kopikilat.id/v2"),
      isSecret: false,
      isDartDefine: true,
      scope: "production",
    },
    {
      projectId: kopiProject.id,
      key: "SENTRY_DSN",
      valueEnc: encryptSecret("https://abc123456@o99999.ingest.sentry.io/4500123"),
      isSecret: true,
      isDartDefine: true,
      scope: "all",
    },
    {
      projectId: kopiProject.id,
      key: "MIDTRANS_CLIENT_KEY",
      valueEnc: encryptSecret("Mid-client-PROD-8829103847"),
      isSecret: true,
      isDartDefine: true,
      scope: "production",
    },
  ]);

  // Seed one completed historical release run for immediate visual richness
  const [sampleRun] = await db
    .insert(pipelineRuns)
    .values({
      projectId: kopiProject.id,
      workflowId: prodWorkflow.id,
      runNumber: 142,
      executionMode: "simulation",
      status: "success",
      branch: "main",
      flavor: "production",
      versionName: "2.4.0",
      buildNumber: 142,
      platforms: ["android", "ios"],
      androidTrack: "production",
      iosTarget: "app_store_review",
      stages: [
        { id: "prepare", name: "Checkout & Flutter SDK", platform: "shared", status: "success", durationSec: 18 },
        { id: "quality", name: "Flutter Analyze & Tests", platform: "shared", status: "success", durationSec: 34 },
        { id: "android_build", name: "Build & Sign Android AAB", platform: "android", status: "success", durationSec: 112 },
        { id: "android_publish", name: "Fastlane Supply -> Play Store", platform: "android", status: "success", durationSec: 41 },
        { id: "ios_build", name: "Build & Sign iOS IPA (Xcode)", platform: "ios", status: "success", durationSec: 168 },
        { id: "ios_publish", name: "Fastlane Deliver -> App Store", platform: "ios", status: "success", durationSec: 53 },
      ],
      artifacts: [
        {
          id: "art-aab-142",
          name: "kopikilat-mobile-2.4.0+142-production.aab",
          platform: "android",
          fileType: "aab",
          sizeBytes: 34_812_416,
          sha256: "9F2B7C1E4D8A3F05",
          storeDestination: "Google Play Console · Production (25% Rollout)",
          downloadUrl: "",
        },
        {
          id: "art-ipa-142",
          name: "kopikilat-mobile-2.4.0+142-production.ipa",
          platform: "ios",
          fileType: "ipa",
          sizeBytes: 42_190_848,
          sha256: "4A1C8E6B2D907F31",
          storeDestination: "App Store Connect · Build 142 Ready for Review",
          downloadUrl: "",
        },
      ],
      releaseNotesId: "Pembaruan fitur QRIS instant checkout, optimasi kecepatan loading menu, dan perbaikan bug notifikasi.",
      releaseNotesEn: "Added instant QRIS checkout, faster menu loading performance, and push notification fixes.",
      startedAt: new Date(Date.now() - 1000 * 60 * 95),
      finishedAt: new Date(Date.now() - 1000 * 60 * 88),
      durationSec: 426,
    })
    .returning();

  await db.insert(pipelineLogs).values([
    { pipelineRunId: sampleRun.id, seq: 1, stageId: "prepare", level: "info", message: "[ShipBrick] Starting release v2.4.0+142 (flavor: production, branch: main)" },
    { pipelineRunId: sampleRun.id, seq: 2, stageId: "prepare", level: "cmd", message: "$ flutter --version -> Flutter 3.29.0 • channel stable • Dart 3.7.0" },
    { pipelineRunId: sampleRun.id, seq: 3, stageId: "quality", level: "success", message: "✓ flutter analyze passed (0 issues) • flutter test passed (48/48 tests)" },
    { pipelineRunId: sampleRun.id, seq: 4, stageId: "android_build", level: "success", message: "✓ Signed AAB generated: build/app/outputs/bundle/productionRelease/app-production-release.aab (33.2 MB)" },
    { pipelineRunId: sampleRun.id, seq: 5, stageId: "android_publish", level: "success", message: "✓ Fastlane Supply uploaded v2.4.0 (142) to Google Play track 'production' (rollout 25%)" },
    { pipelineRunId: sampleRun.id, seq: 6, stageId: "ios_build", level: "success", message: "✓ Xcode Archive & IPA export succeeded with profile KopiKilat_AppStore_Prod (40.2 MB)" },
    { pipelineRunId: sampleRun.id, seq: 7, stageId: "ios_publish", level: "success", message: "✓ Fastlane Deliver uploaded IPA to App Store Connect for id.kopikilat.mobile" },
  ]);

  // Project 2: FinKu Dompet (Partially configured project so user sees preflight warnings too!)
  const [finkuProject] = await db
    .insert(projects)
    .values({
      name: "FinKu Dompet",
      slug: "finku-dompet",
      description:
        "Aplikasi pencatatan keuangan & budgeting Flutter. Contoh project yang belum melengkapi kredensial iOS.",
      flutterVersion: "3.27.4",
      flutterChannel: "stable",
      androidPackageName: "com.finku.wallet",
      iosBundleId: "com.finku.wallet",
      appleTeamId: "",
      currentVersionName: "1.2.0",
      lastBuildNumber: 28,
      gitlabHost: "https://gitlab.com",
      gitlabProjectId: "",
      gitlabRepoUrl: "",
      gitlabDefaultBranch: "main",
      gitlabRunnerTagAndroid: "docker",
      gitlabRunnerTagIos: "saas-macos-medium-m1",
      gitlabConnected: false,
    })
    .returning();

  await db.insert(workflows).values({
    projectId: finkuProject.id,
    name: "Android Play Internal & Beta",
    description: "Workflow default untuk rilis Android ke Google Play Internal Testing.",
    isDefault: true,
    triggerBranch: "main",
    autoTriggerOnPush: false,
    autoTriggerOnTag: true,
    tagPattern: "v*",
    flutterConfig: {
      flutterVersion: "3.27.4",
      flutterChannel: "stable",
      entrypoint: "lib/main.dart",
      flavor: "",
      buildMode: "release",
      obfuscate: true,
      splitDebugInfoPath: "build/symbols",
      treeShakeIcons: true,
      runPubGet: true,
      runBuildRunner: false,
      runGenL10n: false,
      runFlutterAnalyze: true,
      runFlutterTest: true,
      additionalBuildArgs: "",
      preBuildScript: "",
      postBuildScript: "",
      dartDefines: { APP_ENV: "production" },
      versionStrategy: "auto_increment",
    },
    androidConfig: {
      enabled: true,
      outputFormat: "aab",
      buildType: "release",
      playTrack: "internal",
      releaseStatus: "completed",
      rolloutPercentage: 100,
      uploadMappingFile: true,
      uploadMetadata: false,
      signingKeystoreName: "upload-keystore.jks",
    },
    iosConfig: {
      enabled: true,
      xcodeVersion: "16.2",
      exportMethod: "app-store-connect",
      signingMethod: "manual_certs",
      matchGitUrl: "",
      distributionTarget: "testflight_internal",
      testflightGroups: ["Internal"],
      autoSubmitForReview: false,
      phasedRelease: false,
      podRepoUpdate: true,
      provisioningProfileName: "",
    },
  });

  console.log("[SEED] Demo data seeded successfully.");
}
