import { AsyncLocalStorage } from "node:async_hooks";
import { mkdtempSync, rmSync, utimesSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { and, eq, isNull, like } from "drizzle-orm";
import { migrate as migratePglite } from "drizzle-orm/pglite/migrator";
import { migrate as migratePostgres } from "drizzle-orm/postgres-js/migrator";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { closeDb, db, schema } from "@/db";
import { handleReport, manageUser, moderateNote, saveTaxonomy } from "@/server/actions/admin";
import { changePassword, login, logout, register, resetPassword } from "@/server/actions/auth";
import { addComment, deleteComment, deleteReview, saveReview, vote } from "@/server/actions/community";
import { setFollow } from "@/server/actions/follow";
import { createNote, deleteNote, updateNote } from "@/server/actions/notes";
import { requestPinReset } from "@/server/actions/unote";
import { correctEmail } from "@/server/actions/verify";
import { removeAbandoned, tidy } from "@/server/cleanup";
import { sendMail } from "@/server/mail";
import { notify } from "@/server/notify";
import { recordProblem } from "@/server/problems";
import { dropPush, pushKey, savePush } from "@/server/actions/push";
import { hashPassword, newToken, sha256 } from "@/server/crypto";
import { selectNotebooks } from "@/server/queries";
import { storage } from "@/server/storage";
import { openShare } from "@/app/unote/open";
import { GET as readPage, POST as writePage } from "@/app/api/unote/[slug]/route";
import { GET as getFile } from "@/app/api/notes/[id]/file/route";
import { PUT as putPreview } from "@/app/api/notes/[id]/preview/route";

/** Runs the real server actions. Only the request around them (cookies, address, redirects) is made up. */
type Browser = { ip: string; jar: Map<string, string> };
const request = new AsyncLocalStorage<Browser>();
const later: Promise<unknown>[] = [];
vi.mock("next/headers", () => ({
  cookies: async () => {
    const { jar } = request.getStore()!;
    return { get: (k: string) => (jar.has(k) ? { value: jar.get(k)! } : undefined), set: (k: string, v: string) => void jar.set(k, v), delete: (k: string) => void jar.delete(k) };
  },
  headers: async () => new Headers({ "x-real-ip": request.getStore()!.ip }),
}));
const pushed: Array<{ endpoint: string; text: string }> = [];
let pushAnswer = 201;
vi.mock("web-push", async (original) => {
  return { ...(await original<object>()), generateVAPIDKeys: () => ({ publicKey: "public", privateKey: "private" }), sendNotification: async ({ endpoint }: { endpoint: string }, text: string) => {
    if (pushAnswer !== 201) throw Object.assign(new Error("refused"), { statusCode: pushAnswer });
    pushed.push({ endpoint, text });
  } };
});
const mailError = Object.assign(new Error("too many"), { code: "EENVELOPE", responseCode: 550 });
vi.mock("nodemailer", () => ({ default: { createTransport: () => ({ sendMail: async () => { throw mailError; } }) } }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/server", async (original) => ({ ...(await original<object>()), after: (work: () => unknown) => void later.push(Promise.resolve().then(work)) }));

let people = 0;
const browser = (): Browser => ({ ip: `10.0.${people >> 8}.${people++ & 255}`, jar: new Map() });
/** Where an action went or what it answered. */
async function as<T>(who: Browser, act: () => Promise<T>) {
  try {
    return await request.run(who, act);
  } catch (err) {
    const { digest } = err as { digest?: string };
    if (digest?.startsWith("NEXT_REDIRECT")) return { to: digest.split(";")[2] } as T & { to?: string };
    throw err;
  } finally {
    await Promise.all(later.splice(0));
  }
}
const form = (values: Record<string, string | number>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(values)) f.set(k, String(v));
  return f;
};

async function member(role: "user" | "admin" = "user", verified = true) {
  const me = browser();
  const name = `m${people}_${newToken().replace(/\W/g, "").slice(0, 8).toLowerCase()}`;
  const [user] = await db.insert(schema.users).values({ email: `${name}@unote.test`, passwordHash: "x", role, emailVerifiedAt: verified ? new Date() : null }).returning();
  await db.insert(schema.profiles).values({ userId: user.id, username: name, displayName: name });
  const token = newToken();
  await db.insert(schema.sessions).values({ id: sha256(token), userId: user.id, expiresAt: new Date(Date.now() + 3600_000) });
  me.jar.set("unote_session", token);
  return { ...me, id: user.id, name, email: user.email };
}
let subject = 0;
let category = 0;
async function note(ownerId: string, values: Partial<typeof schema.notes.$inferInsert> = {}) {
  const slug = `note-${newToken().replace(/\W/g, "").toLowerCase()}`;
  const [row] = await db.insert(schema.notes).values({ slug, ownerId, title: "Graph search", description: "Twenty characters of text.", subjectId: subject, categoryId: category, fileKey: `${ownerId}/${crypto.randomUUID()}.txt`, fileName: "g.txt", fileExt: "txt", fileSize: 4, status: "approved", ...values }).returning();
  return row;
}
const reread = async (id: string) => (await db.select().from(schema.notes).where(eq(schema.notes.id, id)))[0];
const noticesOf = (userId: string) => db.select().from(schema.notifications).where(eq(schema.notifications.userId, userId)).orderBy(schema.notifications.id);
const details = { title: "Graph search", description: "Twenty characters of text.", keywords: "", courseCode: "" };

let dir = "";
beforeAll(async () => {
  // TEST_DATABASE_URL points at an empty, throwaway Postgres, where requests really overlap.
  if (process.env.TEST_DATABASE_URL) process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
  else delete process.env.DATABASE_URL;
  dir = mkdtempSync(path.join(tmpdir(), "actions-"));
  process.env.DATA_DIR = dir;
  await (process.env.DATABASE_URL ? migratePostgres : migratePglite)(db as never, { migrationsFolder: "drizzle" });
  [{ id: subject }] = await db.insert(schema.subjects).values({ name: "Algorithms", slug: newToken() }).returning();
  [{ id: category }] = await db.insert(schema.categories).values({ name: "Summary", slug: newToken() }).returning();
}, 60_000);
beforeEach(() => vi.restoreAllMocks());
afterAll(async () => {
  await closeDb();
  rmSync(dir, { recursive: true, force: true });
});

/** Approves what is on the page now, as the review queue does. */
const approve = async (id: string) => moderateNote(null, form({ id, op: "approve", seen: (await reread(id)).updatedAt.toISOString() }));

describe("votes and ratings", () => {
  it("count exactly what was cast, however many arrive at once", async () => {
    const owner = await member();
    const voters = await Promise.all(Array.from({ length: 24 }, () => member()));
    for (let round = 0; round < (process.env.TEST_DATABASE_URL ? 15 : 1); round++) {
      const n = await note(owner.id);
      await Promise.all(voters.flatMap((v, i) => [
        request.run(v, () => vote("note", n.id, i % 3 ? 1 : -1)),
        request.run(v, () => saveReview(null, form({ noteId: n.id, rating: 1 + (i % 5) }))),
      ]));
      const now = await reread(n.id);
      expect([now.likeCount, now.downCount, now.ratingCount, now.ratingSum]).toEqual([16, 8, 24, voters.reduce((sum, _, i) => sum + 1 + (i % 5), 0)]);
    }
    await Promise.all(later.splice(0));
  }, 120_000);

  it("take one vote from a visitor who presses twice at once", async () => {
    const n = await note((await member()).id);
    const visitor = browser();
    await as(visitor, () => vote("note", n.id, 1));
    const other = await note(n.ownerId);
    const both = await as(visitor, () => Promise.all([vote("note", other.id, 1), vote("note", other.id, 1)]));
    expect(both).toEqual([{ ok: true }, { ok: true }]);
    expect((await reread(other.id)).likeCount).toBe(1);
  });

  it("drop a review from the rating when it is deleted", async () => {
    const [owner, reader] = [await member(), await member()];
    const n = await note(owner.id);
    await as(reader, () => saveReview(null, form({ noteId: n.id, rating: 4 })));
    const [review] = await db.select().from(schema.reviews).where(eq(schema.reviews.noteId, n.id));
    await as(reader, () => deleteReview(null, form({ id: review.id })));
    expect(await reread(n.id)).toMatchObject({ ratingCount: 0, ratingSum: 0 });
  });
});

describe("news", () => {
  it("of an upload reaches followers once, though they clear it and it is reviewed again", async () => {
    const [admin, owner, fan] = [await member("admin"), await member(), await member()];
    await as(fan, () => setFollow(owner.name, true));
    const n = await note(owner.id, { status: "pending" });
    await Promise.all([1, 2].map(() => request.run(admin, () => approve(n.id))));
    await Promise.all(later.splice(0));
    expect((await noticesOf(fan.id)).filter((x) => x.kind === "upload")).toHaveLength(1);
    expect((await noticesOf(owner.id)).filter((x) => x.kind === "approved")).toHaveLength(1);

    await db.delete(schema.notifications).where(eq(schema.notifications.userId, fan.id));
    await as(owner, () => updateNote(null, form({ ...details, id: n.id, subjectId: subject, categoryId: category })));
    expect((await reread(n.id)).status).toBe("pending");
    await as(admin, () => approve(n.id));
    expect(await noticesOf(fan.id)).toHaveLength(0);
  });

  it("of being named is not repeated when the title changes", async () => {
    const [admin, owner, friend] = [await member("admin"), await member(), await member()];
    const n = await note(owner.id, { status: "pending", people: [{ name: friend.name, userId: friend.id }] });
    await as(admin, () => approve(n.id));
    await db.update(schema.notes).set({ title: "Another title", status: "pending" }).where(eq(schema.notes.id, n.id));
    await as(admin, () => approve(n.id));
    expect((await noticesOf(friend.id)).filter((x) => x.kind === "mention")).toHaveLength(1);
  });

  it("of a comment reaches everyone who joined", async () => {
    const [owner, a, b] = [await member(), await member(), await member()];
    const n = await note(owner.id);
    for (const who of [a, b]) await as(who, () => addComment(null, form({ noteId: n.id, body: "Thanks" })));
    expect((await noticesOf(a.id)).map((x) => x.kind)).toEqual(["comment"]);
    expect((await noticesOf(owner.id)).map((x) => x.kind)).toEqual(["comment", "comment"]);
  });

  it("of a review reaches the uploader once, not after each edit", async () => {
    const [owner, reader] = [await member(), await member()];
    const n = await note(owner.id);
    for (const rating of [1, 5]) await as(reader, () => saveReview(null, form({ noteId: n.id, rating })));
    expect((await noticesOf(owner.id)).map((x) => [x.kind, x.message, x.link])).toEqual([["comment", `${reader.name} reviewed “Graph search” and gave it 1 star.`, `/notes/${n.slug}#reviews`]]);
  });

  it("of a removal reaches the owner and the admin log, wherever the administrator pressed Delete", async () => {
    const [admin, owner] = [await member("admin"), await member()];
    const [theirs, own] = [await note(owner.id), await note(owner.id)];
    await as(admin, () => deleteNote(null, form({ id: theirs.id })));
    await as(owner, () => deleteNote(null, form({ id: own.id })));
    expect((await noticesOf(owner.id)).map((x) => x.message)).toEqual(["Your upload “Graph search” was removed by a moderator."]);
    expect(await db.select().from(schema.adminActivities).where(eq(schema.adminActivities.adminId, admin.id))).toHaveLength(1);
  });

  it("of a report being handled is sent once, by whoever got there first", async () => {
    const [one, two, owner, reader] = [await member("admin"), await member("admin"), await member(), await member()];
    const n = await note(owner.id);
    const [report] = await db.insert(schema.reports).values({ reporterId: reader.id, noteId: n.id, reason: "spam" }).returning();
    const answers = await Promise.all([request.run(one, () => handleReport(null, form({ id: report.id, op: "unpublish" }))), request.run(two, () => handleReport(null, form({ id: report.id, op: "dismiss" })))]);
    expect(answers.filter((x) => x?.ok)).toHaveLength(1);
    expect(await noticesOf(reader.id)).toHaveLength(1);
  });
});

describe("resources", () => {
  const upload = async (who: { id: string }, text = "Plain words.") => {
    const fileKey = `${who.id}/${crypto.randomUUID()}.txt`;
    await storage().put(fileKey, Buffer.from(text), "text/plain");
    return { ...details, fileKey, fileName: "a.txt", rights: "on", subjectId: subject, categoryId: category };
  };

  it("keep the reason of a rejection when an administrator corrects the text", async () => {
    const [admin, owner] = [await member("admin"), await member()];
    const n = await note(owner.id, { status: "rejected", rejectionReason: "Scanned upside down" });
    await as(admin, () => updateNote(null, form({ ...details, id: n.id, subjectId: subject, categoryId: category })));
    expect(await reread(n.id)).toMatchObject({ status: "rejected", rejectionReason: "Scanned upside down" });
  });

  it("are published even if the temporary copy cannot be removed", async () => {
    const owner = await member();
    const values = await upload(owner);
    vi.spyOn(storage(), "remove").mockRejectedValue(new Error("storage is down"));
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await as(owner, () => createNote(null, form(values)))).toHaveProperty("to");
    expect(await db.select().from(schema.notes).where(eq(schema.notes.ownerId, owner.id))).toHaveLength(1);
  });

  it("answer kindly when the chosen category was removed meanwhile, and keep the file", async () => {
    const owner = await member();
    const values = await upload(owner);
    expect(await as(owner, () => createNote(null, form({ ...values, categoryId: 2_000_000 })))).toHaveProperty("error");
    expect(await storage().size(values.fileKey)).toBeGreaterThan(0);
  });

  it("answer kindly when storage is down, and keep the file", async () => {
    const owner = await member();
    const values = await upload(owner);
    vi.spyOn(storage(), "size").mockRejectedValue(new Error("storage is down"));
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await as(owner, () => createNote(null, form(values)))).toMatchObject({ error: expect.stringContaining("try again") });
  });
});

