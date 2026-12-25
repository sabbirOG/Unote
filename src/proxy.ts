import { NextResponse, type NextRequest } from "next/server";

/** Per-request Content Security Policy with a script nonce. */
export function proxy(request: NextRequest) {
  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const dev = process.env.NODE_ENV !== "production";
  // Direct-to-bucket uploads need the storage origin in connect-src.
  const storage = process.env.STORAGE_DRIVER === "s3"
    ? process.env.S3_ENDPOINT ? new URL(process.env.S3_ENDPOINT).origin : "https://*.amazonaws.com"
    : "";
  // Live notifications use a websocket to their own host.
  const live = process.env.REALTIME_URL ? new URL(process.env.REALTIME_URL).origin.replace(/^http/, "ws") : "";
  const csp = [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    `connect-src 'self' https://challenges.cloudflare.com ${storage} ${live}${dev ? " ws:" : ""}`,
    "worker-src 'self' blob:",
    "frame-src 'self' https://challenges.cloudflare.com",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'self'",
  ].join("; ");

  const headers = new Headers(request.headers);
  headers.set("x-nonce", nonce);
  // For layouts, which cannot see the address themselves. Always set, so a visitor cannot supply their own.
  headers.set("x-address", request.nextUrl.pathname + request.nextUrl.search);
  headers.set("content-security-policy", csp);
  const response = NextResponse.next({ request: { headers } });
  response.headers.set("content-security-policy", csp);
  return response;
}

export const config = { matcher: ["/((?!api|_next/static|_next/image|icon.svg).*)"] };
