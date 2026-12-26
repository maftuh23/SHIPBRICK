import fs from "node:fs/promises";
import path from "node:path";
import type {
  EmulatorStatus,
  HealthResponse,
  ShipBrickConfig,
} from "./types";

export class ShipBrickClient {
  constructor(private readonly getConfig: () => ShipBrickConfig) {}

  private getBaseUrl(): string {
    return this.getConfig().apiUrl.replace(/\/+$/, "");
  }

  private buildHeaders(extra?: Record<string, string>): Record<string, string> {
    const token = this.getConfig().apiToken.trim();
    return {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(extra || {}),
    };
  }

  private async requestJson<T>(
    endpoint: string,
    init?: RequestInit,
    timeoutMs = 8000
  ): Promise<T> {
    const url = `${this.getBaseUrl()}${endpoint}`;
    const res = await fetch(url, {
      ...init,
      headers: {
        "Content-Type": "application/json",
        ...this.buildHeaders(
          init?.headers as Record<string, string> | undefined
        ),
      },
      signal: AbortSignal.timeout(timeoutMs),
    });

    const data = (await res.json().catch(() => ({}))) as T & {
      error?: string;
    };
    if (!res.ok) {
      throw new Error(data.error || `SHIPBRICK API HTTP ${res.status}`);
    }
    return data;
  }

  /**
   * Verifies that the SHIPBRICK server is active and PostgreSQL is reachable.
   */
  async checkHealth(): Promise<{
    online: boolean;
    health: HealthResponse | null;
    error: string | null;
  }> {
    const isId = this.getConfig().language === "id";
    try {
      const health = await this.requestJson<HealthResponse>(
        "/api/health",
        { method: "GET" },
        4000
      );
      if (health.status === "ok") {
        return { online: true, health, error: null };
      }
      return {
        online: false,
        health,
        error: isId
          ? `Server SHIPBRICK merespons status: ${health.status}`
          : `SHIPBRICK server responded with status: ${health.status}`,
      };
    } catch (err) {
      const base = this.getBaseUrl();
      const reason =
        err instanceof Error
          ? err.message
          : isId
            ? "Tidak dapat menjangkau server"
            : "Unable to reach server";
      return {
        online: false,
        health: null,
        error: isId
          ? `Server SHIPBRICK (${base}) belum aktif atau tidak dapat dihubungi (${reason}).`
          : `SHIPBRICK server (${base}) is offline or unreachable (${reason}).`,
      };
    }
  }

  async getEmulatorStatus(): Promise<EmulatorStatus> {
    const res = await this.requestJson<{ emulator: EmulatorStatus }>(
      "/api/emulator/status",
      { method: "GET" },
      10_000
    );
    return res.emulator;
  }

  async startEmulator(): Promise<{
    started: boolean;
    message: string;
    emulator: EmulatorStatus;
  }> {
    return this.requestJson(
      "/api/emulator/start",
      { method: "POST" },
      15_000
    );
  }

  async stopEmulator(): Promise<{ ok: boolean; emulator: EmulatorStatus }> {
    return this.requestJson(
      "/api/emulator/stop",
      { method: "POST" },
      30_000
    );
  }

  async resetEmulator(): Promise<{
    ok: boolean;
    vmDiskActualMb: number;
    emulator: EmulatorStatus;
  }> {
    return this.requestJson(
      "/api/emulator/reset",
      { method: "POST" },
      60_000
    );
  }

  async sendHeartbeat(): Promise<void> {
    await this.requestJson(
      "/api/emulator/heartbeat",
      {
        method: "POST",
        body: JSON.stringify({ source: "vscode" }),
      },
      5000
    );
  }

  async installApk(filePath: string): Promise<{
    ok: boolean;
    output?: string;
    emulator?: EmulatorStatus;
  }> {
    const isId = this.getConfig().language === "id";
    const fileBytes = await fs.readFile(filePath);
    const fileName = path.basename(filePath);
    const formData = new FormData();
    formData.append(
      "file",
      new Blob([fileBytes], { type: "application/vnd.android.package-archive" }),
      fileName
    );

    const url = `${this.getBaseUrl()}/api/emulator/install-apk`;
    const res = await fetch(url, {
      method: "POST",
      headers: this.buildHeaders(),
      body: formData,
      signal: AbortSignal.timeout(180_000),
    });

    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      output?: string;
      emulator?: EmulatorStatus;
      error?: string;
    };
    if (!res.ok) {
      throw new Error(
        data.error ||
          (isId
            ? `Gagal menginstal APK (HTTP ${res.status})`
            : `Failed to install APK (HTTP ${res.status})`)
      );
    }
    return {
      ok: Boolean(data.ok),
      output: data.output,
      emulator: data.emulator,
    };
  }
}
