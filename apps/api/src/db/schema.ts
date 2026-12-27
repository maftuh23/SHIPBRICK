import {
  pgTable,
  uuid,
  text,
  integer,
  boolean,
  timestamp,
  jsonb,
  uniqueIndex,
} from "drizzle-orm/pg-core";

// ---------------------------------------------------------------------------
// 1. Projects (Flutter Apps connected to GitLab)
// ---------------------------------------------------------------------------
export const projects = pgTable(
  "projects",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    name: text("name").notNull(),
    slug: text("slug").notNull(),
    description: text("description").default("").notNull(),
    projectType: text("project_type")
      .$type<"flutter" | "kotlin" | "java">()
      .default("flutter")
      .notNull(),
    flutterVersion: text("flutter_version").default("3.29.0").notNull(),
    flutterChannel: text("flutter_channel").default("stable").notNull(),

    // Target stores & App identifiers
    targetPlatforms: jsonb("target_platforms")
      .$type<("android" | "ios")[]>()
      .default(["android", "ios"])
      .notNull(),
    androidPackageName: text("android_package_name").default("").notNull(), // e.g. com.acme.shopapp
    iosBundleId: text("ios_bundle_id").default("").notNull(), // e.g. com.acme.shopapp
    appleTeamId: text("apple_team_id").default("").notNull(), // 10-char Apple Team ID

    // Version tracking
    currentVersionName: text("current_version_name").default("1.0.0").notNull(),
    lastBuildNumber: integer("last_build_number").default(1).notNull(),

    // Git Provider Integration (GitLab CI/CD or GitHub Actions)
    gitProvider: text("git_provider")
      .$type<"gitlab" | "github">()
      .default("gitlab")
      .notNull(),
    gitConnectionId: uuid("git_connection_id"),
    gitlabHost: text("gitlab_host").default("https://gitlab.com").notNull(),
    gitlabProjectId: text("gitlab_project_id").default("").notNull(), // numeric ID or URL-encoded namespace/repo
    gitlabRepoUrl: text("gitlab_repo_url").default("").notNull(),
    gitlabDefaultBranch: text("gitlab_default_branch").default("main").notNull(),
    gitlabAccessTokenEnc: text("gitlab_access_token_enc").default("").notNull(),
    gitlabTokenHint: text("gitlab_token_hint").default("").notNull(),
    gitlabRunnerTagAndroid: text("gitlab_runner_tag_android").default("docker").notNull(),
    gitlabRunnerTagIos: text("gitlab_runner_tag_ios").default("saas-macos-medium-m1").notNull(),
    gitlabConnected: boolean("gitlab_connected").default(false).notNull(),
    gitlabLastSyncedAt: timestamp("gitlab_last_synced_at", { withTimezone: true }),

    // Notifications
    slackWebhookUrl: text("slack_webhook_url").default("").notNull(),
    discordWebhookUrl: text("discord_webhook_url").default("").notNull(),

    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [uniqueIndex("projects_slug_idx").on(table.slug)]
);

// ---------------------------------------------------------------------------
// 2. Flutter Workflows (Complex Build & Store Publish Configurations)
// ---------------------------------------------------------------------------
export interface AndroidWorkflowConfig {
  enabled: boolean;
  outputFormat: "aab" | "apk" | "both";
  buildType: "release" | "profile" | "debug";
  playTrack: "internal" | "alpha" | "beta" | "production";
  releaseStatus: "completed" | "draft" | "inProgress" | "halted";
  rolloutPercentage: number; // 10, 25, 50, 100
  uploadMappingFile: boolean;
  uploadMetadata: boolean;
  signingKeystoreName: string;
}

export interface IosWorkflowConfig {
  enabled: boolean;
  xcodeVersion: string;
  exportMethod: "app-store-connect" | "ad-hoc" | "enterprise" | "development";
  signingMethod: "manual_certs" | "fastlane_match" | "automatic";
  matchGitUrl: string;
  distributionTarget: "testflight_internal" | "testflight_external" | "app_store_review";
  testflightGroups: string[];
  autoSubmitForReview: boolean;
  phasedRelease: boolean;
  podRepoUpdate: boolean;
  provisioningProfileName: string;
}

export interface FlutterBuildSettings {
  flutterVersion: string;
  flutterChannel: "stable" | "beta";
  entrypoint: string; // e.g. lib/main_prod.dart
  flavor: string; // e.g. production, staging, dev, or ""
  buildMode: "release" | "profile" | "debug";
  obfuscate: boolean;
  splitDebugInfoPath: string;
  treeShakeIcons: boolean;
  runPubGet: boolean;
  runBuildRunner: boolean;
  runGenL10n: boolean;
  runFlutterAnalyze: boolean;
  runFlutterTest: boolean;
  additionalBuildArgs: string;
  preBuildScript: string;
  postBuildScript: string;
  dartDefines: Record<string, string>;
  versionStrategy: "auto_increment" | "pubspec" | "manual";
}

