import crypto from "node:crypto";
import http from "node:http";
import net from "node:net";
import { HOST_ADB_PORT, touchEmulatorActivity } from "./emulatorManager.js";

export const STREAM_UPSTREAM_HOST = "127.0.0.1";
export const STREAM_UPSTREAM_PORT = 18000;
export const STREAM_PROXY_PORT = 18001;
export const ADB_TUNNEL_PATH = "/__shipbrick/adb-tunnel";
export const ADB_UPSTREAM_HOST = "127.0.0.1";
export const ADB_UPSTREAM_PORT = HOST_ADB_PORT;

const WS_GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11";

let proxyServer: http.Server | null = null;

function encodeWsFrame(payload: Buffer, opcode = 0x2): Buffer {
  const len = payload.length;
  let header: Buffer;
  if (len < 126) {
    header = Buffer.alloc(2);
    header[0] = 0x80 | opcode;
    header[1] = len;
  } else if (len < 65536) {
    header = Buffer.alloc(4);
    header[0] = 0x80 | opcode;
    header[1] = 126;
    header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.alloc(10);
    header[0] = 0x80 | opcode;
    header[1] = 127;
    header.writeBigUInt64BE(BigInt(len), 2);
  }
  return Buffer.concat([header, payload]);
}

function handleAdbTunnelUpgrade(
  req: http.IncomingMessage,
  clientSocket: net.Socket,
  head: Buffer
): void {
  const expectedToken = process.env.SHIPBRICK_API_TOKEN?.trim();
  if (expectedToken) {
    const parsedUrl = new URL(req.url || "/", `http://${req.headers.host || "127.0.0.1"}`);
    const queryToken = parsedUrl.searchParams.get("token") || "";
    const authHeader = req.headers.authorization || "";
    const bearer = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
    if (queryToken !== expectedToken && bearer !== expectedToken) {
      clientSocket.write("HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n");
      clientSocket.destroy();
      return;
    }
  }

  const wsKey = req.headers["sec-websocket-key"];
  if (!wsKey || typeof wsKey !== "string") {
    clientSocket.write("HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n");
    clientSocket.destroy();
    return;
  }

  const acceptKey = crypto
    .createHash("sha1")
    .update(`${wsKey}${WS_GUID}`)
    .digest("base64");

  const adbSocket = net.connect(ADB_UPSTREAM_PORT, ADB_UPSTREAM_HOST, () => {
    clientSocket.write(
      [
        "HTTP/1.1 101 Switching Protocols",
        "Upgrade: websocket",
        "Connection: Upgrade",
        `Sec-WebSocket-Accept: ${acceptKey}`,
        "\r\n",
      ].join("\r\n")
    );
    touchEmulatorActivity();
  });

  let wsBuffer = head && head.length > 0 ? Buffer.from(head) : Buffer.alloc(0);

  const drainWsBuffer = () => {
    while (wsBuffer.length >= 2) {
      const firstByte = wsBuffer[0];
      const secondByte = wsBuffer[1];
      const opcode = firstByte & 0x0f;
      const masked = (secondByte & 0x80) !== 0;
      let payloadLen = secondByte & 0x7f;
      let offset = 2;

      if (payloadLen === 126) {
        if (wsBuffer.length < 4) return;
        payloadLen = wsBuffer.readUInt16BE(2);
        offset = 4;
      } else if (payloadLen === 127) {
        if (wsBuffer.length < 10) return;
        payloadLen = Number(wsBuffer.readBigUInt64BE(2));
        offset = 10;
      }

      const maskBytes = masked ? 4 : 0;
      if (wsBuffer.length < offset + maskBytes + payloadLen) return;

      const maskKey = masked ? wsBuffer.subarray(offset, offset + 4) : null;
      offset += maskBytes;
      const payload = Buffer.from(wsBuffer.subarray(offset, offset + payloadLen));
      wsBuffer = wsBuffer.subarray(offset + payloadLen);

      if (maskKey) {
        for (let i = 0; i < payload.length; i++) {
          payload[i] ^= maskKey[i % 4];
        }
      }

      if (opcode === 0x8) {
        // Close frame
        adbSocket.end();
        clientSocket.end();
        return;
      }
      if (opcode === 0x9) {
        // Ping -> Pong
        clientSocket.write(encodeWsFrame(payload, 0x0a));
        continue;
      }
      if (opcode === 0x1 || opcode === 0x2 || opcode === 0x0) {
        touchEmulatorActivity();
        if (!adbSocket.destroyed) {
          adbSocket.write(payload);
        }
      }
    }
  };

  clientSocket.on("data", (chunk: Buffer) => {
    wsBuffer = Buffer.concat([wsBuffer, chunk]);
    drainWsBuffer();
  });

  adbSocket.on("data", (chunk: Buffer) => {
    touchEmulatorActivity();
    if (!clientSocket.destroyed) {
      clientSocket.write(encodeWsFrame(chunk, 0x2));
    }
  });

  adbSocket.on("error", () => {
    if (!clientSocket.destroyed) {
      clientSocket.write("HTTP/1.1 502 Bad Gateway\r\nConnection: close\r\n\r\n");
      clientSocket.destroy();
    }
  });
  adbSocket.on("close", () => {
    if (!clientSocket.destroyed) clientSocket.end();
  });
  clientSocket.on("error", () => adbSocket.destroy());
  clientSocket.on("close", () => adbSocket.destroy());
}

