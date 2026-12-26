import type { GeneratedFile } from "./generators.js";

export interface GitLabConfig {
  host: string;
  projectId: string;
  accessToken: string;
}

export interface GitLabConnectionResult {
  ok: boolean;
  projectName?: string;
  pathWithNamespace?: string;
  webUrl?: string;
  defaultBranch?: string;
  branches?: string[];
  error?: string;
}

function normalizeHost(host: string): string {
  return (host || "https://gitlab.com").replace(/\/+$/, "");
}

function encodeProjectId(projectId: string): string {
  return encodeURIComponent(projectId.trim());
}

async function gitlabFetch(
  cfg: GitLabConfig,
  endpoint: string,
  init: RequestInit = {}
): Promise<Response> {
  const url = `${normalizeHost(cfg.host)}/api/v4${endpoint}`;
  const headers = new Headers(init.headers);
  headers.set("PRIVATE-TOKEN", cfg.accessToken);
  if (init.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  return fetch(url, {
    ...init,
    headers,
    signal: AbortSignal.timeout(20_000),
  });
}

export async function testGitLabConnection(
  cfg: GitLabConfig
): Promise<GitLabConnectionResult> {
  if (!cfg.projectId || !cfg.accessToken) {
    return { ok: false, error: "GitLab Project ID dan Access Token wajib diisi." };
  }
  try {
    const pid = encodeProjectId(cfg.projectId);
    const res = await gitlabFetch(cfg, `/projects/${pid}`);
    if (!res.ok) {
      const errText = await res.text();
      return {
        ok: false,
        error: `GitLab API HTTP ${res.status}: ${errText.slice(0, 200)}`,
      };
    }
    const proj = (await res.json()) as {
      name: string;
      path_with_namespace: string;
      web_url: string;
      default_branch: string;
    };

    const branchRes = await gitlabFetch(
      cfg,
      `/projects/${pid}/repository/branches?per_page=30`
    );
    let branches: string[] = [proj.default_branch || "main"];
    if (branchRes.ok) {
      const list = (await branchRes.json()) as Array<{ name: string }>;
      branches = list.map((b) => b.name);
    }

    return {
      ok: true,
      projectName: proj.name,
      pathWithNamespace: proj.path_with_namespace,
      webUrl: proj.web_url,
      defaultBranch: proj.default_branch || "main",
      branches,
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Gagal menghubungi GitLab API.",
    };
  }
}

export interface GitLabCiVariableInput {
  key: string;
  value: string;
  masked?: boolean;
  protected?: boolean;
}

export async function upsertGitLabCiVariables(
  cfg: GitLabConfig,
  variables: GitLabCiVariableInput[]
): Promise<{ synced: string[]; errors: Array<{ key: string; error: string }> }> {
  const pid = encodeProjectId(cfg.projectId);
  const synced: string[] = [];
  const errors: Array<{ key: string; error: string }> = [];

  for (const v of variables) {
    if (!v.key || !v.value) continue;
    // GitLab mask rules: single line, >= 8 chars, no spaces for masked flag
    const canMask =
      Boolean(v.masked) &&
      v.value.length >= 8 &&
      !/\s/.test(v.value) &&
      /^[a-zA-Z0-9_@:/+.=~-]+$/.test(v.value);

    const payload = {
      key: v.key,
      value: v.value,
      variable_type: "env_var",
      protected: Boolean(v.protected),
      masked: canMask,
    };

    try {
      const checkRes = await gitlabFetch(
        cfg,
        `/projects/${pid}/variables/${encodeURIComponent(v.key)}`
      );
      const method = checkRes.ok ? "PUT" : "POST";
      const path = checkRes.ok
        ? `/projects/${pid}/variables/${encodeURIComponent(v.key)}`
        : `/projects/${pid}/variables`;

      const res = await gitlabFetch(cfg, path, {
        method,
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        const body = await res.text();
        errors.push({ key: v.key, error: `HTTP ${res.status}: ${body.slice(0, 160)}` });
      } else {
        synced.push(v.key);
      }
    } catch (err) {
      errors.push({
        key: v.key,
        error: err instanceof Error ? err.message : "Network error",
      });
    }
  }

  return { synced, errors };
}

export async function commitFilesToGitLab(
  cfg: GitLabConfig,
  branch: string,
  commitMessage: string,
  files: GeneratedFile[]
): Promise<{ ok: boolean; commitSha?: string; webUrl?: string; error?: string }> {
  const pid = encodeProjectId(cfg.projectId);
  try {
    const actions: Array<{
      action: "create" | "update";
      file_path: string;
      content: string;
    }> = [];

    for (const file of files) {
      const checkRes = await gitlabFetch(
        cfg,
        `/projects/${pid}/repository/files/${encodeURIComponent(file.path)}?ref=${encodeURIComponent(branch)}`
      );
      actions.push({
        action: checkRes.ok ? "update" : "create",
        file_path: file.path,
        content: file.content,
      });
    }

    const res = await gitlabFetch(cfg, `/projects/${pid}/repository/commits`, {
      method: "POST",
      body: JSON.stringify({
        branch,
        commit_message: commitMessage,
        actions,
      }),
    });

    if (!res.ok) {
      const errText = await res.text();
      return {
        ok: false,
        error: `Gagal commit ke GitLab (HTTP ${res.status}): ${errText.slice(0, 240)}`,
      };
    }

    const data = (await res.json()) as { id: string; web_url?: string };
    return { ok: true, commitSha: data.id, webUrl: data.web_url };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Gagal commit file ke GitLab.",
    };
  }
}

export async function triggerGitLabPipeline(
  cfg: GitLabConfig,
  ref: string,
  variables: Array<{ key: string; value: string }>
): Promise<{
  ok: boolean;
  pipelineId?: number;
  webUrl?: string;
  status?: string;
  error?: string;
}> {
  const pid = encodeProjectId(cfg.projectId);
  try {
    const res = await gitlabFetch(cfg, `/projects/${pid}/pipeline`, {
      method: "POST",
      body: JSON.stringify({
        ref,
        variables,
      }),
    });
    if (!res.ok) {
      const errText = await res.text();
      return {
        ok: false,
        error: `Gagal trigger GitLab pipeline (HTTP ${res.status}): ${errText.slice(0, 240)}`,
      };
    }
    const data = (await res.json()) as {
      id: number;
      web_url: string;
      status: string;
    };
    return {
      ok: true,
      pipelineId: data.id,
      webUrl: data.web_url,
      status: data.status,
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Gagal trigger GitLab pipeline.",
    };
  }
}

export async function fetchGitLabPipelineJobs(
  cfg: GitLabConfig,
  pipelineId: number
): Promise<
  Array<{
    id: number;
    name: string;
    stage: string;
    status: string;
    duration?: number;
    web_url?: string;
  }>
> {
  const pid = encodeProjectId(cfg.projectId);
  const res = await gitlabFetch(
    cfg,
    `/projects/${pid}/pipelines/${pipelineId}/jobs`
  );
  if (!res.ok) return [];
  return (await res.json()) as Array<{
    id: number;
    name: string;
    stage: string;
    status: string;
    duration?: number;
    web_url?: string;
  }>;
}