it("a password link sent to one address does not confirm another", async () => {
  const me = await member("user", false);
  const token = newToken();
  const link = () => db.insert(schema.passwordResets).values({ tokenHash: sha256(token), userId: me.id, email: me.email, expiresAt: new Date(Date.now() + 60_000) });
  const use = () => as(browser(), () => resetPassword(null, form({ token, password: "Another-pass-1" })));
  await link();
  await as(me, () => correctEmail(null, form({ email: `victim-${me.name}@unote.test` })));
  expect(await use()).toHaveProperty("error");
  // Nor one that was being made at that very moment.
  await link();
  expect(await use()).toHaveProperty("error");
  expect(await db.select().from(schema.users).where(and(eq(schema.users.id, me.id), isNull(schema.users.emailVerifiedAt)))).toHaveLength(1);
});

it("the notebook list carries only first pages, with the right count", async () => {
  const me = await member();
  const line = (y: number) => ({ k: "s" as const, marker: false, color: "#000000", size: 2, pts: [y, y, 1] });
  await db.insert(schema.notebooks).values({ ownerId: me.id, title: "Ink", pages: [[line(1)], [line(2)], [line(3)]] });
  const [book] = (await selectNotebooks()).filter((b) => b.title === "Ink");
  expect(book.pages).toHaveLength(3);
  expect(book.pages[0]).toEqual([line(1)]);
  expect(JSON.stringify(book)).not.toContain("2,2,1");
});


