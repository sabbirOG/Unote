import { readFileSync } from "node:fs";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { PDFDocument, StandardFonts } from "pdf-lib";
import { demoPassword } from "../../scripts/seed-data";

test.describe.configure({ mode: "serial" });

const TITLE = "Graph traversal revision notes";
const EDITED = "Graph traversal: BFS and DFS revision notes";
const student = { email: "student@unote.test", password: "Study-group-42", next: "Study-group-43" };
let noteUrl = "";

const problems: string[] = [];
function watch(page: Page) {
  page.on("pageerror", (e) => problems.push(`pageerror ${page.url()}: ${e.message}`));
  page.on("console", (m) => {
    if ((m.type() === "error" || m.type() === "warning") && !/status of (401|404|409|413|415)/.test(m.text())) {
      problems.push(`${m.type()} ${page.url()}: ${m.text()}`);
    }
  });
}

async function session(browser: Browser, email?: string, password = demoPassword) {
  const context = await browser.newContext();
  const page = await context.newPage();
  watch(page);
  if (email) {
    await page.goto("/login");
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password").fill(password);
    await page.getByRole("button", { name: "Log in" }).click();
    await page.waitForURL(/dashboard/);
  }
  return page;
}

async function pdfBytes() {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  for (const text of ["Breadth first search uses a queue.", "Depth first search uses a stack."]) {
    pdf.addPage().drawText(text, { x: 50, y: 750, size: 14, font });
  }
  return Buffer.from(await pdf.save());
}

test("registration validates, signs up, and protects pages", async ({ browser }) => {
  const page = await session(browser);
  await page.goto("/upload");
  await expect(page).toHaveURL(/\/login\?next=%2Fupload/);

  await page.goto("/register");
  await page.getByLabel("Full name").fill("Test Student");
  await page.getByLabel("Username").fill("test_student");
  await page.getByLabel("Email").fill(student.email);
  await page.getByLabel("University").selectOption({ label: "United International University" });
  await page.getByLabel("Password").fill("short");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByText("Use at least 8 characters")).toBeVisible();
  await expect(page.getByLabel("Full name")).toHaveValue("Test Student"); // input survives errors

  await page.getByLabel("Password").fill(student.password);
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL(/dashboard/);
  await expect(page.getByRole("heading", { name: "Hello, Test" })).toBeVisible();

  await page.goto("/admin");
  await expect(page).toHaveURL(/dashboard/);

  await page.getByRole("button", { name: "Account menu" }).click();
  await page.getByRole("button", { name: "Log out" }).click();
  await page.goto("/dashboard");
  await expect(page).toHaveURL(/login/);

  await page.getByLabel("Email").fill(student.email);
  await page.getByLabel("Password").fill("Wrong-password-1");
  await page.getByRole("button", { name: "Log in" }).click();
  await expect(page.getByText("Incorrect email or password.")).toBeVisible();
});

test("forgot password sends a single-use link", async ({ browser }) => {
  const page = await session(browser);
  await page.goto("/forgot-password");
  await page.getByLabel("Email").fill(student.email);
  await page.getByRole("button", { name: "Send reset link" }).click();
  await expect(page.getByText("a reset link is on its way")).toBeVisible();
  const link = readFileSync(".data/e2e/outbox.log", "utf8").match(/http\S+reset-password\?token=\S+/)![0];

  await page.goto(link);
  await page.getByLabel("New password").fill(student.next);
  await page.getByRole("button", { name: "Update password" }).click();
  await expect(page).toHaveURL(/login/);

  await page.goto(link);
  await page.getByLabel("New password").fill("Another-pass-9");
  await page.getByRole("button", { name: "Update password" }).click();
  await expect(page.getByText("invalid or has expired")).toBeVisible();
});

