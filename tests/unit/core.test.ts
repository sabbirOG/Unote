import { passedBotCheck, turnstileSiteKey } from "../../src/server/turnstile";
import { cleanName, isPrivate, pageName, privateSlug, shortName } from "../../src/lib/unote";
import { matchUniversities } from "../../src/lib/match";
import { universities } from "../../scripts/universities";
import { smartEdit } from "../../src/components/notebook/code-keys";
import { highlight, LANGUAGES, type Language } from "../../src/lib/code";
import { layoutCode, PAGE_W } from "../../src/lib/notebook";
import { jpegPdf } from "../../src/lib/jpeg-pdf";
import { mergeText, moveCaret } from "../../src/lib/merge";
import { PDFDocument } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { downloadName, safeNext, slugify } from "@/lib/utils";
import { hashPassword, verifyPassword } from "@/server/crypto";
import { inspectFile } from "@/server/files";
import { sameOrigin } from "@/server/http";
import { canView } from "@/server/queries";
import { storage } from "@/server/storage";

describe("redirect safety", () => {
  it("keeps local paths", () => expect(safeNext("/notes/abc?x=1")).toBe("/notes/abc?x=1"));
  it.each(["https://evil.example", "//evil.example", "/\\evil.example", "javascript:alert(1)", "/\t/evil", "/.//evil.example", "/%2e//evil.example", "/x/..//evil.example", "", null])(
    "rejects %s", (value) => expect(safeNext(value)).toBe("/dashboard"));
});

it.each([
  ["graphs.pdf", "pdf", "graphs.pdf"], ["Lecture 4.hta", "txt", "Lecture 4.txt"], ["আমার নোট ১.pdf", "pdf", "আমার নোট ১.pdf"],
  ["a\u202efdp.exe", "pdf", "afdp.pdf"], ['a/b\\c"\r\n.txt', "txt", "a_b_c_.txt"], [".bat", "txt", "note.txt"], ["run.bat. ", "md", "run.bat.md"],
])("names the download of %j safely", (name, ext, expected) => expect(downloadName(name, ext)).toBe(expected));

it("signs the size of an upload, so the bucket refuses any other", async () => {
  Object.assign(process.env, { STORAGE_DRIVER: "s3", S3_BUCKET: "b", S3_ENDPOINT: "https://bucket.example", S3_ACCESS_KEY_ID: "test", S3_SECRET_ACCESS_KEY: "test" });
  const id = "00000000-0000-0000-0000-000000000000";
  const url = new URL(await storage().uploadUrl(`${id}/${id}.pdf`, "application/pdf", 1234));
  expect(url.searchParams.get("X-Amz-SignedHeaders")).toBe("content-length;host");
});

it("makes URL-safe slugs", () => {
  expect(slugify("  CSE 2215: Trées & Heaps!! ")).toBe("cse-2215-trees-heaps");
  expect(slugify("!!!")).toBe("");
});

it("hashes and verifies passwords", async () => {
  const hash = await hashPassword("Correct-horse-1");
  expect(hash).not.toContain("Correct-horse-1");
  expect(await verifyPassword("Correct-horse-1", hash)).toBe(true);
  expect(await verifyPassword("wrong", hash)).toBe(false);
  expect(await verifyPassword("x", "garbage")).toBe(false);
});

describe("file inspection", () => {
  it("refuses junk and cut-off files without crashing", async () => {
    const pdf = await PDFDocument.create();
    for (let i = 0; i < 5; i++) pdf.addPage();
    for (const useObjectStreams of [true, false]) {
      const whole = Buffer.from(await pdf.save({ useObjectStreams }));
      expect(await inspectFile(whole, "pdf")).toEqual({ ok: true, pageCount: 5 });
      expect((await inspectFile(whole.subarray(0, whole.length / 2), "pdf")).ok).toBe(false);
    }
    expect((await inspectFile(Buffer.from("%PDF-1.4 junk"), "pdf")).ok).toBe(false);
    // Made for the web and cut short: the line near its start points nowhere.
    expect((await inspectFile(Buffer.from("%PDF-1.4\n1 0 obj\n<</Linearized 1>>\nendobj\nstartxref\r\n0\r\n%%EOF\n2 0 obj\n<<"), "pdf")).ok).toBe(false);
    for (const size of [1, 3, 4]) expect((await inspectFile(Buffer.alloc(size, "PK"), "docx")).ok).toBe(false);
  });
  it("accepts a PDF that ends properly though its pages cannot be counted", async () => {
    expect(await inspectFile(Buffer.from("%PDF-1.4\n1 0 obj\n<</Type/Catalog>>\nendobj\ntrailer\n<</Root 1 0 R>>\nstartxref\n9\n%%EOF"), "pdf")).toEqual({ ok: true, pageCount: null });
  });
  it("accepts a real PDF and counts pages", async () => {
    const pdf = await PDFDocument.create();
    pdf.addPage();
    pdf.addPage();
    expect(await inspectFile(Buffer.from(await pdf.save()), "pdf")).toEqual({ ok: true, pageCount: 2 });
  });
  it.each([
    ["pdf", Buffer.from("<html><script>alert(1)</script>")],
    ["docx", Buffer.from("PK\u0003\u0004 not really a document")],
    ["txt", Buffer.from([0x4d, 0x5a, 0x00, 0x01])],
    ["txt", Buffer.from([0xff, 0xfe, 0xfd])],
    ["exe", Buffer.from("MZ")],
    ["pdf", Buffer.alloc(0)],
  ])("rejects a disguised .%s", async (ext, data) => expect((await inspectFile(data, ext)).ok).toBe(false));
});