it("a password link still works for the address it was sent to", async () => {
  const me = await member("user", false);
  const token = newToken();
  await db.insert(schema.passwordResets).values({ tokenHash: sha256(token), userId: me.id, email: me.email, expiresAt: new Date(Date.now() + 60_000) });
  expect(await as(browser(), () => resetPassword(null, form({ token, password: "Another-pass-1" })))).toHaveProperty("to");
  expect((await db.select().from(schema.users).where(eq(schema.users.id, me.id)))[0].emailVerifiedAt).not.toBeNull();
});

it("live connections are closed whenever sessions end", async () => {
  Object.assign(process.env, { REALTIME_URL: "http://live.test", REALTIME_SECRET: "x" });
  const closed: string[] = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (_, init) => {
    const { user, message } = JSON.parse(String(init!.body));
    if (message.type === "close") closed.push(user);
    return new Response(null, { status: 204 });
  });
  try {
    const [admin, a, b, c, d] = [await member("admin"), await member(), await member(), await member(), await member()];
    await as(a, () => logout());
    await db.update(schema.users).set({ passwordHash: await hashPassword("Right-pass-1") }).where(eq(schema.users.id, b.id));
    expect(await as(b, () => changePassword(null, form({ current: "Right-pass-1", password: "Another-pass-1" })))).toHaveProperty("ok");
    await db.insert(schema.passwordResets).values({ tokenHash: sha256("reset-token-c"), userId: c.id, email: c.email, expiresAt: new Date(Date.now() + 60_000) });
    await as(browser(), () => resetPassword(null, form({ token: "reset-token-c", password: "Another-pass-1" })));
    await as(admin, () => manageUser(null, form({ id: d.id, op: "suspend" })));
    expect(closed).toEqual([a.id, b.id, c.id, d.id]);
  } finally {
    delete process.env.REALTIME_URL;
  }
});

