import http from "node:http";
import net from "node:net";

export const STREAM_UPSTREAM_HOST = "127.0.0.1";
export const STREAM_UPSTREAM_PORT = 18000;
export const STREAM_PROXY_PORT = 18001;

let proxyServer: http.Server | null = null;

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
          // Strip iframe-blocking headers so ShipBrick can embed ws-scrcpy smoothly
          if (lower === "x-frame-options") continue;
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

  // Transparent WebSocket upgrade tunnel for scrcpy video + touch control
  server.on("upgrade", (req, clientSocket, head) => {
    const upstreamSocket = net.connect(
      STREAM_UPSTREAM_PORT,
      STREAM_UPSTREAM_HOST,
      () => {
        const headerLines: string[] = [
          `${req.method || "GET"} ${req.url || "/"} HTTP/${req.httpVersion}`,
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
      `[SHIPBRICK STREAM PROXY] Iframe-safe ws-scrcpy proxy listening on http://localhost:${STREAM_PROXY_PORT} -> http://${STREAM_UPSTREAM_HOST}:${STREAM_UPSTREAM_PORT}`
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