export function startEmulatorStreamProxy(): void {
  if (proxyServer) return;

  const server = http.createServer((clientReq, clientRes) => {
    const headers: http.OutgoingHttpHeaders = {
      ...clientReq.headers,
      host: `${STREAM_UPSTREAM_HOST}:${STREAM_UPSTREAM_PORT}`,
    };
    if (headers.origin) {
      headers.origin = `http://${STREAM_UPSTREAM_HOST}:${STREAM_UPSTREAM_PORT}`;
    }
    if (headers.referer) {
      headers.referer = `http://${STREAM_UPSTREAM_HOST}:${STREAM_UPSTREAM_PORT}/`;
    }

    const upstreamReq = http.request(
      {
        hostname: STREAM_UPSTREAM_HOST,
        port: STREAM_UPSTREAM_PORT,
        path: clientReq.url || "/",
        method: clientReq.method || "GET",
        headers,
      },
      (upstreamRes) => {
        const resHeaders: http.OutgoingHttpHeaders = {};
        for (const [key, val] of Object.entries(upstreamRes.headers)) {
          if (val === undefined) continue;
          const lower = key.toLowerCase();
          // Strip iframe-blocking headers so ShipBrick Web & VS Code Webview can embed ws-scrcpy smoothly
          if (lower === "x-frame-options" || lower === "content-security-policy") {
            continue;
          }
          if (lower === "set-cookie") {
            const list = Array.isArray(val) ? val : [val];
            resHeaders[key] = list.map((c) =>
              c.replace(/SameSite=Strict/gi, "SameSite=Lax")
            );
            continue;
          }
          resHeaders[key] = val;
        }

        clientRes.writeHead(upstreamRes.statusCode || 200, resHeaders);
        upstreamRes.pipe(clientRes);
      }
    );

    upstreamReq.on("error", () => {
      if (!clientRes.headersSent) {
        clientRes.writeHead(502, { "content-type": "text/plain; charset=utf-8" });
      }
      clientRes.end(
        "Stream ws-scrcpy belum aktif. Pastikan Emulator Android sudah menyala."
      );
    });

    clientReq.pipe(upstreamReq);
  });

  // Transparent WebSocket upgrade tunnel for both ADB-over-WS and scrcpy video + touch control
  server.on("upgrade", (req, clientSocket, head) => {
    const reqUrl = req.url || "/";
    if (reqUrl === ADB_TUNNEL_PATH || reqUrl.startsWith(`${ADB_TUNNEL_PATH}?`)) {
      handleAdbTunnelUpgrade(req, clientSocket as net.Socket, head);
      return;
    }

    const upstreamSocket = net.connect(
      STREAM_UPSTREAM_PORT,
      STREAM_UPSTREAM_HOST,
      () => {
        const headerLines: string[] = [
          `${req.method || "GET"} ${reqUrl} HTTP/${req.httpVersion}`,
        ];

        const raw = req.rawHeaders;
        for (let i = 0; i < raw.length; i += 2) {
          const name = raw[i];
          const val = raw[i + 1];
          const lower = name.toLowerCase();
          if (lower === "host") {
            headerLines.push(
              `Host: ${STREAM_UPSTREAM_HOST}:${STREAM_UPSTREAM_PORT}`
            );
          } else if (lower === "origin") {
            headerLines.push(
              `Origin: http://${STREAM_UPSTREAM_HOST}:${STREAM_UPSTREAM_PORT}`
            );
          } else {
            headerLines.push(`${name}: ${val}`);
          }
        }

        upstreamSocket.write(`${headerLines.join("\r\n")}\r\n\r\n`);
        if (head && head.length > 0) {
          upstreamSocket.write(head);
        }

        upstreamSocket.pipe(clientSocket);
        clientSocket.pipe(upstreamSocket);
      }
    );

    upstreamSocket.on("error", () => {
      clientSocket.destroy();
    });
    clientSocket.on("error", () => {
      upstreamSocket.destroy();
    });
  });

  server.on("error", (err) => {
    console.warn("[STREAM PROXY] Warning:", err.message);
  });

  server.listen(STREAM_PROXY_PORT, "127.0.0.1", () => {
    console.log(
      `[SHIPBRICK STREAM PROXY] Iframe-safe ws-scrcpy proxy listening on http://localhost:${STREAM_PROXY_PORT} -> http://${STREAM_UPSTREAM_HOST}:${STREAM_UPSTREAM_PORT} (ADB tunnel: ws://localhost:${STREAM_PROXY_PORT}${ADB_TUNNEL_PATH})`
    );
  });

  proxyServer = server;
}

export function stopEmulatorStreamProxy(): void {
  if (proxyServer) {
    proxyServer.close();
    proxyServer = null;
  }
}
