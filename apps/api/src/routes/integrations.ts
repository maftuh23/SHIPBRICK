import crypto from "node:crypto";
import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import { z } from "zod";
import { desc, eq } from "drizzle-orm";
import { db } from "../db/index.js";
import {
  gitConnections,
  oauthAppConfigs,
  type GitProviderKind,
} from "../db/schema.js";
import { decryptSecret, encryptSecret, maskSecret } from "../lib/crypto.js";
import {
  fetchGitHubUser,
  listGitHubRepos,
  type GitRepoItem,
} from "../lib/github.js";

export const integrationsRouter = new Hono();

interface PendingOAuthState {
  provider: GitProviderKind;
  host: string;
  returnTo: string;
  expiresAt: number;
}

const pendingOAuthStates = new Map<string, PendingOAuthState>();

function cleanExpiredStates() {
  const now = Date.now();
  for (const [k, v] of pendingOAuthStates.entries()) {
    if (v.expiresAt < now) pendingOAuthStates.delete(k);
  }
}

function getPublicBaseUrl(reqUrl: string, forwardedHost?: string, forwardedProto?: string): string {
  const configured =
    process.env.PUBLIC_APP_URL || process.env.PUBLIC_WEBHOOK_BASE_URL;
  if (configured?.trim()) {
    return configured.trim().replace(/\/+$/, "");
  }
  if (forwardedHost) {
    return `${forwardedProto || "http"}://${forwardedHost}`.replace(/\/+$/, "");
  }
  try {
    const u = new URL(reqUrl);
    return `${u.protocol}//${u.host}`.replace(/\/+$/, "");
  } catch {
    return "http://localhost:3000";
  }
}

async function resolveOAuthCredentials(provider: GitProviderKind): Promise<{
  host: string;
  clientId: string;
  clientSecret: string;
  source: "database" | "env" | "unconfigured";
}> {
  const [dbCfg] = await db
    .select()
    .from(oauthAppConfigs)
    .where(eq(oauthAppConfigs.provider, provider));

  const defaultHost =
    provider === "github" ? "https://github.com" : "https://gitlab.com";

  if (dbCfg && dbCfg.clientId && dbCfg.clientSecretEnc) {
    return {
      host: dbCfg.host || defaultHost,
      clientId: dbCfg.clientId,
      clientSecret: decryptSecret(dbCfg.clientSecretEnc),
      source: "database",
    };
  }

  const envClientId =
    provider === "github"
      ? process.env.GITHUB_CLIENT_ID || ""
      : process.env.GITLAB_CLIENT_ID || "";
  const envClientSecret =
    provider === "github"
      ? process.env.GITHUB_CLIENT_SECRET || ""
      : process.env.GITLAB_CLIENT_SECRET || "";
  const envHost =
    provider === "github"
      ? process.env.GITHUB_HOST || defaultHost
      : process.env.GITLAB_HOST || defaultHost;

  if (envClientId && envClientSecret) {
    return {
      host: envHost.replace(/\/+$/, ""),
      clientId: envClientId,
      clientSecret: envClientSecret,
      source: "env",
    };
  }

  return {
    host: dbCfg?.host || defaultHost,
    clientId: dbCfg?.clientId || "",
    clientSecret: "",
    source: "unconfigured",
  };
}

async function fetchGitLabUser(
  host: string,
  accessToken: string,
  authMethod: "oauth" | "pat"
): Promise<{ username: string; name: string; avatarUrl: string }> {
  const cleanHost = host.replace(/\/+$/, "");
  const headers: Record<string, string> =
    authMethod === "oauth"
      ? { Authorization: `Bearer ${accessToken}` }
      : { "PRIVATE-TOKEN": accessToken };

  const res = await fetch(`${cleanHost}/api/v4/user`, { headers });
  if (!res.ok) {
    const txt = await res.text();
    throw new Error(
      `GitLab auth gagal (HTTP ${res.status}): ${txt.slice(0, 180)}`
    );
  }
  const data = (await res.json()) as {
    username: string;
    name?: string;
    avatar_url?: string;
  };
  return {
    username: data.username,
    name: data.name || data.username,
    avatarUrl: data.avatar_url || "",
  };
}

