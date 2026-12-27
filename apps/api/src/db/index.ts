import { Pool } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import * as schema from "./schema.js";

const connectionString =
  process.env.DATABASE_URL ||
  "postgresql://shipbrick:shipbrick_secret@localhost:5432/shipbrick";

export const pool = new Pool({
  connectionString,
  max: 15,
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 10_000,
});

export const db = drizzle(pool, { schema });

/**
 * Ensures PostgreSQL tables and indexes exist on startup so `docker compose up`
 * works out-of-the-box without requiring a separate manual migration command.
 */
export async function initializeDatabase(): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query(`CREATE EXTENSION IF NOT EXISTS "pgcrypto";`);

    await client.query(`
      CREATE TABLE IF NOT EXISTS projects (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        name TEXT NOT NULL,
        slug TEXT NOT NULL UNIQUE,
        description TEXT NOT NULL DEFAULT '',
        project_type TEXT NOT NULL DEFAULT 'flutter',
        flutter_version TEXT NOT NULL DEFAULT '3.29.0',
        flutter_channel TEXT NOT NULL DEFAULT 'stable',
        target_platforms JSONB NOT NULL DEFAULT '["android","ios"]'::jsonb,
        android_package_name TEXT NOT NULL DEFAULT '',
        ios_bundle_id TEXT NOT NULL DEFAULT '',
        apple_team_id TEXT NOT NULL DEFAULT '',
        current_version_name TEXT NOT NULL DEFAULT '1.0.0',
        last_build_number INTEGER NOT NULL DEFAULT 1,
        git_provider TEXT NOT NULL DEFAULT 'gitlab',
        git_connection_id UUID,
        gitlab_host TEXT NOT NULL DEFAULT 'https://gitlab.com',
        gitlab_project_id TEXT NOT NULL DEFAULT '',
        gitlab_repo_url TEXT NOT NULL DEFAULT '',
        gitlab_default_branch TEXT NOT NULL DEFAULT 'main',
        gitlab_access_token_enc TEXT NOT NULL DEFAULT '',
        gitlab_token_hint TEXT NOT NULL DEFAULT '',
        gitlab_runner_tag_android TEXT NOT NULL DEFAULT 'docker',
        gitlab_runner_tag_ios TEXT NOT NULL DEFAULT 'saas-macos-medium-m1',
        gitlab_connected BOOLEAN NOT NULL DEFAULT FALSE,
        gitlab_last_synced_at TIMESTAMPTZ,
        slack_webhook_url TEXT NOT NULL DEFAULT '',
        discord_webhook_url TEXT NOT NULL DEFAULT '',
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS workflows (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        is_default BOOLEAN NOT NULL DEFAULT FALSE,
        trigger_branch TEXT NOT NULL DEFAULT 'main',
        auto_trigger_on_push BOOLEAN NOT NULL DEFAULT FALSE,
        auto_trigger_on_tag BOOLEAN NOT NULL DEFAULT TRUE,
        tag_pattern TEXT NOT NULL DEFAULT 'v*',
        flutter_config JSONB NOT NULL,
        android_config JSONB NOT NULL,
        ios_config JSONB NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS signing_credentials (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
        platform TEXT NOT NULL,
        kind TEXT NOT NULL,
        label TEXT NOT NULL,
        file_name TEXT NOT NULL DEFAULT '',
        encrypted_payload TEXT NOT NULL,
        metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
        fingerprint TEXT NOT NULL,
        is_valid BOOLEAN NOT NULL DEFAULT TRUE,
        validation_note TEXT NOT NULL DEFAULT '',
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS env_variables (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
        key TEXT NOT NULL,
        value_enc TEXT NOT NULL,
        is_secret BOOLEAN NOT NULL DEFAULT TRUE,
        is_dart_define BOOLEAN NOT NULL DEFAULT TRUE,
        scope TEXT NOT NULL DEFAULT 'all',
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS release_sessions (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
        workflow_id UUID REFERENCES workflows(id) ON DELETE SET NULL,
        current_step INTEGER NOT NULL DEFAULT 1,
        status TEXT NOT NULL DEFAULT 'draft',
        wizard_data JSONB NOT NULL,
        pipeline_run_id UUID,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS pipeline_runs (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
        workflow_id UUID REFERENCES workflows(id) ON DELETE SET NULL,
        release_session_id UUID REFERENCES release_sessions(id) ON DELETE SET NULL,
        run_number INTEGER NOT NULL,
        execution_mode TEXT NOT NULL DEFAULT 'simulation',
        status TEXT NOT NULL DEFAULT 'queued',
        branch TEXT NOT NULL,
        flavor TEXT NOT NULL DEFAULT '',
        version_name TEXT NOT NULL,
        build_number INTEGER NOT NULL,
        platforms JSONB NOT NULL,
        android_track TEXT NOT NULL DEFAULT 'internal',
        ios_target TEXT NOT NULL DEFAULT 'testflight_internal',
        gitlab_pipeline_id INTEGER,
        gitlab_pipeline_url TEXT NOT NULL DEFAULT '',
        stages JSONB NOT NULL DEFAULT '[]'::jsonb,
        artifacts JSONB NOT NULL DEFAULT '[]'::jsonb,
        release_notes_id TEXT NOT NULL DEFAULT '',
        release_notes_en TEXT NOT NULL DEFAULT '',
        started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        finished_at TIMESTAMPTZ,
        duration_sec INTEGER NOT NULL DEFAULT 0
      );

      CREATE TABLE IF NOT EXISTS pipeline_logs (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        pipeline_run_id UUID NOT NULL REFERENCES pipeline_runs(id) ON DELETE CASCADE,
        seq INTEGER NOT NULL,
        stage_id TEXT NOT NULL,
        level TEXT NOT NULL DEFAULT 'info',
        message TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS oauth_app_configs (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        provider TEXT NOT NULL UNIQUE,
        host TEXT NOT NULL,
        client_id TEXT NOT NULL DEFAULT '',
        client_secret_enc TEXT NOT NULL DEFAULT '',
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS git_connections (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        provider TEXT NOT NULL,
        host TEXT NOT NULL,
        account_username TEXT NOT NULL,
        account_name TEXT NOT NULL DEFAULT '',
        avatar_url TEXT NOT NULL DEFAULT '',
        access_token_enc TEXT NOT NULL,
        refresh_token_enc TEXT NOT NULL DEFAULT '',
        token_hint TEXT NOT NULL DEFAULT '',
        scopes TEXT NOT NULL DEFAULT '',
        auth_method TEXT NOT NULL DEFAULT 'oauth',
        connected_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      ALTER TABLE projects
        ADD COLUMN IF NOT EXISTS target_platforms JSONB NOT NULL DEFAULT '["android","ios"]'::jsonb;

      ALTER TABLE projects
        ADD COLUMN IF NOT EXISTS project_type TEXT NOT NULL DEFAULT 'flutter';

      ALTER TABLE projects
        ADD COLUMN IF NOT EXISTS git_provider TEXT NOT NULL DEFAULT 'gitlab';

      ALTER TABLE projects
        ADD COLUMN IF NOT EXISTS git_connection_id UUID;

      CREATE INDEX IF NOT EXISTS idx_workflows_project ON workflows(project_id);
      CREATE INDEX IF NOT EXISTS idx_credentials_project ON signing_credentials(project_id);
      CREATE INDEX IF NOT EXISTS idx_env_vars_project ON env_variables(project_id);
      CREATE INDEX IF NOT EXISTS idx_release_sessions_project ON release_sessions(project_id);
      CREATE INDEX IF NOT EXISTS idx_pipeline_runs_project ON pipeline_runs(project_id);
      CREATE INDEX IF NOT EXISTS idx_pipeline_logs_run_seq ON pipeline_logs(pipeline_run_id, seq);
    `);
  } finally {
    client.release();
  }
}

export async function waitForDatabase(maxRetries = 15, delayMs = 2000): Promise<void> {
  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      const client = await pool.connect();
      await client.query("SELECT 1");
      client.release();
      return;
    } catch (err) {
      if (attempt === maxRetries) {
        throw err;
      }
      console.log(
        `[DB] Waiting for PostgreSQL (attempt ${attempt}/${maxRetries})...`
      );
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
}