test("upload is validated, held for review, and private until approved", async ({ browser }) => {
  const page = await session(browser, student.email, student.next);
  await page.goto("/upload");
  const file = page.locator('input[type="file"]');

  await file.setInputFiles({ name: "tool.exe", mimeType: "application/octet-stream", buffer: Buffer.from("MZ") });
  await expect(page.getByText("Unsupported file type")).toBeVisible();

  const fill = async () => {
    await page.getByLabel("Title").fill(TITLE);
    await page.getByLabel("Description").fill("A short revision sheet on breadth first and depth first search.");
    await page.getByLabel("Subject").selectOption({ label: "Data Structures" });
    await page.getByLabel("Category").selectOption({ label: "Summary" });
    await expect(page.getByText("United International University")).toBeVisible(); // filed under the student's own university
    await page.getByLabel("Course code").fill("cse 2217");
    await page.getByLabel("Semester").selectOption("3");
    await page.getByLabel("Keywords").fill("graphs, bfs, dfs");
    await page.getByRole("checkbox").check();
  };

  await file.setInputFiles({ name: "fake.pdf", mimeType: "application/pdf", buffer: Buffer.from("<script>alert(1)</script>") });
  await expect(page.getByText("Uploaded", { exact: false }).first()).toBeVisible();
  await fill();
  await page.getByRole("button", { name: "Publish resource" }).click();
  await expect(page.getByText("does not match its type")).toBeVisible();

  await page.getByRole("button", { name: "Remove file" }).click();
  await file.setInputFiles({ name: "graphs.pdf", mimeType: "application/pdf", buffer: await pdfBytes() });
  await expect(page.getByText("· Uploaded")).toBeVisible();
  await page.getByRole("button", { name: "Publish resource" }).click();
  await expect(page).toHaveURL(/\/notes\/graph-traversal/);
  await expect(page.getByText("Waiting for moderator approval")).toBeVisible();
  await expect(page.getByText("Page 1 of 2")).toBeVisible();
  noteUrl = new URL(page.url()).pathname;

  const stranger = await session(browser);
  expect((await stranger.goto(noteUrl))!.status()).toBe(404);
  await stranger.goto("/notes?q=graph+traversal");
  await expect(stranger.getByText("Nothing matches yet")).toBeVisible();
});

test("admin approves the upload", async ({ browser }) => {
  const page = await session(browser, "admin@unote.test");
  await page.goto("/admin/resources");
  const row = page.locator("li", { hasText: TITLE });
  await row.getByRole("button", { name: "Approve" }).click();
  await expect(page.getByText("Resource approved.")).toBeVisible();
  await page.goto("/admin/activity");
  await expect(page.getByText("resource.approve")).toBeVisible();
});

test("notes are kept under the uploader's university", async ({ browser }) => {
  const visitor = await session(browser);
  await visitor.goto("/universities");
  await visitor.getByLabel("Find a university").fill("BUET");
  await expect(visitor.getByRole("link", { name: /Bangladesh University of Engineering and Technology/ })).toBeVisible();
  await visitor.getByLabel("Find a university").fill("UIU");
  await visitor.getByRole("link", { name: /United International University/ }).click();
  await expect(visitor).toHaveURL(/\/universities\/united-international-university$/);
  await expect(visitor.getByRole("link", { name: TITLE })).toBeVisible();
  await visitor.goto("/universities/north-south-university");
  await expect(visitor.getByRole("link", { name: TITLE })).toHaveCount(0);

  // A classmate sees it on the homepage; a student elsewhere gets their own university.
  const join = async (page: Page, university: string) => {
    await page.goto("/dashboard/settings");
    await page.getByLabel("University").selectOption({ label: university });
    await page.getByRole("button", { name: "Save profile" }).click();
    await expect(page.getByText("Profile updated.").first()).toBeVisible();
  };
  const classmate = await session(browser, "maya@unote.test");
  await join(classmate, "United International University");
  await classmate.goto("/");
  await expect(classmate.locator("section", { has: classmate.getByRole("heading", { name: "From United International University" }) }).getByRole("link", { name: TITLE })).toBeVisible();
  const other = await session(browser, "omar@unote.test");
  await join(other, "North South University");
  await other.goto("/");
  const section = other.locator("section", { has: other.getByRole("heading", { name: "From North South University" }) });
  await expect(section.locator("article").first()).toBeVisible(); // his earlier notes moved with him
  await expect(section.getByRole("link", { name: TITLE })).toHaveCount(0);
});