it("hides unpublished notes from strangers", () => {
  const note = { status: "pending", ownerId: "a" };
  expect(canView(note, null)).toBe(false);
  expect(canView(note, { id: "b", role: "user" })).toBe(false);
  expect(canView(note, { id: "a", role: "user" })).toBe(true);
  expect(canView(note, { id: "b", role: "admin" })).toBe(true);
});

it("compares request origins", () => {
  const request = (origin?: string) => new Request("http://localhost/api", { headers: { host: "localhost", ...(origin ? { origin } : {}) } });
  expect(sameOrigin(request("http://localhost"))).toBe(true);
  expect(sameOrigin(request("http://evil.example"))).toBe(false);
  expect(sameOrigin(request())).toBe(false);
});

describe("Unote merging", () => {
  it("keeps both people's typing", () => {
    expect(mergeText("abc", "abcX", "abcY")).toEqual({ text: "abcYX", clean: true });
    const base = "First line\nSecond line\nThird line";
    const merged = mergeText(base, base.replace("First", "1st"), base.replace("Third", "3rd"));
    expect(merged).toEqual({ text: "1st line\nSecond line\n3rd line", clean: true });
  });
  it("reports edits whose surroundings are gone", () => {
    const base = "The exam is on Tuesday in room 204, bring your student card.";
    expect(mergeText(base, base.replace("204", "310"), "Cancelled.").clean).toBe(false);
  });
  it("keeps the caret on the same words when text arrives above it", () => {
    expect(moveCaret("world", "hello world", 5)).toBe(11);
  });
});

describe("Notebook PDF", () => {
  it("writes one A4 page per image", async () => {
    const image = { data: new Uint8Array([0xff, 0xd8, 0xff, 0xd9]), width: 10, height: 14 };
    const pdf = await PDFDocument.load(jpegPdf([image, image, image]));
    expect(pdf.getPageCount()).toBe(3);
    expect(Math.round(pdf.getPage(0).getWidth())).toBe(595);
  });
});

describe("Notebook code blocks", () => {
  const sample = '#include <stdio.h>\n/* open\ncomment */ int main() { // go\n\tprintf("hi // not a comment"); return 0x1F; }\n# note\n\'\'\'doc\'\'\' <b class="x">';
  it("never changes the code it colours", () => {
    for (const lang of Object.keys(LANGUAGES) as Language[]) expect(highlight(sample, lang).map((t) => t.text).join("")).toBe(sample);
  });
  it("tells keywords, strings and comments apart", () => {
    const token = (code: string, lang: Language, text: string) => highlight(code, lang).find((t) => t.text === text)?.token;
    expect(token('int a = 5; // five', "c", "int")).toBe("keyword");
    expect(token('int a = 5; // five', "c", "// five")).toBe("comment");
    expect(token('x = 7 // 2  # half', "python", "# half")).toBe("comment");
    expect(token('puts("a // b");', "c", '"a // b"')).toBe("string");
    expect(token("SELECT name FROM t", "sql", "SELECT")).toBe("keyword");
  });
  it("numbers each line once, however often it wraps", () => {
    const box = layoutCode({ x: 700, y: 0, size: 20, lang: "text", text: `${"a".repeat(60)}\n\nb` });
    expect(box.lines.map((l) => l.number).filter(Boolean)).toEqual([1, 2, 3]);
    expect(box.lines.length).toBeGreaterThan(3);
  });
  it("types like an editor", () => {
    // "|" marks the caret.
    const press = (state: string, key: string, language: Language = "c", shift = false) => {
      const at = state.indexOf("|");
      const text = state.replace("|", "");
      const e = smartEdit(key, shift, text, at, at, language);
      if (!e) return null;
      const next = text.slice(0, e.from) + e.insert + text.slice(e.to);
      const caret = e.from + e.insert.length - e.back;
      return `${next.slice(0, caret)}|${next.slice(caret)}`;
    };
    expect(press("main|", "(")).toBe("main(|)");
    expect(press("main(|)", ")")).toBe("main()|");
    expect(press("main(|)", "Backspace")).toBe("main|");
    expect(press("int main() {|}", "Enter")).toBe("int main() {\n    |\n}");
    expect(press("def f():|", "Enter", "python")).toBe("def f():\n    |");
    expect(press("    x = 1;|", "Enter")).toBe("    x = 1;\n    |");
    expect(press("    |", "}")).toBe("}|");
    expect(press("a\n    b|c", "Tab", "c", true)).toBe("a\nb|c");
    expect(press("don|", "'")).toBeNull();
    expect(press("|", "a")).toBeNull();
  });
  it("wraps long lines inside the page", () => {
    const box = layoutCode({ x: 300, y: 0, size: 20, lang: "text", text: "a".repeat(200) + "\nb" });
    expect(300 + box.width).toBeLessThanOrEqual(PAGE_W);
    expect(box.lines.flatMap((l) => l.pieces).map((p) => p.text).join("")).toBe("a".repeat(200) + "b");
  });
});

