export interface GitHubConnectionConfig {
  repoFullName: string; // owner/repo
  accessToken: string;
  host?: string; // default https://github.com
}

export interface GitHubUserProfile {
  username: string;
  name: string;
  avatarUrl: string;
  htmlUrl: string;
}

export interface GitRepoItem {
  id: string;
  provider: "github" | "gitlab";
  name: string;
  fullName: string;
  defaultBranch: string;
  webUrl: string;
  isPrivate: boolean;
  updatedAt: string;
}

function getGitHubApiBase(host?: string): string {
  const clean = (host || "https://github.com").replace(/\/+$/, "");
  if (clean === "https://github.com" || clean === "http://github.com") {
    return "https://api.github.com";
  }
  return `${clean}/api/v3`;
}

function buildGitHubHeaders(accessToken: string): Record<string, string> {
  return {
    Authorization: `Bearer ${accessToken}`,
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
    "User-Agent": "ShipBrick-CI-Platform",
  };
}

export async function fetchGitHubUser(
  accessToken: string,
  host?: string
): Promise<GitHubUserProfile> {
  const res = await fetch(`${getGitHubApiBase(host)}/user`, {
    headers: buildGitHubHeaders(accessToken),
  });
  if (!res.ok) {
    const txt = await res.text();
    throw new Error(`GitHub auth gagal (HTTP ${res.status}): ${txt.slice(0, 180)}`);
  }
  const data = (await res.json()) as {
    login: string;
    name?: string | null;
    avatar_url?: string;
    html_url?: string;
  };
  return {
    username: data.login,
    name: data.name || data.login,
    avatarUrl: data.avatar_url || "",
    htmlUrl: data.html_url || `https://github.com/${data.login}`,
  };
}

export async function listGitHubRepos(
  accessToken: string,
  host?: string
): Promise<GitRepoItem[]> {
  const res = await fetch(
    `${getGitHubApiBase(host)}/user/repos?sort=updated&per_page=100&affiliation=owner,collaborator,organization_member`,
    {
      headers: buildGitHubHeaders(accessToken),
    }
  );
  if (!res.ok) {
    const txt = await res.text();
    throw new Error(`Gagal memuat repositori GitHub (HTTP ${res.status}): ${txt.slice(0, 180)}`);
  }
  const repos = (await res.json()) as Array<{
    id: number;
    name: string;
    full_name: string;
    default_branch?: string;
    html_url: string;
    private?: boolean;
    updated_at?: string;
  }>;

  return repos.map((r) => ({
    id: String(r.id),
    provider: "github" as const,
    name: r.name,
    fullName: r.full_name,
    defaultBranch: r.default_branch || "main",
    webUrl: r.html_url,
    isPrivate: Boolean(r.private),
    updatedAt: r.updated_at || new Date().toISOString(),
  }));
}

export async function testGitHubConnection(
  config: GitHubConnectionConfig
): Promise<{
  ok: boolean;
  projectName?: string;
  pathWithNamespace?: string;
  webUrl?: string;
  defaultBranch?: string;
  branches?: string[];
  error?: string;
}> {
  if (!config.repoFullName || !config.accessToken) {
    return {
      ok: false,
      error: "GitHub Repository (owner/repo) dan Access Token / Koneksi OAuth wajib diisi.",
    };
  }

  const cleanRepo = config.repoFullName.replace(/^\/+|\/+$/g, "");
  const apiBase = getGitHubApiBase(config.host);

  try {
    const repoRes = await fetch(`${apiBase}/repos/${cleanRepo}`, {
      headers: buildGitHubHeaders(config.accessToken),
    });
    if (!repoRes.ok) {
      const txt = await repoRes.text();
      return {
        ok: false,
        error: `GitHub API error ${repoRes.status}: ${txt.slice(0, 220)}`,
      };
    }

    const repo = (await repoRes.json()) as {
      name: string;
      full_name: string;
      html_url: string;
      default_branch: string;
    };

    let branches: string[] = [repo.default_branch || "main"];
    try {
      const brRes = await fetch(`${apiBase}/repos/${cleanRepo}/branches?per_page=25`, {
        headers: buildGitHubHeaders(config.accessToken),
      });
      if (brRes.ok) {
        const brData = (await brRes.json()) as Array<{ name: string }>;
        branches = brData.map((b) => b.name);
      }
    } catch {
      // keep default branch
    }

    return {
      ok: true,
      projectName: repo.name,
      pathWithNamespace: repo.full_name,
      webUrl: repo.html_url,
      defaultBranch: repo.default_branch || "main",
      branches,
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Gagal menghubungi GitHub API",
    };
  }
}

export async function commitFilesToGitHub(
  config: GitHubConnectionConfig & {
    branch: string;
    commitMessage: string;
    files: Array<{ path: string; content: string }>;
  }
): Promise<{ commitSha: string; filesCommitted: string[] }> {
  const cleanRepo = config.repoFullName.replace(/^\/+|\/+$/g, "");
  const apiBase = getGitHubApiBase(config.host);
  const headers = {
    ...buildGitHubHeaders(config.accessToken),
    "Content-Type": "application/json",
  };

  let lastSha = "";
  const filesCommitted: string[] = [];

  for (const file of config.files) {
    const cleanPath = file.path.replace(/^\/+/, "");
    const fileUrl = `${apiBase}/repos/${cleanRepo}/contents/${cleanPath}`;

    let existingSha: string | undefined;
    const getRes = await fetch(
      `${fileUrl}?ref=${encodeURIComponent(config.branch)}`,
      { headers: buildGitHubHeaders(config.accessToken) }
    );
    if (getRes.ok) {
      const existing = (await getRes.json()) as { sha?: string };
      existingSha = existing.sha;
    }

    const putRes = await fetch(fileUrl, {
      method: "PUT",
      headers,
      body: JSON.stringify({
        message: config.commitMessage,
        content: Buffer.from(file.content, "utf8").toString("base64"),
        branch: config.branch,
        ...(existingSha ? { sha: existingSha } : {}),
      }),
    });

    if (!putRes.ok) {
      const txt = await putRes.text();
      throw new Error(
        `GitHub commit gagal untuk ${cleanPath} (HTTP ${putRes.status}): ${txt.slice(0, 200)}`
      );
    }

    const putData = (await putRes.json()) as { commit?: { sha?: string } };
    if (putData.commit?.sha) lastSha = putData.commit.sha;
    filesCommitted.push(cleanPath);
  }

  return {
    commitSha: lastSha || "github-committed",
    filesCommitted,
  };
}

export async function triggerGitHubWorkflow(
  config: GitHubConnectionConfig & {
    workflowFile: string;
    branch: string;
    inputs?: Record<string, string>;
  }
): Promise<{ dispatched: boolean; actionsUrl: string }> {
  const cleanRepo = config.repoFullName.replace(/^\/+|\/+$/g, "");
  const apiBase = getGitHubApiBase(config.host);

  const res = await fetch(
    `${apiBase}/repos/${cleanRepo}/actions/workflows/${encodeURIComponent(config.workflowFile)}/dispatches`,
    {
      method: "POST",
      headers: {
        ...buildGitHubHeaders(config.accessToken),
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        ref: config.branch,
        inputs: config.inputs || {},
      }),
    }
  );

  if (!res.ok) {
    const txt = await res.text();
    throw new Error(
      `GitHub Actions dispatch gagal (HTTP ${res.status}): ${txt.slice(0, 220)}`
    );
  }

  const hostBase = (config.host || "https://github.com").replace(/\/+$/, "");
  return {
    dispatched: true,
    actionsUrl: `${hostBase}/${cleanRepo}/actions`,
  };
}