it("wrong passwords from strangers do not lock a member out, and guessing still ends", async () => {
  const me = await member();
  await db.update(schema.users).set({ passwordHash: await hashPassword("Right-pass-1") }).where(eq(schema.users.id, me.id));
  const attempt = (from: Browser, password: string) => as(from, () => login(null, form({ email: me.email, password })));
  const home = browser();
  expect(await attempt(home, "Right-pass-1")).toHaveProperty("to");
  const stranger = browser();
  for (let i = 0; i < 8; i++) expect(await attempt(stranger, "wrong")).toMatchObject({ error: "Incorrect email or password." });
  expect(await attempt(stranger, "Right-pass-1")).toMatchObject({ error: expect.stringContaining("Too many") });
  expect(await attempt(browser(), "Right-pass-1")).toHaveProperty("to");
  // Many networks together reach the wider limit. Where the member has logged in before still works.
  await db.update(schema.rateLimits).set({ count: 50 }).where(eq(schema.rateLimits.key, `login:${me.email}`));
  expect(await attempt(browser(), "Right-pass-1")).toMatchObject({ error: expect.stringContaining("Too many") });
  expect(await attempt(home, "Right-pass-1")).toHaveProperty("to");
}, 60_000);

it("a moderator approves only the text they saw", async () => {
  const [admin, owner] = [await member("admin"), await member()];
  const n = await note(owner.id, { status: "pending" });
  const seen = n.updatedAt.toISOString();
  await as(owner, () => updateNote(null, form({ ...details, title: "Buy essays here", id: n.id, subjectId: subject, categoryId: category })));
  expect(await as(admin, () => moderateNote(null, form({ id: n.id, op: "approve", seen })))).toMatchObject({ error: expect.stringContaining("changed since") });
  expect((await reread(n.id)).status).toBe("pending");
  expect(await as(admin, () => approve(n.id))).toHaveProperty("ok");
});

