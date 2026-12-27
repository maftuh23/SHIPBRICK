import type { FlutterProjectInspectionResult } from "./flutterProjectParser";
import type {
  CredentialKind,
  EmulatorStatus,
  EnvVariableItem,
  GeneratedFile,
  GitConnectionItem,
  GitProviderKind,
  GitRepoItem,
  OAuthAppMeta,
  PipelineLogRow,
  PipelineRun,
  PreflightReport,
  ProjectDetailResponse,
  ProjectSummary,
  ReleaseSession,
  ReleaseWizardData,
  SigningCredential,
  Workflow,
} from "./types";

async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers || {}),
    },
    cache: "no-store",
  });

  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || `Request gagal (HTTP ${res.status})`);
  }
  return data;
}

export const api = {
  health: () =>
    apiFetch<{ status: string; service: string; engine: string }>("/api/health"),

  stats: () =>
    apiFetch<{
      projects: number;
      workflows: number;
      credentials: number;
      pipelineRuns: number;
    }>("/api/stats"),

  // Projects
  listProjects: () => apiFetch<{ projects: ProjectSummary[] }>("/api/projects"),

  inspectLocalProject: (directoryPath: string) =>
    apiFetch<{ inspection: FlutterProjectInspectionResult }>(
      "/api/projects/inspect-local",
      {
        method: "POST",
        body: JSON.stringify({ directoryPath }),
      }
    ),

  createProject: (payload: {
    name: string;
    description?: string;
    projectType?: "flutter" | "kotlin" | "java";
    flutterVersion: string;
    flutterChannel: "stable" | "beta";
    targetPlatforms: ("android" | "ios")[];
    androidPackageName?: string;
    iosBundleId?: string;
    appleTeamId?: string;
    currentVersionName: string;
    lastBuildNumber: number;
    gitProvider?: GitProviderKind;
    gitConnectionId?: string | null;
    gitlabHost?: string;
    gitlabProjectId?: string;
    gitlabDefaultBranch?: string;
    gitlabAccessToken?: string;
    gitlabRunnerTagAndroid?: string;
    gitlabRunnerTagIos?: string;
  }) =>
    apiFetch<{ project: ProjectSummary }>("/api/projects", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  getProject: (id: string) =>
    apiFetch<ProjectDetailResponse>(`/api/projects/${id}`),

  updateProject: (id: string, payload: Record<string, unknown>) =>
    apiFetch<{ project: ProjectSummary }>(`/api/projects/${id}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),

  deleteProject: (id: string) =>
    apiFetch<{ deleted: boolean }>(`/api/projects/${id}`, {
      method: "DELETE",
    }),

  testGitLab: (
    projectId: string,
    payload: {
      gitProvider?: GitProviderKind;
      gitConnectionId?: string | null;
      gitlabHost?: string;
      gitlabProjectId?: string;
      gitlabAccessToken?: string;
    }
  ) =>
    apiFetch<{
      ok: boolean;
      projectName?: string;
      pathWithNamespace?: string;
      webUrl?: string;
      defaultBranch?: string;
      branches?: string[];
      error?: string;
    }>(`/api/projects/${projectId}/gitlab/test`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  // Env Vars
  createEnvVar: (
    projectId: string,
    payload: {
      key: string;
      value: string;
      isSecret: boolean;
      isDartDefine: boolean;
      scope: string;
    }
  ) =>
    apiFetch<{ envVariable: EnvVariableItem }>(
      `/api/projects/${projectId}/env-vars`,
      {
        method: "POST",
        body: JSON.stringify(payload),
      }
    ),

  deleteEnvVar: (projectId: string, varId: string) =>
    apiFetch<{ deleted: boolean }>(
      `/api/projects/${projectId}/env-vars/${varId}`,
      { method: "DELETE" }
    ),

  // Workflows
  createWorkflow: (
    projectId: string,
    payload: Omit<Workflow, "id" | "projectId" | "createdAt" | "updatedAt">
  ) =>
    apiFetch<{ workflow: Workflow }>(`/api/workflows/project/${projectId}`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  updateWorkflow: (id: string, payload: Partial<Workflow>) =>
    apiFetch<{ workflow: Workflow }>(`/api/workflows/${id}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),

  deleteWorkflow: (id: string) =>
    apiFetch<{ deleted: boolean }>(`/api/workflows/${id}`, {
      method: "DELETE",
    }),

  // Signing Vault
  uploadCredential: (
    projectId: string,
    payload: {
      platform: "android" | "ios";
      kind: CredentialKind;
      label: string;
      fileName: string;
      payload: Record<string, string>;
    }
  ) =>
    apiFetch<{ credential: SigningCredential }>(
      `/api/signing/project/${projectId}`,
      {
        method: "POST",
        body: JSON.stringify(payload),
      }
    ),

  deleteCredential: (id: string) =>
    apiFetch<{ deleted: boolean }>(`/api/signing/${id}`, { method: "DELETE" }),

  // Guided Release Wizard Sessions
  createReleaseSession: (projectId: string, workflowId?: string) =>
    apiFetch<{ releaseSession: ReleaseSession }>(
      `/api/releases/project/${projectId}`,
      {
        method: "POST",
        body: JSON.stringify(workflowId ? { workflowId } : {}),
      }
    ),

  getReleaseSession: (sessionId: string) =>
    apiFetch<{
      releaseSession: ReleaseSession;
      preflight: PreflightReport;
      generatedFiles: GeneratedFile[];
    }>(`/api/releases/${sessionId}`),

  updateReleaseSession: (
    sessionId: string,
    payload: {
      currentStep?: number;
      wizardData?: Partial<ReleaseWizardData>;
    }
  ) =>
    apiFetch<{
      releaseSession: ReleaseSession;
      preflight: PreflightReport;
    }>(`/api/releases/${sessionId}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),

  launchRelease: (sessionId: string) =>
    apiFetch<{ pipelineRun: PipelineRun; syncReport?: string[] }>(
      `/api/releases/${sessionId}/launch`,
      { method: "POST" }
    ),

  // Pipelines & Generated Configs
  listGlobalPipelines: () =>
    apiFetch<{ pipelines: PipelineRun[] }>("/api/pipelines"),

  getPipeline: (runId: string) =>
    apiFetch<{ pipeline: PipelineRun; logs: PipelineLogRow[] }>(
      `/api/pipelines/${runId}`
    ),

  cancelPipeline: (runId: string) =>
    apiFetch<{ cancelRequested: boolean }>(`/api/pipelines/${runId}/cancel`, {
      method: "POST",
    }),

  syncGitLabPipeline: (runId: string) =>
    apiFetch<{ pipeline: PipelineRun; gitlabJobsCount: number }>(
      `/api/pipelines/${runId}/sync-gitlab`,
      { method: "POST" }
    ),

  generateConfigFiles: (projectId: string, workflowId?: string) =>
    apiFetch<{ workflow: Workflow; files: GeneratedFile[] }>(
      `/api/pipelines/generate/${projectId}${workflowId ? `?workflowId=${workflowId}` : ""}`
    ),

  pushConfigToGitLab: (
    projectId: string,
    payload: { workflowId?: string; branch?: string; syncVariables?: boolean }
  ) =>
    apiFetch<{
      ok: boolean;
      commitSha?: string;
      syncedVariables: string[];
      filesCommitted: string[];
    }>(`/api/pipelines/push-gitlab/${projectId}`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  // Browser Device Lab (Lightweight Android Emulator via Lima + ReDroid + ws-scrcpy)
  getEmulatorStatus: () =>
    apiFetch<{ emulator: EmulatorStatus }>("/api/emulator/status"),

  updateEmulatorSettings: (payload: {
    ephemeralMode?: boolean;
    autoSleepMinutes?: number;
  }) =>
    apiFetch<{ emulator: EmulatorStatus }>("/api/emulator/settings", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  startEmulator: () =>
    apiFetch<{ started: boolean; message: string; emulator: EmulatorStatus }>(
      "/api/emulator/start",
      { method: "POST" }
    ),

  stopEmulator: () =>
    apiFetch<{ ok: boolean; emulator: EmulatorStatus }>("/api/emulator/stop", {
      method: "POST",
    }),

  resetEmulator: () =>
    apiFetch<{ ok: boolean; vmDiskActualMb: number; emulator: EmulatorStatus }>(
      "/api/emulator/reset",
      { method: "POST" }
    ),

  heartbeatEmulator: () =>
    apiFetch<{ ok: boolean; ts: string }>("/api/emulator/heartbeat", {
      method: "POST",
    }),

  destroyEmulatorVm: () =>
    apiFetch<{ ok: boolean; emulator: EmulatorStatus }>("/api/emulator/vm", {
      method: "DELETE",
    }),

  installEmulatorApk: async (file: File) => {
    const formData = new FormData();
    formData.append("file", file);
    const res = await fetch("/api/emulator/install-apk", {
      method: "POST",
      body: formData,
      cache: "no-store",
    });
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      output?: string;
      emulator?: EmulatorStatus;
      error?: string;
    };
    if (!res.ok) {
      throw new Error(data.error || `Gagal upload APK (HTTP ${res.status})`);
    }
    return data;
  },

  // Git Provider Plugins & OAuth (GitHub & GitLab)
  listIntegrations: () =>
    apiFetch<{
      connections: GitConnectionItem[];
      oauthApps: {
        github: OAuthAppMeta;
        gitlab: OAuthAppMeta;
      };
    }>("/api/integrations"),

  saveOAuthAppConfig: (
    provider: GitProviderKind,
    payload: { host?: string; clientId: string; clientSecret: string }
  ) =>
    apiFetch<{ ok: boolean; provider: GitProviderKind; host: string }>(
      `/api/integrations/${provider}/oauth-config`,
      {
        method: "POST",
        body: JSON.stringify(payload),
      }
    ),

  connectGitToken: (
    provider: GitProviderKind,
    payload: { host?: string; accessToken: string }
  ) =>
    apiFetch<{ connection: GitConnectionItem }>(
      `/api/integrations/${provider}/connect-token`,
      {
        method: "POST",
        body: JSON.stringify(payload),
      }
    ),

  listConnectionRepos: (connectionId: string) =>
    apiFetch<{ repos: GitRepoItem[] }>(
      `/api/integrations/${connectionId}/repos`
    ),

  deleteConnection: (connectionId: string) =>
    apiFetch<{ deleted: boolean }>(`/api/integrations/${connectionId}`, {
      method: "DELETE",
    }),
};
