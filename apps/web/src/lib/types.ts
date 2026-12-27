export interface FlutterBuildSettings {
  flutterVersion: string;
  flutterChannel: "stable" | "beta";
  entrypoint: string;
  flavor: string;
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

export interface AndroidWorkflowConfig {
  enabled: boolean;
  outputFormat: "aab" | "apk" | "both";
  buildType: "release" | "profile" | "debug";
  playTrack: "internal" | "alpha" | "beta" | "production";
  releaseStatus: "completed" | "draft" | "inProgress" | "halted";
  rolloutPercentage: number;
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
  distributionTarget:
    | "testflight_internal"
    | "testflight_external"
    | "app_store_review";
  testflightGroups: string[];
  autoSubmitForReview: boolean;
  phasedRelease: boolean;
  podRepoUpdate: boolean;
  provisioningProfileName: string;
}

export type ProjectType = "flutter" | "kotlin" | "java";
export type GitProviderKind = "github" | "gitlab";

export interface ProjectSummary {
  id: string;
  name: string;
  slug: string;
  description: string;
  projectType?: ProjectType;
  gitProvider?: GitProviderKind;
  gitConnectionId?: string | null;
  flutterVersion: string;
  flutterChannel: string;
  targetPlatforms?: ("android" | "ios")[];
  androidPackageName: string;
  iosBundleId: string;
  appleTeamId: string;
  currentVersionName: string;
  lastBuildNumber: number;
  gitlabHost: string;
  gitlabProjectId: string;
  gitlabRepoUrl: string;
  gitlabDefaultBranch: string;
  gitlabTokenHint: string;
  hasGitlabToken: boolean;
  gitlabRunnerTagAndroid: string;
  gitlabRunnerTagIos: string;
  gitlabConnected: boolean;
  gitlabLastSyncedAt: string | null;
  slackWebhookUrl: string;
  discordWebhookUrl: string;
  createdAt: string;
  updatedAt: string;
  workflowCount?: number;
  androidReady?: boolean;
  iosReady?: boolean;
  latestRun?: PipelineRun | null;
}

export interface Workflow {
  id: string;
  projectId: string;
  name: string;
  description: string;
  isDefault: boolean;
  triggerBranch: string;
  autoTriggerOnPush: boolean;
  autoTriggerOnTag: boolean;
  tagPattern: string;
  flutterConfig: FlutterBuildSettings;
  androidConfig: AndroidWorkflowConfig;
  iosConfig: IosWorkflowConfig;
  createdAt: string;
  updatedAt: string;
}

export type CredentialKind =
  | "android_keystore"
  | "google_play_service_account"
  | "apple_app_store_connect_api"
  | "ios_distribution_cert"
  | "ios_provisioning_profile"
  | "fastlane_match_key";

export interface SigningCredential {
  id: string;
  projectId: string;
  platform: "android" | "ios";
  kind: CredentialKind;
  label: string;
  fileName: string;
  metadata: Record<string, string>;
  fingerprint: string;
  isValid: boolean;
  validationNote: string;
  createdAt: string;
  updatedAt: string;
}

export interface EnvVariableItem {
  id: string;
  projectId: string;
  key: string;
  valuePreview: string;
  isSecret: boolean;
  isDartDefine: boolean;
  scope: string;
  createdAt: string;
}

export interface PreflightCheck {
  id: string;
  platform: "android" | "ios" | "gitlab";
  title: string;
  status: "pass" | "warn" | "fail";
  detail: string;
}

export interface PreflightReport {
  checks: PreflightCheck[];
  androidReady: boolean;
  iosReady: boolean;
  gitlabReady: boolean;
  allRequiredPassed: boolean;
}

export interface GeneratedFile {
  path: string;
  language: "yaml" | "ruby" | "xml" | "bash" | "text";
  description: string;
  content: string;
}

export interface ReleaseWizardData {
  platforms: ("android" | "ios")[];
  workflowId: string;
  branch: string;
  flavor: string;
  versionName: string;
  buildNumber: number;
  androidTrack: "internal" | "alpha" | "beta" | "production";
  androidRolloutPercentage: number;
  androidReleaseStatus: "completed" | "draft" | "inProgress" | "halted";
  iosDistributionTarget:
    | "testflight_internal"
    | "testflight_external"
    | "app_store_review";
  iosAutoSubmitReview: boolean;
  releaseNotesId: string;
  releaseNotesEn: string;
  preflightPassed: boolean;
  preflightChecks: PreflightCheck[];
  flutterVersion: string;
  entrypoint: string;
  obfuscate: boolean;
  runAnalyze: boolean;
  runTests: boolean;
  runBuildRunner: boolean;
  extraDartDefines: Record<string, string>;
  reviewedFiles: boolean;
  executionMode: "gitlab_live" | "simulation";
  syncVariablesToGitlab: boolean;
  commitPipelineFilesToGitlab: boolean;
  commitMessage: string;
}

export interface ReleaseSession {
  id: string;
  projectId: string;
  workflowId: string | null;
  currentStep: number;
  status: string;
  wizardData: ReleaseWizardData;
  pipelineRunId: string | null;
  createdAt: string;
  updatedAt: string;
}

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
  fileType: string;
  sizeBytes: number;
  sha256: string;
  storeDestination?: string;
  downloadUrl: string;
}