describe("files", () => {
  const params = (id: string) => ({ params: Promise.resolve({ id }) });
  it("download under the type that was checked, even when stored under another name", async () => {
    const [owner, reader] = [await member(), await member()];
    const n = await note(owner.id, { fileName: "Lecture 4 summary.hta" });
    await storage().put(n.fileKey, Buffer.from("text"), "text/plain");
    const get = (method: string) => as(reader, () => getFile(new Request(`http://n/api/notes/${n.id}/file?download=1`, { method }), params(n.id)));
    expect((await get("GET")).headers.get("content-disposition")).toContain('filename="Lecture 4 summary.txt"');
    expect((await reread(n.id)).downloadCount).toBe(1);
    await get("HEAD");
    expect((await reread(n.id)).downloadCount).toBe(1);
  });
  it("say so when storage does not answer, and count nothing", async () => {
    const [owner, reader] = [await member(), await member()];
    const n = await note(owner.id);
    vi.spyOn(storage(), "size").mockRejectedValue(new Error("storage is down"));
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect((await as(reader, () => getFile(new Request(`http://n/api/notes/${n.id}/file?download=1`), params(n.id)))).status).toBe(503);
    expect((await reread(n.id)).downloadCount).toBe(0);
  });
  it("take a first-page picture from the uploader until the note is public, then only from an administrator", async () => {
    const [admin, owner] = [await member("admin"), await member()];
    const n = await note(owner.id, { fileExt: "pdf", status: "pending" });
    const put = (who: Browser) => as(who, () => putPreview(new Request("http://n/x", { method: "PUT", headers: { origin: "http://n", host: "n" }, body: new Uint8Array([0xff, 0xd8, 0xff]) }), params(n.id))).then((r) => r.status);
    expect(await put(owner)).toBe(204);
    // The moderator sees that picture, so it may not change between looking and approving.
    expect(await put(owner)).toBe(409);
    await as(admin, () => approve(n.id));
    expect([await put(owner), await put(admin)]).toEqual([403, 204]);
  });
});

it("a line break counts once towards the limit of a text", async () => {
  const [owner, reader] = [await member(), await member()];
  const n = await note(owner.id);
  const post = (body: string) => as(reader, () => addComment(null, form({ noteId: n.id, body })));
  expect(await post(`${"a".repeat(899)}${"\r\n".repeat(100)}b`)).toHaveProperty("ok");
  expect((await db.select().from(schema.comments).where(eq(schema.comments.noteId, n.id)))[0].body).toHaveLength(1000);
  expect(await post("a".repeat(1001))).toMatchObject({ fields: { body: "Use at most 1000 characters" } });
});

it("entries in any script can be added and edited, and keep their address", async () => {
  const admin = await member("admin");
  const save = (values: Record<string, string | number>) => as(admin, () => saveTaxonomy(null, form(values)));
  const mark = newToken().replace(/\W/g, "").slice(0, 6);
  const find = async (name: string) => (await db.select().from(schema.subjects).where(eq(schema.subjects.name, name)))[0];
  expect(await save({ kind: "subject", name: `বাংলা ${mark}` })).toHaveProperty("ok");
  const bangla = await find(`বাংলা ${mark}`);
  expect(await save({ kind: "subject", id: bangla.id, name: `বাংলা সাহিত্য ${mark}` })).toHaveProperty("ok");
  expect((await find(`বাংলা সাহিত্য ${mark}`)).slug).toBe(bangla.slug);
  for (const name of [`Go ${mark}`, `Go++ ${mark}`]) expect(await save({ kind: "subject", name })).toHaveProperty("ok");
  expect(await save({ kind: "subject", name: `go ${mark}` })).toHaveProperty("error");
  // A course without a university is still only one course.
  const course = { kind: "course", title: "Compilers", code: mark };
  expect(await save(course)).toHaveProperty("ok");
  expect(await save(course)).toHaveProperty("error");
});