test("search, filters and sorting find the right resources", async ({ browser }) => {
  const page = await session(browser);
  await page.goto("/");
  await page.getByRole("searchbox", { name: "Search academic resources" }).fill("CSE 2217");
  await page.getByRole("searchbox", { name: "Search academic resources" }).press("Enter");
  await expect(page.getByRole("link", { name: TITLE, exact: true })).toBeVisible();

  await page.goto("/notes?q=united+international");
  await expect(page.getByRole("link", { name: TITLE, exact: true })).toBeVisible();

  await page.goto("/notes");
  await page.getByLabel("Subject").selectOption({ label: "Calculus" });
  await expect(page).toHaveURL(/subject=calculus/);
  await expect(page.locator("article")).toHaveCount(1);
  await page.getByLabel("Semester").selectOption("6");
  await expect(page.getByText("Nothing matches yet")).toBeVisible();
  await page.getByRole("link", { name: "Clear all" }).click();
  await expect(page).toHaveURL(/\/notes$/);

  await page.getByLabel("Sort by").selectOption("popular");
  await expect(page).toHaveURL(/sort=popular/);
  await page.goto("/notes?q=%25'%22%3B--");
  await expect(page.getByText("Nothing matches yet")).toBeVisible();
});

test("readers can preview, download, like, save, review, comment and report", async ({ browser }) => {
  const page = await session(browser, "maya@unote.test");
  await page.goto(noteUrl);
  await expect(page.getByText("Page 1 of 2")).toBeVisible();
  await page.getByRole("button", { name: "Next page" }).click();
  await expect(page.getByText("Page 2 of 2")).toBeVisible();

  // Fetched with the page's cookies outside the browser process: download managers installed on
  // the test machine take over real download clicks and would hide what the server sends.
  const link = page.getByRole("link", { name: "Download", exact: true });
  await expect(link).toHaveAttribute("download", "");
  const file = await page.request.get((await link.getAttribute("href"))!);
  expect(file.status()).toBe(200);
  expect(file.headers()["content-disposition"]).toContain('attachment; filename="graphs.pdf"');
  expect((await file.body()).subarray(0, 5).toString()).toBe("%PDF-");

  await page.getByRole("button", { name: /Appreciate/ }).click();
  await expect(page.getByRole("button", { name: /Appreciate 1/ })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Saved to your library.")).toBeVisible();

  await page.getByRole("button", { name: "Post review" }).click();
  await expect(page.getByText("Choose a star rating")).toBeVisible();
  await page.getByText("4 stars").click({ force: true });
  await page.getByRole("textbox", { name: "Review" }).fill("Clear and short.");
  await page.getByRole("button", { name: "Post review" }).click();
  await expect(page.getByRole("heading", { name: "Reviews (1)" })).toBeVisible();

  await page.getByLabel("Add a comment").fill("Does this cover topological sort?");
  await page.getByRole("button", { name: "Post comment" }).click();
  await expect(page.getByRole("heading", { name: "Discussion (1)" })).toBeVisible();

  await page.getByRole("button", { name: "Report", exact: true }).click();
  await page.getByLabel("Reason").selectOption("wrong");
  await page.getByRole("button", { name: "Send report" }).click();
  await expect(page.getByText("A moderator will review your report.").first()).toBeVisible();

  await page.reload();
  await expect(page.getByRole("button", { name: /Appreciate 1/ })).toHaveAttribute("aria-pressed", "true");
  await page.goto("/dashboard/saved");
  await expect(page.getByRole("link", { name: TITLE, exact: true })).toBeVisible();
  await page.goto("/dashboard/downloads");
  await expect(page.getByRole("link", { name: TITLE, exact: true })).toBeVisible();
});

test("owner edits, profile updates, and others cannot edit", async ({ browser }) => {
  const other = await session(browser, "omar@unote.test");
  expect((await other.goto(`${noteUrl}/edit`))!.status()).toBe(404);

  const page = await session(browser, student.email, student.next);
  await page.goto(`${noteUrl}/edit`);
  await page.getByLabel("Title").fill(EDITED);
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByText("sent back for review").first()).toBeVisible();

  await page.goto("/dashboard/settings");
  await page.getByLabel("Bio").fill("Second year CSE.");
  await page.getByRole("button", { name: "Save profile" }).click();
  await expect(page.getByText("Profile updated.")).toBeVisible();
  await page.goto("/u/test_student");
  await expect(page.getByText("Second year CSE.")).toBeVisible();
});

