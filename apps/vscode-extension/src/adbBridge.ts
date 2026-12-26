import { execFile } from "node:child_process";
import crypto from "node:crypto";
import http from "node:http";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import type { ShipBrickConfig } from "./types";

const execFileAsync = promisify(execFile);

function encodeClientWsFrame(payload: Buffer, opcode = 0x2): Buffer {
  const len = payload.length;
  const maskKey = crypto.randomBytes(4);
  let header: Buffer;
  if (len < 126) {
    header = Buffer.alloc(6);
    header[0] = 0x80 | opcode;
    header[1] = 0x80 | len;
    maskKey.copy(header, 2);
  } else if (len < 65536) {
    header = Buffer.alloc(8);
    header[0] = 0x80 | opcode;
    header[1] = 0x80 | 126;
    header.writeUInt16BE(len, 2);
    maskKey.copy(header, 4);
  } else {
    header = Buffer.alloc(14);
    header[0] = 0x80 | opcode;
    header[1] = 0x80 | 127;
    header.writeBigUInt64BE(BigInt(len), 2);
    maskKey.copy(header, 10);
  }

  const masked = Buffer.allocUnsafe(len);
  for (let i = 0; i < len; i++) {
    masked[i] = payload[i] ^ maskKey[i % 4];
  }
  return Buffer.concat([header, masked]);
}

/**
 * Local TCP <-> WebSocket tunnel for mode "tunnel" (/ __shipbrick/adb-tunnel).
 * Zero external dependencies — uses pure Node.js net + http Upgrade.
 */
class AdbWebSocketTunnel {
  private server: net.Server | null = null;
  private activeSockets = new Set<net.Socket>();

  isRunning(): boolean {
    return this.server !== null;
  }

  async start(
    localPort: number,
    wsTunnelUrl: string,
    apiToken: string
  ): Promise<void> {
    if (this.server) return;

    const parsed = new URL(wsTunnelUrl);
    const targetHost = parsed.hostname;
    const targetPort = Number(parsed.port || (parsed.protocol === "wss:" ? 443 : 80));
    const pathWithQuery = `${parsed.pathname}${parsed.search}${
      apiToken
        ? `${parsed.search ? "&" : "?"}token=${encodeURIComponent(apiToken)}`
        : ""
    }`;

    await new Promise<void>((resolve, reject) => {
      const server = net.createServer((localSocket) => {
        this.activeSockets.add(localSocket);
        const wsKey = crypto.randomBytes(16).toString("base64");
        const req = http.request({
          hostname: targetHost,
          port: targetPort,
          path: pathWithQuery,
          method: "GET",
          headers: {
            Connection: "Upgrade",
            Upgrade: "websocket",
            "Sec-WebSocket-Version": "13",
            "Sec-WebSocket-Key": wsKey,
            ...(apiToken ? { Authorization: `Bearer ${apiToken}` } : {}),
          },
        });

        req.on("upgrade", (_res, wsSocket, head) => {
          this.activeSockets.add(wsSocket);
          let wsBuf = head && head.length > 0 ? Buffer.from(head) : Buffer.alloc(0);

          const drainWs = () => {
            while (wsBuf.length >= 2) {
              const opcode = wsBuf[0] & 0x0f;
              const masked = (wsBuf[1] & 0x80) !== 0;
              let payloadLen = wsBuf[1] & 0x7f;
              let offset = 2;

              if (payloadLen === 126) {
                if (wsBuf.length < 4) return;
                payloadLen = wsBuf.readUInt16BE(2);
                offset = 4;
              } else if (payloadLen === 127) {
                if (wsBuf.length < 10) return;
                payloadLen = Number(wsBuf.readBigUInt64BE(2));
                offset = 10;
              }

              const maskBytes = masked ? 4 : 0;
              if (wsBuf.length < offset + maskBytes + payloadLen) return;

              const maskKey = masked ? wsBuf.subarray(offset, offset + 4) : null;
              offset += maskBytes;
              const payload = Buffer.from(wsBuf.subarray(offset, offset + payloadLen));
              wsBuf = wsBuf.subarray(offset + payloadLen);

              if (maskKey) {
                for (let i = 0; i < payload.length; i++) {
                  payload[i] ^= maskKey[i % 4];
                }
              }

              if (opcode === 0x8) {
                localSocket.end();
                wsSocket.end();
                return;
              }
              if (opcode === 0x9) {
                wsSocket.write(encodeClientWsFrame(payload, 0x0a));
                continue;
              }
              if (opcode === 0x1 || opcode === 0x2 || opcode === 0x0) {
                if (!localSocket.destroyed) localSocket.write(payload);
              }
            }
          };

          wsSocket.on("data", (chunk: Buffer) => {
            wsBuf = Buffer.concat([wsBuf, chunk]);
            drainWs();
          });

          localSocket.on("data", (chunk: Buffer) => {
            if (!wsSocket.destroyed) {
              wsSocket.write(encodeClientWsFrame(chunk, 0x2));
            }
          });

          const closeBoth = () => {
            this.activeSockets.delete(localSocket);
            this.activeSockets.delete(wsSocket);
            if (!localSocket.destroyed) localSocket.destroy();
            if (!wsSocket.destroyed) wsSocket.destroy();
          };

          wsSocket.on("error", closeBoth);
          wsSocket.on("close", closeBoth);
          localSocket.on("error", closeBoth);
          localSocket.on("close", closeBoth);
        });

        req.on("error", () => {
          localSocket.destroy();
        });
        req.end();
      });

      server.once("error", reject);
      server.listen(localPort, "127.0.0.1", () => {
        this.server = server;
        resolve();
      });
    });
  }