describe("Unote", () => {
  it("keeps the ends of a name, and still finds pages made when they were dropped", async () => {
    const who = browser();
    const name = `n${newToken().replace(/\W/g, "").slice(0, 8).toLowerCase()}`;
    const open = (typed: string, pin = "482915") => as(who, () => openShare(null, form({ name: typed, pin })));
    await as(who, () => openShare(null, form({ name, pin: "482915" })));
    expect(await open(`${name}_`)).toMatchObject({ to: `/unote/${name}` });
    const other = `${name}x_`;
    expect(await open(other)).toMatchObject({ to: `/unote/${other}` });
  });
  const params = (slug: string) => ({ params: Promise.resolve({ slug }) });
  const write = (who: Browser, slug: string, base = 0) => as(who, () => writePage(new Request("http://n/x", { method: "POST", headers: { origin: "http://n", host: "n" }, body: JSON.stringify({ content: "text", base, writer: { id: "abcdefgh12", caret: 0 } }) }), params(slug)));
  const secret = () => `copy--${newToken().replace(/[^a-z0-9]/g, "").padEnd(16, "0").slice(0, 16)}`;
  it("limits new pages from one network, not writing in those that exist", async () => {
    const who = browser();
    const slug = secret();
    expect((await write(who, slug)).status).toBe(200);
    await db.update(schema.rateLimits).set({ count: 300 }).where(eq(schema.rateLimits.key, `unote-new-day:${who.ip}`));
    expect((await write(who, secret())).status).toBe(429);
    expect(await (await write(who, slug, 1)).json()).toMatchObject({ status: "saved" });
  });
  it("does not hold a request for a page nobody made, or too many at once", async () => {
    const who = browser();
    const wait = (slug: string, signal?: AbortSignal) => as(who, () => readPage(new Request("http://n/x?rev=0", { signal }), params(slug)));
    const started = Date.now();
    expect((await wait("nobody-made-this")).status).toBe(204);
    expect(Date.now() - started).toBeLessThan(6000);
    const answers = await Promise.all(Array.from({ length: 90 }, () => wait("nobody-made-this")));
    expect(answers.filter((r) => r.status === 429)).toHaveLength(10);
    expect((await wait("nobody-made-this")).status).toBe(204);
  }, 30_000);
  it("answers a PIN reset before sending the email", async () => {
    const me = await member();
    await db.insert(schema.pads).values({ slug: me.name, pin: "x", userId: me.id });
    const waiting = () => db.select().from(schema.pinResets).where(eq(schema.pinResets.slug, me.name));
    vi.spyOn(console, "log").mockImplementation(() => {});
    const answer = await request.run(browser(), () => requestPinReset(null, form({ page: me.name, email: me.email })));
    expect(answer).toHaveProperty("ok");
    expect(later.length).toBeGreaterThan(0);
    await Promise.all(later.splice(0));
    expect(await waiting()).toHaveLength(1);
  });
});

it("the nightly cleanup removes what ran out and nothing else", async () => {
  const me = await member();
  const [past, future] = [new Date(Date.now() - 1000), new Date(Date.now() + 60_000)];
  for (const [i, expiresAt] of [past, future].entries()) {
    await db.insert(schema.sessions).values({ id: `s${i}${me.id}`, userId: me.id, expiresAt });
    await db.insert(schema.rateLimits).values({ key: `tidy${i}`, count: 1, resetAt: expiresAt });
    await db.insert(schema.pinResets).values({ tokenHash: `p${i}${me.id}`, slug: "x", userId: me.id, expiresAt });
    await db.insert(schema.notifications).values({ userId: me.id, message: `n${i}`, link: "/", createdAt: i ? new Date() : new Date(Date.now() - 91 * 86_400_000) });
  }
  await tidy();
  expect((await db.select().from(schema.sessions).where(eq(schema.sessions.userId, me.id)))).toHaveLength(2);
  expect((await db.select().from(schema.rateLimits).where(like(schema.rateLimits.key, "tidy%"))).map((r) => r.key)).toEqual(["tidy1"]);
  expect((await db.select().from(schema.pinResets).where(eq(schema.pinResets.userId, me.id))).map((r) => r.tokenHash)).toEqual([`p1${me.id}`]);
  expect((await noticesOf(me.id)).map((x) => x.message)).toEqual(["n1"]);
});