test("admin handles reports, categories, settings and users", async ({ browser }) => {
  const page = await session(browser, "admin@unote.test");
  await page.goto("/admin");
  await expect(page.getByRole("heading", { name: "Platform statistics" })).toBeVisible();

  await page.goto("/admin/reports");
  await page.getByRole("button", { name: "Mark resolved" }).click();
  await expect(page.getByText("Report handled.")).toBeVisible();

  await page.goto("/admin/resources");
  const row = page.locator("li", { hasText: EDITED });
  await row.getByRole("button", { name: "Reject" }).click();
  await page.getByRole("dialog").getByLabel("Reason").fill("Please add the name of the course.");
  await page.getByRole("dialog").getByRole("button", { name: "Reject" }).click();
  await expect(page.getByText("Resource rejected.").first()).toBeVisible();

  await page.goto("/admin/taxonomy");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await page.getByRole("dialog").getByLabel("Name").fill("Cheat sheet");
  await page.getByRole("dialog").getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("listitem").filter({ hasText: "Cheat sheet" })).toBeVisible();
  await page.reload();
  await page.getByRole("button", { name: "Delete Cheat sheet" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Delete" }).click();
  await expect(page.getByRole("listitem").filter({ hasText: "Cheat sheet" })).toHaveCount(0);

  await page.goto("/admin/settings");
  await page.getByLabel("Announcement banner").fill("Exam season: good luck!");
  await page.getByRole("button", { name: "Save settings" }).click();
  await expect(page.getByText("Settings saved.")).toBeVisible();
  await page.reload();
  await expect(page.getByText("Exam season: good luck!").first()).toBeVisible();
  await page.getByLabel("Announcement banner").fill("");
  await page.getByRole("button", { name: "Save settings" }).click();
  await expect(page.getByText("Settings saved.").first()).toBeVisible();

  const victim = await session(browser, "omar@unote.test");
  await page.goto("/admin/users?q=omar");
  await page.getByRole("button", { name: "Suspend" }).click();
  await expect(page.getByRole("button", { name: "Reactivate" })).toBeVisible();
  await victim.goto("/dashboard");
  await expect(victim).toHaveURL(/login/);
  await page.getByRole("button", { name: "Reactivate" }).click();
  await expect(page.getByRole("button", { name: "Suspend" })).toBeVisible();
});

test("owner sees the rejection and can delete the resource", async ({ browser }) => {
  const page = await session(browser, student.email, student.next);
  await page.goto("/dashboard/uploads");
  await expect(page.getByText("Reason: Please add the name of the course.")).toBeVisible();

  // Even with auto-approval on, editing must not undo a moderator's rejection.
  const admin = await session(browser, "admin@unote.test");
  const autoApprove = async (on: boolean) => {
    await admin.goto("/admin/settings");
    await admin.getByRole("checkbox", { name: /Publish uploads without review/ }).setChecked(on);
    await admin.getByRole("button", { name: "Save settings" }).click();
    await expect(admin.getByText("Settings saved.")).toBeVisible();
  };
  await autoApprove(true);
  await page.goto(`${noteUrl}/edit`);
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByText("Waiting for moderator approval")).toBeVisible();
  await autoApprove(false);
  await page.goto("/dashboard/uploads");
  await page.getByRole("button", { name: `Delete ${EDITED}` }).click();
  await page.getByRole("button", { name: "Delete permanently" }).click();
  await expect(page.getByText("You have not uploaded anything")).toBeVisible();
  expect((await page.goto(noteUrl))!.status()).toBe(404);
});

test("Unote saves and syncs between two visitors", async ({ browser }) => {
  const a = await session(browser);
  await a.goto("/unote");
  await a.getByLabel("Page name").fill("Study Group");
  await a.getByRole("button", { name: "Open page" }).click();
  await expect(a).toHaveURL(/\/unote\/study-group$/);
  await a.getByLabel("Page text").fill("Meet at 6pm in the library.");
  await expect(a.getByText("Saved", { exact: true })).toBeVisible();

  const b = await session(browser);
  await b.goto("/unote/study-group");
  await expect(b.getByLabel("Page text")).toHaveValue("Meet at 6pm in the library.");
  await b.getByLabel("Page text").fill("Moved to 7pm.");
  await expect(a.getByLabel("Page text")).toHaveValue("Moved to 7pm.", { timeout: 10_000 });
});