async function listGitLabRepos(
  host: string,
  accessToken: string,
  authMethod: "oauth" | "pat"
): Promise<GitRepoItem[]> {
  const cleanHost = host.replace(/\/+$/, "");
  const headers: Record<string, string> =
    authMethod === "oauth"
      ? { Authorization: `Bearer ${accessToken}` }
      : { "PRIVATE-TOKEN": accessToken };

  const res = await fetch(
    `${cleanHost}/api/v4/projects?membership=true&simple=true&order_by=last_activity_at&per_page=100`,
    { headers }
  );
  if (!res.ok) {
    const txt = await res.text();
    throw new Error(
      `Gagal memuat repositori GitLab (HTTP ${res.status}): ${txt.slice(0, 180)}`
    );
  }
  const repos = (await res.json()) as Array<{
    id: number;
    name: string;
    path_with_namespace: string;
    default_branch?: string;
    web_url: string;
    visibility?: string;
    last_activity_at?: string;
  }>;

  return repos.map((r) => ({
    id: String(r.id),
    provider: "gitlab" as const,
    name: r.name,
    fullName: r.path_with_namespace,
    defaultBranch: r.default_branch || "main",
    webUrl: r.web_url,
    isPrivate: r.visibility !== "public",
    updatedAt: r.last_activity_at || new Date().toISOString(),
  }));
}

function sanitizeConnection(row: typeof gitConnections.$inferSelect) {
  return {
    id: row.id,
    provider: row.provider,
    host: row.host,
    accountUsername: row.accountUsername,
    accountName: row.accountName,
    avatarUrl: row.avatarUrl,
    tokenHint: row.tokenHint,
    scopes: row.scopes,
    authMethod: row.authMethod,
    connectedAt: row.connectedAt,
    updatedAt: row.updatedAt,
  };
}

async function upsertGitConnection(input: {
  provider: GitProviderKind;
  host: string;
  accountUsername: string;
  accountName: string;
  avatarUrl: string;
  accessToken: string;
  refreshToken?: string;
  scopes: string;
  authMethod: "oauth" | "pat";
}) {
  const existing = await db
    .select()
    .from(gitConnections)
    .where(eq(gitConnections.provider, input.provider));

  const match = existing.find(
    (c) =>
      c.accountUsername.toLowerCase() === input.accountUsername.toLowerCase() &&
      c.host.replace(/\/+$/, "") === input.host.replace(/\/+$/, "")
  );

  if (match) {
    const [updated] = await db
      .update(gitConnections)
      .set({
        accountName: input.accountName,
        avatarUrl: input.avatarUrl,
        accessTokenEnc: encryptSecret(input.accessToken),
        refreshTokenEnc: input.refreshToken
          ? encryptSecret(input.refreshToken)
          : match.refreshTokenEnc,
        tokenHint: maskSecret(input.accessToken),
        scopes: input.scopes,
        authMethod: input.authMethod,
        updatedAt: new Date(),
      })
      .where(eq(gitConnections.id, match.id))
      .returning();
    return updated;
  }

  const [created] = await db
    .insert(gitConnections)
    .values({
      provider: input.provider,
      host: input.host.replace(/\/+$/, ""),
      accountUsername: input.accountUsername,
      accountName: input.accountName,
      avatarUrl: input.avatarUrl,
      accessTokenEnc: encryptSecret(input.accessToken),
      refreshTokenEnc: input.refreshToken
        ? encryptSecret(input.refreshToken)
        : "",
      tokenHint: maskSecret(input.accessToken),
      scopes: input.scopes,
      authMethod: input.authMethod,
    })
    .returning();
  return created;
}