it("lets a class of 60 sign up and log in from one network, but not without end", async () => {
  const { ip } = browser();
  const pupil = (i: number) => ({ email: `pupil${i}@unote.test`, password: "Study-group-42" });
  const join = (i: number) => as({ ip, jar: new Map() }, () => register(null, form({ ...pupil(i), displayName: `Pupil ${i}`, username: `pupil_${i}`, universityId: "none", terms: "on" })));
  const enter = (i: number) => as({ ip, jar: new Map() }, () => login(null, form(pupil(i))));
  const all = Array.from({ length: 60 }, (_, i) => i);
  for (const act of [join, enter]) expect((await Promise.all(all.map(act))).filter((r) => !(r as { to?: string }).to)).toEqual([]);
  for (const [key, count, act] of [["register", 100, join], ["register-day", 250, join], ["login", 200, enter]] as const) {
    await db.update(schema.rateLimits).set({ count }).where(eq(schema.rateLimits.key, `${key}:${ip}`));
    expect(await act(61)).toMatchObject({ error: expect.stringContaining("Too many") });
    await db.update(schema.rateLimits).set({ count: 0 }).where(eq(schema.rateLimits.key, `${key}:${ip}`));
  }
}, 60_000);

describe("notifications with the site closed", () => {
  const device = (name: string) => ({ endpoint: `https://fcm.googleapis.com/fcm/send/${name}`, keys: { p256dh: "B".repeat(87), auth: "a".repeat(22) } });
  const tell = (id: string) => as(browser(), () => notify(id, "News", "/notes"));
  beforeEach(() => { pushed.length = 0; pushAnswer = 201; });

  it("reach only the devices of whoever is signed in there", async () => {
    const [me, other] = [await member(), await member()];
    expect(await as(me, () => pushKey())).toBe("public");
    expect(await as(browser(), () => pushKey())).toBeNull();
    expect(await as(me, () => savePush(device(me.name)))).toBe(true);
    await tell(other.id);
    expect(pushed).toEqual([]);
    await tell(me.id);
    expect(pushed.map((p) => [p.endpoint, JSON.parse(p.text).message])).toEqual([[device(me.name).endpoint, "News"]]);
    // Someone else signs in on the same browser: it is theirs now.
    expect(await as(other, () => savePush(device(me.name)))).toBe(true);
    await tell(me.id);
    expect(pushed).toHaveLength(1);
    await as(other, () => logout());
    await tell(other.id);
    expect(pushed).toHaveLength(1);
  });
  it("are sent only to the browser makers' services", async () => {
    const me = await member();
    for (const endpoint of ["http://fcm.googleapis.com/x", "https://localhost/x", "https://169.254.169.254/x", "https://fcm.googleapis.com.evil.test/x", "https://fcm.googleapis.com:8443/x", "https://me@fcm.googleapis.com/x"]) {
      expect(await as(me, () => savePush({ ...device("x"), endpoint })), endpoint).toBe(false);
    }
    for (const endpoint of ["https://updates.push.services.mozilla.com/wpush/v2/x", "https://web.push.apple.com/x", "https://sg2p.notify.windows.com/w/?token=x"]) {
      expect(await as(me, () => savePush({ ...device("x"), endpoint })), endpoint).toBe(true);
    }
  });
  it("stop on other devices after a new password, and where the browser says so", async () => {
    const me = await member();
    const away = { ...browser(), jar: new Map([["unote_session", "elsewhere"]]) };
    await db.insert(schema.sessions).values({ id: sha256("elsewhere"), userId: me.id, expiresAt: new Date(Date.now() + 60_000) });
    await as(me, () => savePush(device(`${me.name}-here`)));
    await as(away, () => savePush(device(`${me.name}-away`)));
    await db.update(schema.users).set({ passwordHash: await hashPassword("Right-pass-1") }).where(eq(schema.users.id, me.id));
    pushed.length = 0;
    expect(await as(me, () => changePassword(null, form({ current: "Right-pass-1", password: "Another-pass-1" })))).toHaveProperty("ok");
    expect(pushed.map((p) => p.endpoint)).toEqual([device(`${me.name}-here`).endpoint]);
    pushAnswer = 410;
    await tell(me.id);
    pushAnswer = 201;
    await tell(me.id);
    expect(pushed).toHaveLength(1);
    await as(me, () => savePush(device(me.name)));
    await as(me, () => dropPush(device(me.name).endpoint));
    await tell(me.id);
    expect(pushed).toHaveLength(1);
  });
});