test("upload and file APIs refuse abuse", async ({ request }) => {
  const origin = { origin: "http://localhost:3200" };
  expect((await request.post("/api/uploads", { data: { name: "a.pdf", size: 10 } })).status()).toBe(403);
  expect((await request.post("/api/uploads", { headers: origin, data: { name: "a.pdf", size: 10 } })).status()).toBe(401);
  expect((await request.get("/api/notes/00000000-0000-0000-0000-000000000000/file")).status()).toBe(404);
  const home = await request.get("/");
  expect(home.headers()["content-security-policy"]).toContain("nonce-");
  expect(home.headers()["x-content-type-options"]).toBe("nosniff");
  for (const path of ["/sitemap.xml", "/robots.txt", "/icon.svg", "/opengraph-image"]) {
    expect((await request.get(path)).status(), path).toBe(200);
  }
});

test("no page overflows on phone, tablet or laptop, and every internal link resolves", async ({ browser }) => {
  test.setTimeout(240_000);
  const page = await session(browser, "admin@unote.test");
  await page.goto("/notes");
  const first = await page.locator("article a").first().getAttribute("href");
  const routes = ["/", "/notes", first!, `${first}/edit`, "/upload", "/subjects", "/universities", "/universities/united-international-university", "/u/maya_sample", "/unote", "/unote/study-group", "/notebook", "/notebook/new",
    "/about", "/guidelines", "/terms", "/privacy", "/dashboard", "/dashboard/uploads", "/dashboard/saved", "/dashboard/downloads", "/dashboard/settings",
    "/admin", "/admin/resources?status=all", "/admin/reports", "/admin/users", "/admin/taxonomy?tab=course", "/admin/unote", "/admin/settings", "/admin/activity"];
  const links = new Set<string>();
  const overflow: string[] = [];
  const context = page.context();
  await Promise.all([375, 768, 1280].map(async (width) => {
    const page = await context.newPage();
    watch(page);
    await page.setViewportSize({ width, height: 800 });
    for (const route of routes) {
      const response = await page.goto(route, { waitUntil: "networkidle" });
      expect(response!.status(), route).toBe(200);
      const extra = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      if (extra > 0) overflow.push(`${route} at ${width}px overflows by ${extra}px`);
      if (width === 1280) {
        for (const href of await page.locator('a[href^="/"]').evaluateAll((els) => els.map((e) => e.getAttribute("href")!))) links.add(href);
      }
      if (width !== 768) await page.screenshot({ path: `test-results/shots/${width}${route.replace(/[^a-z0-9]+/gi, "_")}.png`, fullPage: true });
    }
  }));
  expect(overflow).toEqual([]);
  for (const link of links) {
    if (link.startsWith("/api/")) continue;
    expect((await page.request.get(link)).status(), link).toBeLessThan(400);
  }
});

test("no console errors or warnings were seen", () => {
  expect(problems).toEqual([]);
});

test("Unote keeps both people's text when they type at once", async ({ browser }) => {
  const a = await session(browser);
  const b = await session(browser);
  await a.goto("/unote/together");
  await a.getByLabel("Page text").fill("Top line\n\nBottom line");
  await expect(a.getByText("Saved", { exact: true })).toBeVisible();
  await b.goto("/unote/together");
  await expect(b.getByLabel("Page text")).toHaveValue("Top line\n\nBottom line");

  // One types at the end of the first line while the other types at the end of the last.
  await a.getByLabel("Page text").evaluate((el: HTMLTextAreaElement) => { el.focus(); el.setSelectionRange(8, 8); });
  await b.getByLabel("Page text").press("Control+End");
  await Promise.all([
    a.keyboard.type(" written by the first person", { delay: 60 }),
    b.keyboard.type(" written by the second person", { delay: 60 }),
  ]);

  const expected = "Top line written by the first person\n\nBottom line written by the second person";
  await expect(a.getByLabel("Page text")).toHaveValue(expected, { timeout: 15_000 });
  await expect(b.getByLabel("Page text")).toHaveValue(expected, { timeout: 15_000 });
});