// GET /api/integrations — list connected plugins & OAuth readiness
integrationsRouter.get("/", async (c) => {
  const baseUrl = getPublicBaseUrl(
    c.req.url,
    c.req.header("x-forwarded-host"),
    c.req.header("x-forwarded-proto")
  );
  const [connections, ghCfg, glCfg] = await Promise.all([
    db.select().from(gitConnections).orderBy(desc(gitConnections.updatedAt)),
    resolveOAuthCredentials("github"),
    resolveOAuthCredentials("gitlab"),
  ]);

  return c.json({
    connections: connections.map(sanitizeConnection),
    oauthApps: {
      github: {
        provider: "github" as const,
        host: ghCfg.host,
        configured: ghCfg.source !== "unconfigured",
        source: ghCfg.source,
        clientIdPreview: ghCfg.clientId
          ? `${ghCfg.clientId.slice(0, 8)}…`
          : "",
        callbackUrl: `${baseUrl}/api/integrations/github/callback`,
        createAppUrl: "https://github.com/settings/applications/new",
      },
      gitlab: {
        provider: "gitlab" as const,
        host: glCfg.host,
        configured: glCfg.source !== "unconfigured",
        source: glCfg.source,
        clientIdPreview: glCfg.clientId
          ? `${glCfg.clientId.slice(0, 8)}…`
          : "",
        callbackUrl: `${baseUrl}/api/integrations/gitlab/callback`,
        createAppUrl: `${glCfg.host.replace(/\/+$/, "")}/-/user_settings/applications`,
      },
    },
  });
});

// POST /api/integrations/:provider/oauth-config — save OAuth App Client ID & Secret in DB
const oauthConfigSchema = z.object({
  host: z.string().url().optional(),
  clientId: z.string().min(4, "Client ID tidak valid"),
  clientSecret: z.string().min(6, "Client Secret tidak valid"),
});

integrationsRouter.post(
  "/:provider/oauth-config",
  zValidator("json", oauthConfigSchema),
  async (c) => {
    const provider = c.req.param("provider");
    if (provider !== "github" && provider !== "gitlab") {
      return c.json({ error: "Provider harus 'github' atau 'gitlab'" }, 400);
    }

    const body = c.req.valid("json");
    const host = (
      body.host ||
      (provider === "github" ? "https://github.com" : "https://gitlab.com")
    ).replace(/\/+$/, "");

    const [existing] = await db
      .select()
      .from(oauthAppConfigs)
      .where(eq(oauthAppConfigs.provider, provider));

    if (existing) {
      await db
        .update(oauthAppConfigs)
        .set({
          host,
          clientId: body.clientId.trim(),
          clientSecretEnc: encryptSecret(body.clientSecret.trim()),
          updatedAt: new Date(),
        })
        .where(eq(oauthAppConfigs.id, existing.id));
    } else {
      await db.insert(oauthAppConfigs).values({
        provider,
        host,
        clientId: body.clientId.trim(),
        clientSecretEnc: encryptSecret(body.clientSecret.trim()),
      });
    }

    return c.json({ ok: true, provider, host });
  }
);

// GET /api/integrations/:provider/oauth/start — redirects browser to GitHub / GitLab OAuth consent
integrationsRouter.get("/:provider/oauth/start", async (c) => {
  cleanExpiredStates();
  const provider = c.req.param("provider");
  if (provider !== "github" && provider !== "gitlab") {
    return c.json({ error: "Provider tidak didukung" }, 400);
  }

  const cfg = await resolveOAuthCredentials(provider);
  const baseUrl = getPublicBaseUrl(
    c.req.url,
    c.req.header("x-forwarded-host"),
    c.req.header("x-forwarded-proto")
  );
  const returnTo = c.req.query("returnTo") || "/integrations";

  if (cfg.source === "unconfigured") {
    return c.redirect(
      `${baseUrl}/integrations?oauthError=${encodeURIComponent(
        `OAuth App ${provider === "github" ? "GitHub" : "GitLab"} belum dikonfigurasi. Isi Client ID & Client Secret di halaman Git Plugins terlebih dahulu.`
      )}&setup=${provider}`,
      302
    );
  }

  const stateToken = crypto.randomBytes(24).toString("hex");
  pendingOAuthStates.set(stateToken, {
    provider,
    host: cfg.host,
    returnTo,
    expiresAt: Date.now() + 10 * 60 * 1000,
  });

  const redirectUri = `${baseUrl}/api/integrations/${provider}/callback`;

  if (provider === "github") {
    const authUrl = new URL(`${cfg.host}/login/oauth/authorize`);
    authUrl.searchParams.set("client_id", cfg.clientId);
    authUrl.searchParams.set("redirect_uri", redirectUri);
    authUrl.searchParams.set("scope", "repo workflow read:user");
    authUrl.searchParams.set("state", stateToken);
    return c.redirect(authUrl.toString(), 302);
  }

  const authUrl = new URL(`${cfg.host}/oauth/authorize`);
  authUrl.searchParams.set("client_id", cfg.clientId);
  authUrl.searchParams.set("redirect_uri", redirectUri);
  authUrl.searchParams.set("response_type", "code");
  authUrl.searchParams.set("scope", "api read_user write_repository");
  authUrl.searchParams.set("state", stateToken);
  return c.redirect(authUrl.toString(), 302);
});