  stop(): void {
    for (const sock of this.activeSockets) {
      sock.destroy();
    }
    this.activeSockets.clear();
    if (this.server) {
      this.server.close();
      this.server = null;
    }
  }
}

export class AdbBridge {
  private readonly tunnel = new AdbWebSocketTunnel();

  constructor(private readonly getConfig: () => ShipBrickConfig) {}

  isTunnelActive(): boolean {
    return this.tunnel.isRunning();
  }

  async resolveAdbBinary(): Promise<string | null> {
    const cfg = this.getConfig();
    const home = os.homedir();
    const isWin = process.platform === "win32";
    const exe = isWin ? "adb.exe" : "adb";

    const candidates = [
      cfg.adbPath.trim(),
      exe,
      process.env.ANDROID_HOME
        ? path.join(process.env.ANDROID_HOME, "platform-tools", exe)
        : "",
      process.env.ANDROID_SDK_ROOT
        ? path.join(process.env.ANDROID_SDK_ROOT, "platform-tools", exe)
        : "",
      path.join(home, "Library", "Android", "sdk", "platform-tools", exe),
      path.join(home, "Android", "Sdk", "platform-tools", exe),
      "/opt/homebrew/bin/adb",
      "/usr/local/bin/adb",
    ].filter(Boolean);

    for (const candidate of candidates) {
      try {
        await execFileAsync(candidate, ["version"], { timeout: 3500 });
        return candidate;
      } catch {
        // try next candidate
      }
    }
    return null;
  }

  async isDeviceConnected(endpoint: string): Promise<boolean> {
    const adb = await this.resolveAdbBinary();
    if (!adb) return false;
    try {
      const { stdout } = await execFileAsync(adb, ["devices"], { timeout: 4000 });
      return stdout
        .split(/\r?\n/)
        .some((line) => line.startsWith(endpoint) && /\bdevice\b/.test(line));
    } catch {
      return false;
    }
  }

  async connect(
    serverEndpoint: string,
    wsTunnelUrl?: string
  ): Promise<{ endpoint: string; output: string }> {
    const cfg = this.getConfig();
    const isId = cfg.language === "id";
    const adb = await this.resolveAdbBinary();
    if (!adb) {
      throw new Error(
        isId
          ? "Binary 'adb' tidak ditemukan di PATH / ANDROID_HOME. Instal Android platform-tools atau atur setting 'shipbrick.adbPath'."
          : "Could not find 'adb' in PATH or ANDROID_HOME. Install Android platform-tools or set 'shipbrick.adbPath'."
      );
    }

    let targetEndpoint = serverEndpoint || "127.0.0.1:15555";
    if (cfg.connectionMode === "tunnel") {
      const tunnelUrl =
        wsTunnelUrl || "ws://localhost:18001/__shipbrick/adb-tunnel";
      await this.tunnel.start(cfg.localTunnelPort, tunnelUrl, cfg.apiToken);
      targetEndpoint = `127.0.0.1:${cfg.localTunnelPort}`;
    }

    const { stdout, stderr } = await execFileAsync(
      adb,
      ["connect", targetEndpoint],
      { timeout: 10_000 }
    );
    const output = `${stdout}\n${stderr}`.trim();
    if (
      output.toLowerCase().includes("failed") ||
      output.toLowerCase().includes("cannot connect") ||
      output.toLowerCase().includes("refused")
    ) {
      throw new Error(
        isId
          ? `ADB gagal terhubung ke ${targetEndpoint}: ${output}`
          : `ADB failed to connect to ${targetEndpoint}: ${output}`
      );
    }

    return { endpoint: targetEndpoint, output };
  }

  async disconnect(endpoint: string): Promise<string> {
    const isId = this.getConfig().language === "id";
    this.tunnel.stop();
    const adb = await this.resolveAdbBinary();
    if (!adb) {
      return isId
        ? "Tunnel dihentikan (adb lokal tidak ditemukan)."
        : "Tunnel stopped (local adb binary not found).";
    }
    try {
      const { stdout, stderr } = await execFileAsync(
        adb,
        ["disconnect", endpoint],
        { timeout: 5000 }
      );
      return `${stdout}\n${stderr}`.trim() || `Disconnected ${endpoint}`;
    } catch (err) {
      return err instanceof Error ? err.message : "Disconnected";
    }
  }

  dispose(): void {
    this.tunnel.stop();
  }
}
