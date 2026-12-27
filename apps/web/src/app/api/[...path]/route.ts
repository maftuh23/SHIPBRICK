import { NextRequest } from "next/server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function getUpstreamBaseUrl(): string {
  return (
    process.env.API_INTERNAL_URL ||
    process.env.NEXT_PUBLIC_API_URL ||
    "http://127.0.0.1:4000"
  ).replace(/\/+$/, "");
}

async function proxyRequest(
  req: NextRequest,
  context: { params: Promise<{ path: string[] }> }
): Promise<Response> {
  const { path } = await context.params;
  const search = req.nextUrl.search || "";
  const targetUrl = `${getUpstreamBaseUrl()}/api/${path.join("/")}${search}`;

  const headers = new Headers();
  const contentType = req.headers.get("content-type");
  if (contentType) headers.set("content-type", contentType);
  const accept = req.headers.get("accept");
  if (accept) headers.set("accept", accept);
  const gitlabToken = req.headers.get("x-gitlab-token");
  if (gitlabToken) headers.set("x-gitlab-token", gitlabToken);

  const hostHeader = req.headers.get("host");
  if (hostHeader) headers.set("x-forwarded-host", hostHeader);
  headers.set(
    "x-forwarded-proto",
    req.nextUrl.protocol.replace(":", "") || "http"
  );

  const method = req.method.toUpperCase();
  const hasBody = !["GET", "HEAD"].includes(method);

  try {
    const upstreamRes = await fetch(targetUrl, {
      method,
      headers,
      body: hasBody ? await req.arrayBuffer() : undefined,
      cache: "no-store",
      redirect: "manual",
    });

    const resHeaders = new Headers();
    const resContentType = upstreamRes.headers.get("content-type");
    if (resContentType) resHeaders.set("content-type", resContentType);
    const location = upstreamRes.headers.get("location");
    if (location) resHeaders.set("location", location);

    if (resContentType?.includes("text/event-stream")) {
      resHeaders.set("cache-control", "no-cache, no-transform");
      resHeaders.set("connection", "keep-alive");
      resHeaders.set("x-accel-buffering", "no");
    }

    return new Response(upstreamRes.body, {
      status: upstreamRes.status,
      statusText: upstreamRes.statusText,
      headers: resHeaders,
    });
  } catch (err) {
    return Response.json(
      {
        error: "Tidak dapat terhubung ke Hono API backend.",
        detail: err instanceof Error ? err.message : "Upstream unavailable",
      },
      { status: 502 }
    );
  }
}

export const GET = proxyRequest;
export const POST = proxyRequest;
export const PUT = proxyRequest;
export const PATCH = proxyRequest;
export const DELETE = proxyRequest;
export const OPTIONS = proxyRequest;