// GET /api/integrations/:provider/callback — handles OAuth callback & stores encrypted token
integrationsRouter.get("/:provider/callback", async (c) => {
  cleanExpiredStates();
  const provider = c.req.param("provider");
  const baseUrl = getPublicBaseUrl(
    c.req.url,
    c.req.header("x-forwarded-host"),
    c.req.header("x-forwarded-proto")
  );

  if (provider !== "github" && provider !== "gitlab") {
    return c.redirect(`${baseUrl}/integrations?oauthError=invalid_provider`, 302);
  }

  const errParam = c.req.query("error_description") || c.req.query("error");
  if (errParam) {
    return c.redirect(
      `${baseUrl}/integrations?oauthError=${encodeURIComponent(errParam)}`,
      302
    );
  }

  const code = c.req.query("code");
  const stateToken = c.req.query("state");
  if (!code || !stateToken) {
    return c.redirect(
      `${baseUrl}/integrations?oauthError=${encodeURIComponent("Kode OAuth tidak ditemukan.")}`,
      302
    );
  }

  const pending = pendingOAuthStates.get(stateToken);
  pendingOAuthStates.delete(stateToken);
  if (!pending || pending.provider !== provider) {
    return c.redirect(
      `${baseUrl}/integrations?oauthError=${encodeURIComponent("Sesi OAuth kedaluwarsa atau state tidak cocok. Silakan coba lagi.")}`,
      302
    );
  }

  const cfg = await resolveOAuthCredentials(provider);
  const redirectUri = `${baseUrl}/api/integrations/${provider}/callback`;

  try {
    if (provider === "github") {
      const tokenRes = await fetch(`${cfg.host}/login/oauth/access_token`, {
        method: "POST",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          client_id: cfg.clientId,
          client_secret: cfg.clientSecret,
          code,
          redirect_uri: redirectUri,
        }),
      });
      const tokenData = (await tokenRes.json()) as {
        access_token?: string;
        scope?: string;
        error?: string;
        error_description?: string;
      };
      if (!tokenData.access_token) {
        throw new Error(
          tokenData.error_description ||
            tokenData.error ||
            "Gagal menukar kode OAuth GitHub."
        );
      }

      const profile = await fetchGitHubUser(tokenData.access_token, cfg.host);
      await upsertGitConnection({
        provider: "github",
        host: cfg.host,
        accountUsername: profile.username,
        accountName: profile.name,
        avatarUrl: profile.avatarUrl,
        accessToken: tokenData.access_token,
        scopes: tokenData.scope || "repo workflow read:user",
        authMethod: "oauth",
      });

      const targetPath = pending.returnTo.startsWith("/")
        ? pending.returnTo
        : "/integrations";
      return c.redirect(
        `${baseUrl}${targetPath}?connected=github&user=${encodeURIComponent(profile.username)}`,
        302
      );
    }

    // GitLab OAuth token exchange
    const tokenRes = await fetch(`${cfg.host}/oauth/token`, {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        client_id: cfg.clientId,
        client_secret: cfg.clientSecret,
        code,
        grant_type: "authorization_code",
        redirect_uri: redirectUri,
      }),
    });
    const tokenData = (await tokenRes.json()) as {
      access_token?: string;
      refresh_token?: string;
      scope?: string;
      error?: string;
      error_description?: string;
    };
    if (!tokenData.access_token) {
      throw new Error(
        tokenData.error_description ||
          tokenData.error ||
          "Gagal menukar kode OAuth GitLab."
      );
    }

    const profile = await fetchGitLabUser(
      cfg.host,
      tokenData.access_token,
      "oauth"
    );
    await upsertGitConnection({
      provider: "gitlab",
      host: cfg.host,
      accountUsername: profile.username,
      accountName: profile.name,
      avatarUrl: profile.avatarUrl,
      accessToken: tokenData.access_token,
      refreshToken: tokenData.refresh_token,
      scopes: tokenData.scope || "api read_user write_repository",
      authMethod: "oauth",
    });

    const targetPath = pending.returnTo.startsWith("/")
      ? pending.returnTo
      : "/integrations";
    return c.redirect(
      `${baseUrl}${targetPath}?connected=gitlab&user=${encodeURIComponent(profile.username)}`,
      302
    );
  } catch (err) {
    const msg =
      err instanceof Error ? err.message : "OAuth callback gagal diproses.";
    return c.redirect(
      `${baseUrl}/integrations?oauthError=${encodeURIComponent(msg)}`,
      302
    );
  }
});

