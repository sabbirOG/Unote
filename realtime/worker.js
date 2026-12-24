/**
 * Live delivery. Each member, and each note being read, has one Durable Object that holds the open
 * connections; it sleeps between messages, so waiting costs nothing. It stores no data: the
 * database stays the record, and browsers reread it whenever they reconnect.
 */
import { DurableObject } from "cloudflare:workers";

// A note's discussion can have many readers at once.
const MAX_SOCKETS = 500;
const USER = /^[0-9a-f-]{36}$/;
const encoder = new TextEncoder();

async function sign(value, secret) {
  const key = await crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const bytes = new Uint8Array(await crypto.subtle.sign("HMAC", key, encoder.encode(value)));
  return [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Compares digests, so the time taken says nothing about the value. */
async function same(a, b, secret) {
  const [x, y] = await Promise.all([sign(a, secret), sign(b, secret)]);
  return x === y;
}

export class Inbox extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    // Keep-alives are answered without waking the object.
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
  }

  async fetch(request) {
    if (request.headers.get("Upgrade") === "websocket") {
      if (this.ctx.getWebSockets().length >= MAX_SOCKETS) return new Response("Too many connections", { status: 429 });
      const [client, server] = Object.values(new WebSocketPair());
      this.ctx.acceptWebSocket(server);
      return new Response(null, { status: 101, webSocket: client });
    }
    const message = await request.text();
    for (const socket of this.ctx.getWebSockets()) {
      try { socket.send(message); } catch { /* closing; it will reread on reconnect */ }
    }
    return new Response(null, { status: 204 });
  }

  webSocketClose(socket) {
    try { socket.close(); } catch { /* already closed */ }
  }
}

export default {
  async fetch(request, env) {
    if (!env.REALTIME_SECRET) return new Response("Not configured", { status: 503 });
    const url = new URL(request.url);
    const inbox = (user) => env.INBOX.get(env.INBOX.idFromName(user));

    // A browser, with a short-lived ticket signed by the site.
    if (url.pathname === "/connect") {
      const [user = "", expires = "", signature = ""] = (url.searchParams.get("ticket") ?? "").split(".");
      const valid = USER.test(user) && Number(expires) > Date.now()
        && (await same(signature, await sign(`${user}.${expires}`, env.REALTIME_SECRET), env.REALTIME_SECRET));
      if (!valid || request.headers.get("Upgrade") !== "websocket") return new Response("Unauthorized", { status: 401 });
      return inbox(user).fetch(request);
    }

    // The site, announcing something for one member.
    if (url.pathname === "/publish" && request.method === "POST") {
      if (!(await same(request.headers.get("Authorization") ?? "", `Bearer ${env.REALTIME_SECRET}`, env.REALTIME_SECRET))) {
        return new Response("Unauthorized", { status: 401 });
      }
      const { user, message } = await request.json();
      if (!USER.test(user)) return new Response("Bad request", { status: 400 });
      return inbox(user).fetch("https://inbox/publish", { method: "POST", body: JSON.stringify(message) });
    }
    return new Response("Not found", { status: 404 });
  },
};