describe("University search", () => {
  const list = universities.map(([name, shortName, , location], id) => ({ id, name, shortName, location }));
  const names = (q: string) => matchUniversities(list, q).map((u) => u.name);
  it("puts the short name first", () => {
    expect(names("uiu")[0]).toBe("United International University");
    expect(names("BUET")[0]).toBe("Bangladesh University of Engineering and Technology");
    expect(names("diu").slice(0, 2).sort()).toEqual(["Daffodil International University", "Dhaka International University"]);
  });
  it("finds names, districts and words in any order", () => {
    expect(names("north south")[0]).toBe("North South University");
    expect(names("technology rajshahi")).toContain("Rajshahi University of Engineering and Technology");
    expect(names("no such place")).toEqual([]);
    expect(names("  ")).toHaveLength(list.length);
  });
});

describe("Private Unote links", () => {
  const key = "abcdefgh23456789";
  it("keeps the name readable and adds a key nobody can guess", () => {
    const slug = privateSlug("Arif Hossain", key);
    expect(slug).toBe(`arif-hossain--${key}`);
    expect(isPrivate(slug)).toBe(true);
    expect(pageName(slug)).toBe("arif-hossain");
    expect(slug).toMatch(/^[a-z0-9][a-z0-9_-]{1,48}$/);
  });
  it("works for long, empty and Bangla names", () => {
    for (const name of ["x".repeat(80), "", "আরিফ", "--"]) expect(privateSlug(name, key)).toMatch(/^[a-z0-9][a-z0-9_-]{1,48}$/);
  });
  it("never mistakes a typed name for a private link", () => {
    expect(isPrivate(cleanName(`arif--${key}`))).toBe(false);
    expect(isPrivate("arif")).toBe(false);
  });
  it("keeps the underscores of a username", () => {
    expect([shortName("zoe_x_"), shortName("_a_"), shortName("-Study Group!-")]).toEqual(["zoe_x_", "_a_", "study-group"]);
  });
});

describe("Bot check", () => {
  const form = (token?: string) => {
    const f = new FormData();
    if (token) f.set("cf-turnstile-response", token);
    return f;
  };
  it("is off without both keys and strict with them", async () => {
    delete process.env.TURNSTILE_SITE_KEY;
    delete process.env.TURNSTILE_SECRET_KEY;
    expect(turnstileSiteKey()).toBeUndefined();
    expect(await passedBotCheck(form(), "1.1.1.1")).toBe(true);

    process.env.TURNSTILE_SITE_KEY = "site";
    process.env.TURNSTILE_SECRET_KEY = "secret";
    const real = globalThis.fetch;
    globalThis.fetch = (async (_: unknown, init: { body: URLSearchParams }) => Response.json({ success: init.body.get("response") === "good" })) as typeof fetch;
    try {
      expect(await passedBotCheck(form(), "1.1.1.1")).toBe(false);
      expect(await passedBotCheck(form("bad"), "1.1.1.1")).toBe(false);
      expect(await passedBotCheck(form("good"), "1.1.1.1")).toBe(true);
      globalThis.fetch = (async () => { throw new Error("offline"); }) as typeof fetch;
      expect(await passedBotCheck(form("good"), "1.1.1.1")).toBe(false);
    } finally {
      globalThis.fetch = real;
      delete process.env.TURNSTILE_SITE_KEY;
      delete process.env.TURNSTILE_SECRET_KEY;
    }
  });
});