export const workflows = pgTable("workflows", {
  id: uuid("id").defaultRandom().primaryKey(),
  projectId: uuid("project_id")
    .notNull()
    .references(() => projects.id, { onDelete: "cascade" }),
  name: text("name").notNull(), // e.g. "Production Store Release", "Staging QA Beta"
  description: text("description").default("").notNull(),
  isDefault: boolean("is_default").default(false).notNull(),
  triggerBranch: text("trigger_branch").default("main").notNull(),
  autoTriggerOnPush: boolean("auto_trigger_on_push").default(false).notNull(),
  autoTriggerOnTag: boolean("auto_trigger_on_tag").default(true).notNull(),
  tagPattern: text("tag_pattern").default("v*").notNull(),

  flutterConfig: jsonb("flutter_config").$type<FlutterBuildSettings>().notNull(),
  androidConfig: jsonb("android_config").$type<AndroidWorkflowConfig>().notNull(),
  iosConfig: jsonb("ios_config").$type<IosWorkflowConfig>().notNull(),

  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

// ---------------------------------------------------------------------------
// 3. Encrypted Signing Credentials Vault (Android & iOS)
// ---------------------------------------------------------------------------
export type CredentialKind =
  | "android_keystore"
  | "google_play_service_account"
  | "apple_app_store_connect_api"
  | "ios_distribution_cert"
  | "ios_provisioning_profile"
  | "fastlane_match_key";

export const signingCredentials = pgTable("signing_credentials", {
  id: uuid("id").defaultRandom().primaryKey(),
  projectId: uuid("project_id")
    .notNull()
    .references(() => projects.id, { onDelete: "cascade" }),
  platform: text("platform").notNull(), // "android" | "ios"
  kind: text("kind").$type<CredentialKind>().notNull(),
  label: text("label").notNull(), // e.g. "Production Upload Keystore"
  fileName: text("file_name").default("").notNull(),
  // Encrypted JSON containing secret file base64 + passwords/keys
  encryptedPayload: text("encrypted_payload").notNull(),
  // Non-sensitive metadata safe for display (keyAlias, serviceAccountEmail, keyId, issuerId, teamId, profileUuid, expiresAt)
  metadata: jsonb("metadata").$type<Record<string, string>>().default({}).notNull(),
  fingerprint: text("fingerprint").notNull(),
  isValid: boolean("is_valid").default(true).notNull(),
  validationNote: text("validation_note").default("").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

// ---------------------------------------------------------------------------
// 4. Environment Variables (Flutter dart-defines & CI/CD secrets)
// ---------------------------------------------------------------------------
export const envVariables = pgTable("env_variables", {
  id: uuid("id").defaultRandom().primaryKey(),
  projectId: uuid("project_id")
    .notNull()
    .references(() => projects.id, { onDelete: "cascade" }),
  key: text("key").notNull(),
  valueEnc: text("value_enc").notNull(),
  isSecret: boolean("is_secret").default(true).notNull(),
  isDartDefine: boolean("is_dart_define").default(true).notNull(),
  scope: text("scope").default("all").notNull(), // "all" | "production" | "staging" | "dev"
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

// ---------------------------------------------------------------------------
// 5. Guided Step-by-Step Publish Wizard Sessions (Persistent 6-step flow!)
// ---------------------------------------------------------------------------
export interface ReleaseWizardData {
  // Step 1: Target & Version
  platforms: ("android" | "ios")[];
  workflowId: string;
  branch: string;
  flavor: string;
  versionName: string;
  buildNumber: number;
  androidTrack: "internal" | "alpha" | "beta" | "production";
  androidRolloutPercentage: number;
  androidReleaseStatus: "completed" | "draft" | "inProgress" | "halted";
  iosDistributionTarget: "testflight_internal" | "testflight_external" | "app_store_review";
  iosAutoSubmitReview: boolean;
  releaseNotesId: string; // Bahasa Indonesia
  releaseNotesEn: string; // English

  // Step 2: Signing Preflight Snapshot
  preflightPassed: boolean;
  preflightChecks: Array<{
    id: string;
    platform: "android" | "ios" | "gitlab";
    title: string;
    status: "pass" | "warn" | "fail";
    detail: string;
  }>;

  // Step 3: Build Overrides
  flutterVersion: string;
  entrypoint: string;
  obfuscate: boolean;
  runAnalyze: boolean;
  runTests: boolean;
  runBuildRunner: boolean;
  extraDartDefines: Record<string, string>;

  // Step 4: Generated Config Verification
  reviewedFiles: boolean;

  // Step 5: Sync & Execution Mode
  executionMode: "gitlab_live" | "simulation";
  syncVariablesToGitlab: boolean;
  commitPipelineFilesToGitlab: boolean;
  commitMessage: string;
}

export const releaseSessions = pgTable("release_sessions", {
  id: uuid("id").defaultRandom().primaryKey(),
  projectId: uuid("project_id")
    .notNull()
    .references(() => projects.id, { onDelete: "cascade" }),
  workflowId: uuid("workflow_id").references(() => workflows.id, {
    onDelete: "set null",
  }),
  currentStep: integer("current_step").default(1).notNull(), // 1..6
  status: text("status").default("draft").notNull(), // "draft" | "ready" | "running" | "succeeded" | "failed" | "canceled"
  wizardData: jsonb("wizard_data").$type<ReleaseWizardData>().notNull(),
  pipelineRunId: uuid("pipeline_run_id"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

// ---------------------------------------------------------------------------
// 6. Pipeline Runs, Stages, Logs, Artifacts
// ---------------------------------------------------------------------------
export interface PipelineStageState {
  id: string;
  name: string;
  platform: "shared" | "android" | "ios";
  status: "pending" | "running" | "success" | "failed" | "skipped";
  startedAt?: string;
  finishedAt?: string;
  durationSec?: number;
  gitlabJobId?: number;
}

export interface PipelineArtifactItem {
  id: string;
  name: string;
  platform: "android" | "ios" | "config";
  fileType: string; // "aab" | "apk" | "ipa" | "symbols" | "yml" | "fastfile"
  sizeBytes: number;
  sha256: string;
  storeDestination?: string;
  downloadUrl: string;
}

export const pipelineRuns = pgTable("pipeline_runs", {
  id: uuid("id").defaultRandom().primaryKey(),
  projectId: uuid("project_id")
    .notNull()
    .references(() => projects.id, { onDelete: "cascade" }),
  workflowId: uuid("workflow_id").references(() => workflows.id, {
    onDelete: "set null",
  }),
  releaseSessionId: uuid("release_session_id").references(
    () => releaseSessions.id,
    { onDelete: "set null" }
  ),
  runNumber: integer("run_number").notNull(),
  executionMode: text("execution_mode").default("simulation").notNull(), // "gitlab_live" | "simulation"
  status: text("status").default("queued").notNull(), // "queued" | "running" | "success" | "failed" | "canceled"
  branch: text("branch").notNull(),
  flavor: text("flavor").default("").notNull(),
  versionName: text("version_name").notNull(),
  buildNumber: integer("build_number").notNull(),
  platforms: jsonb("platforms").$type<("android" | "ios")[]>().notNull(),
  androidTrack: text("android_track").default("internal").notNull(),
  iosTarget: text("ios_target").default("testflight_internal").notNull(),

  gitlabPipelineId: integer("gitlab_pipeline_id"),
  gitlabPipelineUrl: text("gitlab_pipeline_url").default("").notNull(),

  stages: jsonb("stages").$type<PipelineStageState[]>().default([]).notNull(),
  artifacts: jsonb("artifacts").$type<PipelineArtifactItem[]>().default([]).notNull(),
  releaseNotesId: text("release_notes_id").default("").notNull(),
  releaseNotesEn: text("release_notes_en").default("").notNull(),

  startedAt: timestamp("started_at", { withTimezone: true }).defaultNow().notNull(),
  finishedAt: timestamp("finished_at", { withTimezone: true }),
  durationSec: integer("duration_sec").default(0).notNull(),
});

export const pipelineLogs = pgTable("pipeline_logs", {
  id: uuid("id").defaultRandom().primaryKey(),
  pipelineRunId: uuid("pipeline_run_id")
    .notNull()
    .references(() => pipelineRuns.id, { onDelete: "cascade" }),
  seq: integer("seq").notNull(),
  stageId: text("stage_id").notNull(),
  level: text("level").default("info").notNull(), // "info" | "cmd" | "success" | "warn" | "error"
  message: text("message").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

// ---------------------------------------------------------------------------
// 7. Git Provider Plugins & OAuth Connections (GitHub & GitLab)
// ---------------------------------------------------------------------------
export type GitProviderKind = "github" | "gitlab";

export const oauthAppConfigs = pgTable("oauth_app_configs", {
  id: uuid("id").defaultRandom().primaryKey(),
  provider: text("provider").$type<GitProviderKind>().notNull().unique(),
  host: text("host").notNull(), // https://github.com or https://gitlab.com (or self-hosted)
  clientId: text("client_id").default("").notNull(),
  clientSecretEnc: text("client_secret_enc").default("").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

export const gitConnections = pgTable("git_connections", {
  id: uuid("id").defaultRandom().primaryKey(),
  provider: text("provider").$type<GitProviderKind>().notNull(),
  host: text("host").notNull(),
  accountUsername: text("account_username").notNull(),
  accountName: text("account_name").default("").notNull(),
  avatarUrl: text("avatar_url").default("").notNull(),
  accessTokenEnc: text("access_token_enc").notNull(),
  refreshTokenEnc: text("refresh_token_enc").default("").notNull(),
  tokenHint: text("token_hint").default("").notNull(),
  scopes: text("scopes").default("").notNull(),
  authMethod: text("auth_method").default("oauth").notNull(), // "oauth" | "pat"
  connectedAt: timestamp("connected_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});