it("a stranger on the same network cannot lock a member out on their own device, and guessing there still ends", async () => {
  const me = await member();
  await db.update(schema.users).set({ passwordHash: await hashPassword("Right-pass-1") }).where(eq(schema.users.id, me.id));
  const mine: Browser = { ip: me.ip, jar: new Map() };
  const enter = (who: Browser, password: string) => as(who, () => login(null, form({ email: me.email, password })));
  expect(await enter(mine, "Right-pass-1")).toHaveProperty("to");
  const stranger: Browser = { ip: me.ip, jar: new Map() };
  for (let i = 0; i < 8; i++) await enter(stranger, "Wrong-pass-1");
  expect(await enter(stranger, "Right-pass-1")).toMatchObject({ error: expect.stringContaining("Too many") });
  expect(await enter(mine, "Right-pass-1")).toHaveProperty("to");
  for (let i = 0; i < 8; i++) await enter(mine, "Wrong-pass-1");
  expect(await enter(mine, "Right-pass-1")).toMatchObject({ error: expect.stringContaining("Too many") });
});

it("files nobody published are removed after a day, and nothing else", async () => {
  const me = await member();
  const keys = [0, 1, 2].map(() => `${me.id}/${crypto.randomUUID()}.txt`);
  const [old, fresh, published] = [`incoming/${keys[0]}`, `incoming/${keys[1]}`, keys[2]];
  for (const key of [old, fresh, published]) await storage().put(key, Buffer.from("text"), "text/plain");
  const past = new Date(Date.now() - 25 * 3_600_000);
  for (const key of [old, published]) utimesSync(path.join(process.env.DATA_DIR!, "uploads", ...key.split("/")), past, past);
  await removeAbandoned();
  expect(await Promise.all([old, fresh, published].map((key) => storage().size(key)))).toEqual([null, 4, 4]);
});

it("administrators hear of problems, without anyone's details, and members of a removed comment", async () => {
  const [admin, writer] = [await member("admin"), await member()];
  for (let i = 0; i < 2; i++) await recordProblem("GET /x", new Error("Failed query: select 1\nparams: secret@unote.test"));
  const list = await db.select().from(schema.problems).where(eq(schema.problems.place, "GET /x"));
  expect(list.map((p) => [p.message, p.count])).toEqual([["Failed query: select 1", 2]]);

  // Gmail refuses: said once, not for every member who waits.
  vi.spyOn(console, "error").mockImplementation(() => {});
  const { MAIL_OUTBOX_FILE } = process.env;
  Object.assign(process.env, { GMAIL_USER: "x", GMAIL_APP_PASSWORD: "x" });
  delete process.env.MAIL_OUTBOX_FILE;
  for (let i = 0; i < 3; i++) await as(browser(), () => sendMail("a@unote.test", "Hi", { intro: "", button: "", url: "", outro: "" }));
  delete process.env.GMAIL_USER;
  if (MAIL_OUTBOX_FILE) process.env.MAIL_OUTBOX_FILE = MAIL_OUTBOX_FILE;
  expect((await noticesOf(admin.id)).filter((n) => n.message.startsWith("Emails are not being sent"))).toHaveLength(1);

  const n = await note(admin.id);
  await as(writer, () => addComment(null, form({ noteId: n.id, body: "Buy essays here" })));
  const [comment] = await db.select().from(schema.comments).where(eq(schema.comments.noteId, n.id));
  await as(admin, () => deleteComment(null, form({ id: comment.id })));
  expect((await noticesOf(writer.id)).map((x) => x.message)).toEqual(["Your comment on “Graph search” was removed by a moderator."]);
});

it("Unote text from one network has a daily limit that typing never meets", async () => {
  const who = browser();
  const slug = `long--${"a1b2c3d4e5f6g7h8"}`;
  const write = (length: number, base: number) => as(who, () => writePage(new Request("http://n/x", { method: "POST", headers: { origin: "http://n", host: "n" }, body: JSON.stringify({ content: "x".repeat(length), base, writer: { id: "abcdefgh12", caret: 0 } }) }), { params: Promise.resolve({ slug }) }));
  expect((await write(50_000, 0)).status).toBe(200);
  const key = `unote-grow:${who.ip}`;
  expect((await db.select().from(schema.rateLimits).where(eq(schema.rateLimits.key, key)))[0].count).toBe(50_000);
  expect((await write(50_010, 1)).status).toBe(200);
  expect((await db.select().from(schema.rateLimits).where(eq(schema.rateLimits.key, key)))[0].count).toBe(50_010);
  await db.update(schema.rateLimits).set({ count: 15 * 1024 * 1024 }).where(eq(schema.rateLimits.key, key));
  expect((await write(60_000, 2)).status).toBe(429);
  expect((await write(40_000, 2)).status).toBe(200);
});