export interface PipelineRun {
  id: string;
  projectId: string;
  workflowId: string | null;
  releaseSessionId: string | null;
  runNumber: number;
  executionMode: "gitlab_live" | "simulation";
  status: "queued" | "running" | "success" | "failed" | "canceled";
  branch: string;
  flavor: string;
  versionName: string;
  buildNumber: number;
  platforms: ("android" | "ios")[];
  androidTrack: string;
  iosTarget: string;
  gitlabPipelineId: number | null;
  gitlabPipelineUrl: string;
  stages: PipelineStageState[];
  artifacts: PipelineArtifactItem[];
  releaseNotesId: string;
  releaseNotesEn: string;
  startedAt: string;
  finishedAt: string | null;
  durationSec: number;
  projectName?: string;
  projectSlug?: string;
}

export interface PipelineLogRow {
  id: string;
  pipelineRunId: string;
  seq: number;
  stageId: string;
  level: "info" | "cmd" | "success" | "warn" | "error";
  message: string;
  createdAt: string;
}

export interface ProjectDetailResponse {
  project: ProjectSummary;
  workflows: Workflow[];
  credentials: SigningCredential[];
  envVariables: EnvVariableItem[];
  pipelineRuns: PipelineRun[];
  releaseSessions: ReleaseSession[];
  preflight: PreflightReport;
}

export interface EmulatorLogEntry {
  ts: string;
  level: "info" | "cmd" | "success" | "warn" | "error";
  message: string;
}

export interface EmulatorStatus {
  hostPlatform: string;
  hostArch: string;
  hostTotalRamGb: number;
  hostFreeDiskGb: number;
  limaInstalled: boolean;
  limaPath: string | null;
  vmName: string;
  vmStatus:
    | "not_created"
    | "stopped"
    | "running"
    | "starting"
    | "stopping"
    | "error";
  androidRunning: boolean;
  scrcpyRunning: boolean;
  adbConnected: boolean;
  adbHostPort?: number;
  adbEndpoint?: string;
  hostAdbReachable?: boolean;
  adbTunnelUrl?: string;
  flutterConnectCommand?: string;
  streamUrl: string;
  operationInProgress: string | null;
  lastError: string | null;
  safeguards: {
    ephemeralMode: boolean;
    diskCapGb: number;
    vmDiskActualMb: number;
    ramCapGb: number;
    dockerLogRotation: string;
    autoSleepMinutes: number;
    idleRemainingSec: number | null;
    singleAndroidImage: string;
  };
  logs: EmulatorLogEntry[];
}

export interface GitConnectionItem {
  id: string;
  provider: GitProviderKind;
  host: string;
  accountUsername: string;
  accountName: string;
  avatarUrl: string;
  tokenHint: string;
  scopes: string;
  authMethod: "oauth" | "pat";
  connectedAt: string;
  updatedAt: string;
}

export interface OAuthAppMeta {
  provider: GitProviderKind;
  host: string;
  configured: boolean;
  source: "database" | "env" | "unconfigured";
  clientIdPreview: string;
  callbackUrl: string;
  createAppUrl: string;
}

export interface GitRepoItem {
  id: string;
  provider: GitProviderKind;
  name: string;
  fullName: string;
  defaultBranch: string;
  webUrl: string;
  isPrivate: boolean;
  updatedAt: string;
}