// POST /api/integrations/:provider/connect-token — fallback quick connect using PAT (saved as reusable plugin)
const connectTokenSchema = z.object({
  host: z.string().url().optional(),
  accessToken: z.string().min(6, "Access Token tidak valid"),
});

integrationsRouter.post(
  "/:provider/connect-token",
  zValidator("json", connectTokenSchema),
  async (c) => {
    const provider = c.req.param("provider");
    if (provider !== "github" && provider !== "gitlab") {
      return c.json({ error: "Provider harus 'github' atau 'gitlab'" }, 400);
    }

    const body = c.req.valid("json");
    const host = (
      body.host ||
      (provider === "github" ? "https://github.com" : "https://gitlab.com")
    ).replace(/\/+$/, "");

    try {
      if (provider === "github") {
        const profile = await fetchGitHubUser(body.accessToken.trim(), host);
        const saved = await upsertGitConnection({
          provider: "github",
          host,
          accountUsername: profile.username,
          accountName: profile.name,
          avatarUrl: profile.avatarUrl,
          accessToken: body.accessToken.trim(),
          scopes: "repo workflow",
          authMethod: "pat",
        });
        return c.json({ connection: sanitizeConnection(saved) }, 201);
      }

      const profile = await fetchGitLabUser(host, body.accessToken.trim(), "pat");
      const saved = await upsertGitConnection({
        provider: "gitlab",
        host,
        accountUsername: profile.username,
        accountName: profile.name,
        avatarUrl: profile.avatarUrl,
        accessToken: body.accessToken.trim(),
        scopes: "api write_repository",
        authMethod: "pat",
      });
      return c.json({ connection: sanitizeConnection(saved) }, 201);
    } catch (err) {
      return c.json(
        {
          error:
            err instanceof Error
              ? err.message
              : "Gagal memverifikasi akun Git.",
        },
        400
      );
    }
  }
);

// GET /api/integrations/:connectionId/repos — fetch repos from connected GitHub / GitLab plugin
integrationsRouter.get("/:connectionId/repos", async (c) => {
  const connectionId = c.req.param("connectionId");
  const [conn] = await db
    .select()
    .from(gitConnections)
    .where(eq(gitConnections.id, connectionId));
  if (!conn) {
    return c.json({ error: "Koneksi Git plugin tidak ditemukan." }, 404);
  }

  try {
    const token = decryptSecret(conn.accessTokenEnc);
    const repos =
      conn.provider === "github"
        ? await listGitHubRepos(token, conn.host)
        : await listGitLabRepos(
            conn.host,
            token,
            conn.authMethod === "oauth" ? "oauth" : "pat"
          );
    return c.json({ repos });
  } catch (err) {
    return c.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Gagal mengambil daftar repositori.",
      },
      400
    );
  }
});

// DELETE /api/integrations/:connectionId — disconnect GitHub / GitLab plugin account
integrationsRouter.delete("/:connectionId", async (c) => {
  const connectionId = c.req.param("connectionId");
  const [deleted] = await db
    .delete(gitConnections)
    .where(eq(gitConnections.id, connectionId))
    .returning();
  if (!deleted) {
    return c.json({ error: "Koneksi tidak ditemukan." }, 404);
  }
  return c.json({ deleted: true, id: connectionId });
});