test("Notebook: draw with mouse, pen and finger, type, download and publish", async ({ browser }) => {
  const page = await session(browser, "maya@unote.test");
  await page.goto("/notebook/new");
  const sheet = page.getByRole("img", { name: "Page 1" });
  const box = (await sheet.boundingBox())!;
  const undo = page.getByRole("button", { name: "Undo" });
  const cdp = await page.context().newCDPSession(page);
  const at = (dx: number, dy: number) => ({ x: box.x + dx, y: box.y + dy });
  const draft = () => page.evaluate(() => JSON.parse(localStorage.getItem("notebook:draft") ?? "{}").pages?.[0] ?? []);

  await expect(undo).toBeDisabled();
  await page.mouse.move(at(40, 60).x, at(40, 60).y);
  await page.mouse.down();
  await page.mouse.move(at(200, 90).x, at(200, 90).y, { steps: 8 });
  await page.mouse.up();
  await expect.poll(async () => (await draft()).length).toBe(1);

  // A finger draws until a stylus is seen.
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [at(60, 130)] });
  await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [at(160, 150)] });
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await expect.poll(async () => (await draft()).length).toBe(2);

  const pen = { pointerType: "pen" as const, button: "left" as const, force: 0.9 };
  await cdp.send("Input.dispatchMouseEvent", { type: "mousePressed", ...at(60, 190), ...pen, buttons: 1 });
  await cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", ...at(180, 200), ...pen, buttons: 1 });
  await cdp.send("Input.dispatchMouseEvent", { type: "mouseReleased", ...at(180, 200), ...pen, buttons: 0 });
  await expect.poll(async () => (await draft()).length).toBe(3);
  expect((await draft())[2].pts[2]).toBe(90);
  await expect(page.getByLabel("Draw with finger")).not.toBeChecked();

  // Now a resting finger leaves no mark.
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [at(60, 260)] });
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });

  await page.getByRole("button", { name: "Eraser" }).click();
  await page.mouse.click(at(40, 60).x, at(40, 60).y);
  await expect.poll(async () => (await draft()).length).toBe(2);
  await undo.click();
  await expect.poll(async () => (await draft()).length).toBe(3);

  await page.getByRole("button", { name: "Type text" }).click();
  await page.mouse.click(at(50, 300).x, at(50, 300).y);
  await page.getByLabel("Text on page").fill("Typed line: বাংলা and English");
  await page.getByLabel("Notebook title").fill("Handwritten graph notes");
  await expect.poll(async () => (await draft()).length).toBe(4);

  await page.reload();
  await expect(page.getByLabel("Notebook title")).toHaveValue("Handwritten graph notes");
  await page.getByRole("button", { name: "Add page" }).click();
  await expect(page.getByText("Page 2 of 2")).toBeVisible();

  const pdfDownload = page.waitForEvent("download");
  await page.getByRole("button", { name: "PDF" }).click();
  const file = await pdfDownload;
  expect(file.suggestedFilename()).toBe("Handwritten graph notes.pdf");
  expect((await PDFDocument.load(readFileSync(await file.path()))).getPageCount()).toBe(2);

  await page.getByRole("button", { name: "Publish" }).click();
  await expect(page).toHaveURL(/\/notebook\/[0-9a-f-]{36}$/);
  const url = page.url();

  const visitor = await session(browser);
  await visitor.goto("/notebook");
  await visitor.getByRole("link", { name: /Handwritten graph notes/ }).click();
  await expect(visitor).toHaveURL(url);
  await expect(visitor.getByRole("img", { name: "Page 1" })).toContainText("Typed line");
  await expect(visitor.getByRole("button", { name: "Download PDF" })).toBeVisible();
  await expect(visitor.getByRole("button", { name: "Delete" })).toHaveCount(0);
  await expect(visitor.getByRole("toolbar")).toHaveCount(0);

  await page.getByRole("button", { name: "Delete" }).click();
  await page.getByRole("button", { name: "Delete notebook" }).click();
  await expect(page).toHaveURL(/\/notebook$/);
  await expect(page.getByText("Handwritten graph notes")).toHaveCount(0);
});
