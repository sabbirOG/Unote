import { randomBytes } from "node:crypto";
import { gunzipSync } from "node:zlib";
import { readFileSync } from "node:fs";
import { expect, test, type Browser, type BrowserContext, type Page } from "@playwright/test";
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
    if ((m.type() === "error" || m.type() === "warning") && !/status of (401|404|409|413|415)|ERR_INTERNET_DISCONNECTED/.test(m.text())) {
      problems.push(`${m.type()} ${page.url()}: ${m.text()}`);
    }
  });
}

/** Sign-ins kept for reuse, since the site limits how often one account may log in. */
const signedIn = new Map<string, Awaited<ReturnType<BrowserContext["storageState"]>>>();

async function session(browser: Browser, email?: string, password = demoPassword) {
  const key = `${email} ${password}`;
  const context = await browser.newContext({ storageState: signedIn.get(key) });
  const page = await context.newPage();
  watch(page);
  if (!email) return page;
  // A session ended by an earlier test (a logout, say) lands on the login page.
  await page.goto(signedIn.has(key) ? "/dashboard" : "/login");
  if (new URL(page.url()).pathname === "/login") {
    await page.goto("/login");
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password").fill(password);
    await page.getByRole("button", { name: "Log in" }).click();
    await page.waitForURL(/dashboard/);
    signedIn.set(key, await context.storageState());
  }
  return page;
}

/** Starts a Unote page, or opens it when it exists. */
async function openUnote(page: Page, name: string, pin = "482915") {
  await page.goto("/unote");
  await page.getByLabel("Page name").fill(name);
  await page.getByLabel("6-digit PIN").fill(pin);
  await page.getByRole("button", { name: "Open page" }).click();
  await page.waitForURL(/\/unote\/./);
  await expect(page.getByLabel("Page text")).toBeVisible();
}

/** A page from before PINs: a long secret link. */
async function oldPrivateUnote(page: Page, name: string, text: string) {
  await page.goto("/unote");
  const slug = `${name}--${randomBytes(8).toString("hex")}`;
  const made = await page.request.post(`/api/unote/${slug}`, { headers: { origin: new URL(page.url()).origin }, data: { content: text, base: 0, writer: { id: "abcdefgh12", caret: 0 } } });
  expect(await made.json()).toMatchObject({ status: "saved" });
  await page.goto(`/unote/${slug}`);
  await expect(page.getByLabel("Page text")).toHaveValue(text);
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
  // Words that were never chosen from the list do not count as an answer.
  const university = page.getByRole("combobox", { name: "University" });
  await university.fill("dhaka");
  await page.getByLabel("Full name").focus();
  expect(await university.evaluate((el: HTMLInputElement) => el.validity.valid)).toBe(false);
  await university.fill("uiu");
  await page.waitForTimeout(300);
  await page.screenshot({ path: "test-results/shots/university_search.png" });
  await page.keyboard.press("Enter");
  await expect(university).toHaveValue("United International University");
  await university.fill("zzz");
  await expect(page.getByText("Nothing matches")).toBeVisible();
  await expect(page.getByRole("option")).toHaveText([/Mine is not listed/]);
  await university.fill("UIU");
  await page.getByRole("option", { name: "United International University" }).click();
  await page.getByLabel("Password").fill("short");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByText("Use at least 8 characters")).toBeVisible();
  await expect(page.getByLabel("Full name")).toHaveValue("Test Student"); // input survives errors
  await expect(university).toHaveValue("United International University");

  await page.getByLabel("Password").fill(student.password);
  await page.getByRole("checkbox").check();
  // Says exactly what is taken, on the field itself.
  const attempt = async (email: string, username: string) => {
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Username").fill(username);
    await page.getByRole("button", { name: "Create account" }).click();
  };
  await attempt("maya@unote.test", "test_student");
  await expect(page.getByText("That email is already taken.")).toBeVisible();
  await expect(page.getByLabel("Email")).toHaveAttribute("aria-invalid", "true");
  await expect(page.getByLabel("Username")).toHaveAttribute("aria-invalid", "false");
  await attempt(student.email, "maya_sample");
  await expect(page.getByText("That username is already taken.")).toBeVisible();
  await expect(page.getByLabel("Username")).toHaveAttribute("aria-invalid", "true");
  await page.screenshot({ path: "test-results/shots/username_taken.png" });
  await attempt("maya@unote.test", "maya_sample");
  await expect(page.getByText("That email and that username are both taken.")).toBeVisible();
  await attempt(student.email, "test_student");
  await expect(page).toHaveURL(/verify-email/);
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();
  await page.screenshot({ path: "test-results/shots/verify_email.png" });

  // Until the email is confirmed nothing can be published, whichever way it is tried.
  await page.goto("/upload");
  await expect(page).toHaveURL(/verify-email\?next=%2Fupload/);
  const origin = new URL(page.url()).origin;
  expect((await page.request.post("/api/uploads", { headers: { origin }, data: { name: "a.pdf", size: 10 } })).status()).toBe(403);
  await page.goto("/u/maya_sample");
  await expect(page.getByText("Confirm your email to upload, comment and follow.")).toBeVisible();
  await page.getByRole("button", { name: "Follow Maya Sample" }).click();
  await expect(page.getByText("Confirm your email first.")).toBeVisible();

  // Coming back unconfirmed: the same password leads to the same page, another one to an email that settles whose it is.
  const later = await session(browser);
  const again = async (password: string) => {
    await later.goto("/register");
    await later.getByLabel("Full name").fill("Test Student");
    await later.getByLabel("Username").fill("another_name");
    await later.getByLabel("Email").fill(student.email);
    await later.getByRole("combobox", { name: "University" }).fill("UIU");
    await later.getByRole("option", { name: "United International University" }).click();
    await later.getByLabel("Password").fill(password);
    await later.getByRole("checkbox").check();
    await later.getByRole("button", { name: "Create account" }).click();
  };
  await again("Someone-else-7");
  await expect(later.getByText("signed up before but was not confirmed")).toBeVisible();
  expect(readFileSync(".data/e2e/outbox.log", "utf8")).toContain("Finish signing up for NotesforNotes");
  await again(student.password);
  await expect(later.getByRole("heading", { name: "Check your email" })).toBeVisible();
  // So does logging in.
  const back = await session(browser);
  await back.goto("/login");
  await back.getByLabel("Email").fill(student.email);
  await back.getByLabel("Password").fill(student.password);
  await back.getByRole("button", { name: "Log in" }).click();
  await expect(back.getByRole("heading", { name: "Check your email" })).toBeVisible();

  // A mistyped address can be corrected, though not to someone else's, and only the newest link works.
  await page.goto("/verify-email");
  await page.getByText("Wrong email address?").click();
  await page.getByLabel("Correct email").fill("maya@unote.test");
  await page.getByRole("button", { name: "Change it and send again" }).click();
  await expect(page.getByText("already has an account")).toBeVisible();
  await page.getByRole("button", { name: "Send the email again" }).click();
  await expect(page.getByText("A new email is on its way")).toBeVisible();
  const links = () => readFileSync(".data/e2e/outbox.log", "utf8").match(/http\S+verify-email\?token=\S+/g) ?? [];
  await expect.poll(() => links().length).toBe(2);
  const phone = await session(browser);
  await phone.goto(links()[0]!);
  await phone.getByRole("button", { name: "Confirm my email" }).click();
  await expect(phone.getByText("invalid or has expired")).toBeVisible();
  await phone.goto(links()[1]!);
  await phone.getByRole("button", { name: "Confirm my email" }).click();
  await expect(phone).toHaveURL(/\/login/);
  // The tab that was waiting goes on without being touched.
  await expect(page).toHaveURL(/\/dashboard/, { timeout: 10_000 });
  await expect(page.getByRole("heading", { name: "Hello, Test" })).toBeVisible();
  await expect(page.getByText("Confirm your email to upload")).toHaveCount(0);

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
  const links = () => readFileSync(".data/e2e/outbox.log", "utf8").match(/http\S+reset-password\?token=\S+/g) ?? [];
  await expect.poll(() => links().length).toBeGreaterThan(0);
  const link = links().at(-1)!;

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
  const file = page.locator('input[type="file"][accept*=".pdf"]');

  await file.setInputFiles({ name: "tool.exe", mimeType: "application/octet-stream", buffer: Buffer.from("MZ") });
  await expect(page.getByText("Unsupported file type")).toBeVisible();

  const fill = async () => {
    await page.getByLabel("Title").fill(TITLE);
    await page.getByLabel("Description").fill("A short revision sheet on breadth first and depth first search.");
    await page.getByRole("combobox", { name: "Subject" }).fill("Data Structures");
  await page.getByRole("option", { name: "Data Structures", exact: true }).click();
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
    await page.getByRole("combobox", { name: "University" }).fill(university);
    await page.getByRole("option", { name: university }).click();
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

test("the department filter puts the chosen university's departments first", async ({ browser }) => {
  const page = await session(browser);
  await page.goto("/notes");
  const department = page.getByLabel("Department");
  await expect(department.locator("optgroup")).toHaveCount(0);
  const university = page.getByRole("combobox", { name: "University" });
  await university.fill("uiu");
  await page.getByRole("option", { name: "United International University" }).click();
  await expect(page).toHaveURL(/university=united-international-university/);
  await expect(university).toHaveValue("United International University");
  const theirs = department.locator('optgroup[label="At UIU"] option');
  await expect(theirs.filter({ hasText: "Computer Science and Engineering" })).toHaveCount(1);
  expect(await theirs.count()).toBeGreaterThan(3);
  await expect(department.locator('optgroup[label="Other departments"] option').filter({ hasText: "Zoology" })).toHaveCount(1);
  await page.screenshot({ path: "test-results/shots/filter_department.png" });
  await university.click();
  await university.fill("tech");
  await page.screenshot({ path: "test-results/shots/filter_university.png" });
  // Unfinished words do not stop the ordinary search button.
  await page.getByRole("button", { name: "Search", exact: true }).click();
  await expect(page).not.toHaveURL(/university=/);
  await university.fill("uiu");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/university=united-international-university/);
  await page.getByRole("button", { name: "Clear university" }).click();
  await expect(page).not.toHaveURL(/university=/);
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

  await page.getByRole("button", { name: /^Upvote/ }).first().click();
  await expect(page.getByRole("button", { name: "Upvote, 1" }).first()).toHaveAttribute("aria-pressed", "true");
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
  await expect(page.getByRole("button", { name: "Upvote, 1" }).first()).toHaveAttribute("aria-pressed", "true");
  await page.goto("/dashboard/saved");
  await expect(page.getByRole("link", { name: TITLE, exact: true })).toBeVisible();
  await page.goto("/dashboard/downloads");
  await expect(page.getByRole("link", { name: TITLE, exact: true })).toBeVisible();
});

test("notifications arrive live, once, in every tab, and survive a dropped connection", async ({ browser }) => {
  const owner = await session(browser, student.email, student.next);
  const bell = (page: typeof owner) => page.getByRole("banner").getByRole("link", { name: /^Notifications/ });
  const news = (page: typeof owner) => page.getByRole("listitem").filter({ hasText: "commented on" });
  // Start with everything read, then wait on an ordinary page.
  await owner.goto("/dashboard/notifications");
  await expect(bell(owner)).toHaveAccessibleName("Notifications");
  await owner.goto("/");
  await owner.waitForTimeout(1500);

  const admin = await session(browser, "admin@unote.test");
  await admin.goto(noteUrl);
  const comment = async (text: string) => {
    await admin.getByLabel("Add a comment").fill(text);
    await admin.getByRole("button", { name: "Post comment" }).click();
    await expect(admin.getByText(text)).toBeVisible();
  };

  const sent = Date.now();
  await comment("Live check one");
  await expect(bell(owner)).toHaveAccessibleName("Notifications, 1 unread");
  console.log(`[live] delivered in ${Date.now() - sent} ms including posting the comment`);

  // Opening the list in another tab reads it, which clears the first tab too.
  const second = await owner.context().newPage();
  await second.goto("/dashboard/notifications");
  await expect(news(second).first()).toBeVisible();
  await expect(bell(owner)).toHaveAccessibleName("Notifications");

  // An open list gains new entries by itself, each exactly once.
  const before = await news(second).count();
  await second.waitForTimeout(1500);
  await comment("Live check two");
  await expect(news(second)).toHaveCount(before + 1);
  await expect(bell(second)).toHaveAccessibleName("Notifications");

  // Someone else reading the note sees comments and deletions without reloading.
  const reader = await session(browser, "omar@unote.test");
  await reader.goto(noteUrl);
  await reader.getByLabel("Add a comment").fill("Half typed");
  await reader.waitForTimeout(1500);
  await comment("Live on the page");
  await expect(reader.getByText("Live on the page")).toBeVisible();
  await expect(reader.getByLabel("Add a comment")).toHaveValue("Half typed");

  // A reply sits under its comment, appears live, and notifies the person answered.
  await reader.getByRole("button", { name: /^Reply to / }).first().click();
  await reader.getByRole("textbox", { name: /^Reply to / }).fill("Answering in the thread");
  await reader.getByRole("button", { name: "Post reply" }).click();
  await expect(reader.getByRole("button", { name: "Post reply" })).toHaveCount(0);
  await expect(reader.getByRole("list", { name: /^Replies to / }).getByText("Answering in the thread")).toBeVisible();

  // Writers may correct their own words, which shows as edited to everyone.
  const answer = reader.getByRole("list", { name: /^Replies to / }).first().locator(":scope > li").filter({ hasText: "Answering in the thread" });
  await answer.getByRole("button", { name: "Edit" }).click();
  await reader.getByRole("textbox", { name: "Edit your comment" }).fill("Answered and corrected");
  await reader.getByRole("button", { name: "Save changes" }).click();
  await expect(reader.getByText("Answered and corrected")).toBeVisible();
  await expect(reader.getByRole("list", { name: /^Replies to / }).getByText("edited")).toBeVisible();

  await reader.getByRole("list", { name: /^Replies to / }).first().scrollIntoViewIfNeeded();
  await reader.screenshot({ path: "test-results/shots/comments.png" });

  // Votes on a comment count once, can be changed, and an upvote is announced.
  const theirs = reader.getByRole("group", { name: "Votes on this comment" }).last();
  await theirs.getByRole("button", { name: /^Upvote/ }).click();
  await expect(theirs.getByRole("button", { name: "Upvote, 1" })).toHaveAttribute("aria-pressed", "true");
  await theirs.getByRole("button", { name: /^Downvote/ }).click();
  await expect(theirs.getByRole("button", { name: "Downvote, 1" })).toHaveAttribute("aria-pressed", "true");
  await expect(theirs.getByRole("button", { name: "Upvote, 0" })).toBeVisible();

  // Sent while the connection is down: picked up on reconnect.
  await second.close();
  await owner.context().setOffline(true);
  await comment("Live check three");
  await owner.context().setOffline(false);
  await expect(bell(owner)).toHaveAccessibleName("Notifications, 1 unread", { timeout: 40_000 });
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

  // Without a contact address the rules point to the Report button; with one they show it.
  await page.goto("/terms");
  await expect(page.locator("#contact")).toContainText("Report button");
  await page.goto("/admin/settings");
  await page.getByLabel("Contact email").fill("help@unote.test");
  await page.getByRole("button", { name: "Save settings" }).click();
  await expect(page.getByText("Settings saved.").first()).toBeVisible();
  for (const route of ["/terms", "/guidelines"]) {
    await page.goto(route);
    await expect(page.getByRole("link", { name: "help@unote.test" })).toBeVisible();
    const jumps = await page.getByRole("navigation", { name: "On this page" }).getByRole("link").evaluateAll((links) => links.map((l) => l.getAttribute("href")!));
    expect(jumps.length).toBeGreaterThan(12);
    for (const jump of jumps) await expect(page.locator(jump)).toHaveCount(1);
  }

  const victim = await session(browser, "omar@unote.test");
  await page.goto("/admin/users?q=omar");
  await page.getByRole("button", { name: "Suspend" }).click();
  await expect(page.getByRole("button", { name: "Reactivate" })).toBeVisible();
  await victim.goto("/dashboard");
  await expect(victim).toHaveURL(/login/);
  await page.getByRole("button", { name: "Reactivate" }).click();
  await expect(page.getByRole("button", { name: "Suspend" })).toBeVisible();
});

test("admin sees what members did, apart from the admin log", async ({ browser }) => {
  const page = await session(browser, "admin@unote.test");
  await page.goto("/admin/user-activity");
  await expect(page.getByRole("heading", { name: "User activity" })).toBeVisible();
  for (const label of ["Signed up", "Logged in", "Wrong password", "Reset password", "Uploaded", "Downloaded", "Commented", "Reviewed"]) {
    await expect(page.getByRole("listitem").filter({ hasText: label }).first()).toBeVisible();
  }
  await page.getByLabel("Type of action").selectOption("password.reset");
  await page.getByLabel("Search name, username or email").fill(student.email);
  await page.getByRole("button", { name: "Search" }).click();
  await expect(page.getByRole("listitem").filter({ hasText: student.email })).toHaveCount(1);

  const member = await session(browser, student.email, student.next);
  await member.goto("/admin/user-activity");
  await expect(member).not.toHaveURL(/user-activity/);
});

test("admin can download a backup and the nightly one runs once", async ({ browser, request }) => {
  const page = await session(browser, "admin@unote.test");
  await page.goto("/admin/settings");
  await expect(page.getByRole("link", { name: "Download backup" })).toHaveAttribute("href", "/api/admin/backup");
  const download = await page.request.get("/api/admin/backup");
  expect(`${download.status()} ${download.headers()["content-disposition"]}`).toMatch(/^200 attachment; filename="notesfornotes-.*json.gz"$/);
  const data = JSON.parse(gunzipSync(await download.body()).toString("utf8"));
  expect(data.tables.users.length).toBeGreaterThan(1);
  expect(data.tables.sessions).toBeUndefined();

  expect((await request.get("/api/admin/backup")).status()).toBe(404);
  expect(await (await request.get("/api/backup")).json()).toEqual({ ok: true });
  expect(await (await request.get("/api/backup")).json()).toEqual({ ok: true, skipped: true });
});

test("an uploader is told about reviews and comments", async ({ browser }) => {
  const page = await session(browser, student.email, student.next);
  await page.goto("/");
  await page.getByRole("link", { name: /Notifications, \d+ unread/ }).click();
  await expect(page.getByRole("heading", { name: "Notifications" })).toBeVisible();
  for (const news of ["was approved", "upvoted your upload", "commented on", "was rejected: Please add the name of the course."]) {
    await expect(page.getByRole("listitem").filter({ hasText: news }).first()).toBeVisible();
  }
  const panel = page.getByRole("dialog", { name: "Notifications" });
  await page.screenshot({ path: "test-results/shots/bell_panel.png" });
  await page.setViewportSize({ width: 375, height: 720 });
  await page.screenshot({ path: "test-results/shots/bell_panel_phone.png" });
  await page.setViewportSize({ width: 1280, height: 720 });
  await panel.getByRole("button", { name: "Mark all as read" }).click();
  // Escape puts the panel away; marked as read, the count stays clear after a reload.
  await page.keyboard.press("Escape");
  await expect(panel).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Notifications", exact: true }).first()).toBeVisible();
  await page.reload();
  await expect(page.getByRole("link", { name: /unread/ })).toHaveCount(0);

  const visitor = await session(browser);
  await visitor.goto("/dashboard/notifications");
  await expect(visitor).toHaveURL(/login/);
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

test("a long PDF opens in parts and fills the screen", async ({ browser }) => {
  const page = await session(browser, "admin@unote.test");
  const doc = await PDFDocument.create();
  for (let i = 0; i < 6; i++) {
    const sheet = doc.addPage([400, 560]);
    // Bytes that do not compress, so the file is big enough to be fetched in parts.
    await doc.attach(randomBytes(400_000), `filler-${i}.bin`);
    sheet.drawText(`Page ${i + 1}`, { x: 40, y: 500 });
  }
  await page.goto("/upload");
  await page.locator('input[type="file"][accept*=".pdf"]').setInputFiles({ name: "long.pdf", mimeType: "application/pdf", buffer: Buffer.from(await doc.save()) });
  await expect(page.getByText("Uploaded")).toBeVisible({ timeout: 20_000 });
  await page.getByLabel("Title").fill("A very long scanned handout");
  await page.getByLabel("Description").fill("Six heavy pages used to check the viewer.");
  await page.getByRole("combobox", { name: "Subject" }).fill("Calculus");
  await page.getByRole("option", { name: "Calculus", exact: true }).click();
  await page.getByLabel("Category").selectOption({ index: 1 });
  // One reference is a member, found by a few letters; the other is just a name.
  const references = page.getByRole("combobox", { name: /^References/ });
  await references.fill("@omar");
  await page.getByRole("option", { name: /Omar Sample/ }).click();
  await references.fill("Dr. Rahman");
  await references.press("Enter");
  await expect(page.getByRole("list", { name: "Added references" }).getByRole("listitem")).toHaveCount(2);
  await page.screenshot({ path: "test-results/shots/references.png" });
  await page.getByRole("checkbox").check();
  const part = page.waitForResponse((r) => r.url().includes("preview=1") && r.status() === 206);
  const picture = page.waitForResponse((r) => r.url().endsWith("/preview") && r.request().method() === "PUT");
  await page.getByRole("button", { name: "Publish resource" }).click();
  expect((await part).headers()["content-range"]).toMatch(/^bytes \d+-\d+\/\d+$/);
  await expect(page.getByText("Page 1 of 6")).toBeVisible();

  expect((await picture).status()).toBe(204);
  const address = (await picture).url();

  await expect(page.getByRole("complementary").getByRole("link", { name: "Omar Sample" })).toHaveAttribute("href", /^\/u\//);
  await expect(page.getByRole("complementary").getByText("Dr. Rahman")).toBeVisible();
  // With the file held back, the saved first page is already on screen for another reader.
  const reader = await session(browser, "omar@unote.test");
  await reader.route("**/file?preview=1*", () => {});
  await reader.goto(page.url());
  await expect.poll(() => reader.locator(`img[src$="/preview"]`).evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(300);
  // Once the file arrives, the real page takes the picture's place without any scrolling.
  await reader.unroute("**/file?preview=1*");
  await reader.reload();
  await expect(reader.locator(`img[src$="/preview"]`)).toHaveCount(0);
  await expect.poll(() => reader.locator(`[data-page="1"] canvas`).evaluate((c: HTMLCanvasElement) => c.width)).toBeGreaterThan(300);
  // The library card names them too, with a link that is not swallowed by the card's own.
  await reader.goto("/notes?q=long+scanned+handout");
  const card = reader.locator("article").filter({ hasText: "A very long scanned handout" });
  await expect(card.getByText("With Omar Sample, Dr. Rahman")).toBeVisible();
  await reader.screenshot({ path: "test-results/shots/card_people.png" });
  await card.getByRole("link", { name: "Omar Sample" }).click();
  await expect(reader).toHaveURL(/\/u\/omar_sample$/);
  await reader.goto("/dashboard/notifications");
  await expect(reader.getByRole("link", { name: /added you as a reference on “A very long scanned handout”/ })).toHaveCount(1);
  // Only the uploader or an admin can set it.
  // Asked outside the page, so the refusal is not logged as a console error.
  const refused = await reader.request.put(address, { headers: { Origin: new URL(address).origin }, data: Buffer.from([0xff, 0xd8, 0xff]) });
  expect(refused.status()).toBe(403);
  await reader.context().close();

  await page.getByRole("button", { name: "Full screen" }).click();
  const size = () => page.getByRole("toolbar", { name: "PDF tools" }).evaluate((t) => ({ frame: t.parentElement!.getBoundingClientRect().height, window: window.innerHeight }));
  await expect.poll(async () => { const s = await size(); return Math.abs(s.frame - s.window); }).toBeLessThan(2);
  await page.keyboard.press("ArrowRight");
  await expect(page.getByText("Page 2 of 6")).toBeVisible();
  // Pages scroll as one column, can be jumped to, zoomed, fitted and turned.
  await page.screenshot({ path: "test-results/shots/viewer_full.png" });
  await page.getByRole("textbox", { name: "Page number" }).fill("6");
  await page.getByRole("textbox", { name: "Page number" }).press("Enter");
  await expect(page.getByText("Page 6 of 6")).toBeVisible();
  await expect(page.locator(`[data-page="6"]`)).toBeInViewport();
  await page.getByRole("region", { name: "Document pages" }).evaluate((box) => (box.scrollTop = 0));
  await expect(page.getByText("Page 1 of 6")).toBeVisible();
  const sheet = () => page.locator(`[data-page="1"]`).evaluate((s) => [s.clientWidth, s.clientHeight]);
  const [wide] = await sheet();
  await page.getByRole("button", { name: "Zoom in" }).click();
  await expect.poll(async () => (await sheet())[0]).toBeGreaterThan(wide);
  await page.getByRole("button", { name: "Fit to page" }).click();
  await expect.poll(async () => (await sheet())[1]).toBeLessThan(await page.evaluate(() => window.innerHeight));
  await page.getByRole("button", { name: "Rotate" }).click();
  await expect.poll(async () => { const [w, h] = await sheet(); return w > h; }).toBe(true);
  await expect.poll(() => page.locator(`[data-page="1"]`).evaluate((s) => s.querySelector("canvas")!.width / s.clientWidth)).toBeGreaterThan(1.4);
  await page.getByRole("button", { name: "Exit full screen" }).click();
  await expect(page.getByRole("button", { name: "Full screen" })).toBeVisible();

  // Keep the later counts as they were.
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  await page.getByRole("button", { name: "Delete permanently" }).click();
  await expect(page).toHaveURL(/dashboard/);
  expect((await page.request.get(address)).status()).toBe(404);
});

test("a PDF over the size limit is shrunk to fit, no more than needed", async ({ browser }) => {
  const page = await session(browser, "admin@unote.test");
  await page.goto("/upload");
  // Grainy pictures, like badly lit photos of paper: the hardest kind to shrink.
  const grain = Buffer.from(await page.evaluate(async () => {
    const canvas = document.createElement("canvas");
    [canvas.width, canvas.height] = [2400, 3200];
    const context = canvas.getContext("2d")!;
    const image = context.createImageData(2400, 3200);
    for (let i = 0; i < image.data.length; i += 4) image.data.set([170 + Math.random() * 60, 170 + Math.random() * 60, 160 + Math.random() * 60, 255], i);
    context.putImageData(image, 0, 0);
    return canvas.toDataURL("image/jpeg", 0.97).split(",")[1];
  }), "base64");
  const doc = await PDFDocument.create();
  while (doc.getPageCount() * grain.length < 27 * 1024 * 1024) doc.addPage([540, 720]).drawImage(await doc.embedJpg(grain), { x: 0, y: 0, width: 540, height: 720 });
  await page.locator('input[type="file"][accept*=".pdf"]').setInputFiles({ name: "heavy.pdf", mimeType: "application/pdf", buffer: Buffer.from(await doc.save()) });
  const status = page.getByText(/Uploaded · shrunk from \d+(\.\d)? MB/);
  await expect(status).toBeVisible({ timeout: 50_000 });
  const size = Number(/^([\d.]+) MB/.exec((await status.textContent())!.trim())![1]);
  expect(size).toBeLessThanOrEqual(25);
  expect(size).toBeGreaterThan(13);
});

test("a missing subject can be added while uploading", async ({ browser }) => {
  const page = await session(browser, student.email, student.next);
  await page.goto("/upload");
  await expect(page.getByLabel("Description")).toHaveCSS("resize", "none");
  const subject = page.getByRole("combobox", { name: "Subject" });
  await subject.fill("calc");
  await expect(page.getByRole("option", { name: "Calculus", exact: true })).toBeVisible();
  await subject.fill("Marine   Ecology");
  await page.getByRole("option", { name: "Add “Marine Ecology” as a new subject" }).click();
  await expect(page.getByText("It is added when you publish.")).toBeVisible();

  await page.locator('input[type="file"][accept*=".pdf"]').setInputFiles({ name: "reef.txt", mimeType: "text/plain", buffer: Buffer.from("Coral reefs and tides.") });
  await expect(page.getByText("Uploaded")).toBeVisible();
  await page.getByLabel("Title").fill("Reef ecology revision");
  await page.getByLabel("Description").fill("Short notes on coral reefs, tides and food webs.");
  await page.getByLabel("Category").selectOption({ index: 1 });
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Publish resource" }).click();
  await expect(page).toHaveURL(/\/notes\/reef-ecology/);
  await expect(page.getByText("Marine Ecology").first()).toBeVisible();

  // It is now in the list for the next person, and not offered twice.
  await page.goto("/upload");
  await page.getByRole("combobox", { name: "Subject" }).fill("marine ecology");
  await expect(page.getByRole("listbox", { name: "Subjects" }).getByRole("option")).toHaveCount(1);
  await expect(page.getByRole("option", { name: "Marine Ecology", exact: true })).toBeVisible();
});

test("an announcement reaches members at once, and notifications can be deleted", async ({ browser }) => {
  const [admin, member, other] = [await session(browser, "admin@unote.test"), await session(browser, "maya@unote.test"), await session(browser, "maya@unote.test")];
  await Promise.all([member.goto("/notes"), other.goto("/notes")]);
  await member.waitForTimeout(1500);
  const send = async (message: string, link = "") => {
    await admin.goto("/admin/announce");
    await admin.getByLabel("Message").fill(message);
    await admin.getByLabel("Link").fill(link);
    await admin.getByRole("button", { name: "Send to everyone" }).click();
  };
  await send("Bad link", "javascript:alert(1)");
  await expect(admin.getByText("Start with / or https://")).toBeVisible();
  await send("Exam week: past papers are ready", "/subjects");
  await expect(admin.getByText(/^Sent to \d+ members\.$/)).toBeVisible();
  await expect(admin.getByRole("listitem").filter({ hasText: "Exam week: past papers are ready" })).toBeVisible();
  await expect(member.getByText("Exam week: past papers are ready")).toBeVisible(); // the popup
  await send("Second notice");
  await expect(member.getByText("Second notice")).toBeVisible();

  const bell = (page: Page) => page.getByRole("banner").getByRole("link", { name: /^Notifications/ });
  const panel = member.getByRole("dialog", { name: "Notifications" });
  const row = (text: string) => panel.getByRole("listitem").filter({ hasText: text });
  await bell(member).click();
  await member.screenshot({ path: "test-results/shots/announcement.png" });
  // A short drag springs back; a long one deletes, without opening the link.
  const swipe = async (by: number) => {
    const box = (await row("Second notice").boundingBox())!;
    await member.mouse.move(box.x + 250, box.y + 25);
    await member.mouse.down();
    await member.mouse.move(box.x + 250 - by, box.y + 25, { steps: 6 });
    if (by > 100) await member.screenshot({ path: "test-results/shots/swipe.png" });
    await member.mouse.up();
  };
  await swipe(40);
  await expect(row("Second notice")).toHaveCount(1);
  await swipe(160);
  await expect(row("Second notice")).toHaveCount(0);
  await expect(member).toHaveURL(/\/notes$/);
  await bell(other).click();
  await expect(other.getByRole("dialog", { name: "Notifications" }).getByRole("listitem").filter({ hasText: "Exam week" })).toHaveCount(1);
  await expect(other.getByRole("dialog", { name: "Notifications" }).getByText("Second notice")).toHaveCount(0);

  // Delete all asks once more, and empties the member's other tab too.
  await panel.getByRole("button", { name: "Delete all" }).click();
  await panel.getByRole("button", { name: "Press again to delete all" }).click();
  await expect(panel.getByText("Nothing yet.")).toBeVisible();
  await expect(other.getByRole("dialog", { name: "Notifications" }).getByText("Nothing yet.")).toBeVisible();
  await member.reload();
  await expect(bell(member)).toHaveAccessibleName("Notifications");
  await member.goto("/dashboard/notifications");
  await expect(member.getByText("Nothing yet")).toBeVisible();
  // Members cannot reach the page that sends them.
  await member.goto("/admin/announce");
  await expect(member.getByRole("button", { name: "Send to everyone" })).toHaveCount(0);

  // With the site closed everywhere, a notice waits for the next visit, with its exact date and time.
  await Promise.all([member.context().close(), other.context().close()]);
  await send("Sent while you were away");
  await expect(admin.getByText(/^Sent to \d+ members\.$/)).toBeVisible();
  const sentAt = Date.now();
  const back = await session(browser, "maya@unote.test");
  await expect(bell(back)).toHaveAccessibleName("Notifications, 1 unread");
  await back.goto("/dashboard/notifications");
  const waiting = back.getByRole("main").getByRole("listitem").filter({ hasText: "Sent while you were away" });
  await expect(waiting).toContainText(/ · [A-Z][a-z]{2} \d{1,2}, \d{4}, \d{1,2}:\d{2}\s[AP]M/);
  const shown = (await waiting.locator("time").innerText()).split(" · ")[1].replace(/\s/g, " ");
  expect(Math.abs(await back.evaluate((t) => new Date(t).getTime(), shown) - sentAt)).toBeLessThan(120_000);
});

test("members follow each other and hear about new uploads", async ({ browser }) => {
  const omar = await session(browser, "omar@unote.test");
  const admin = await session(browser, "admin@unote.test");
  await omar.goto("/u/site_admin");
  await omar.getByRole("button", { name: "Follow Sample Admin" }).click();
  await expect(omar.getByRole("button", { name: "Following Sample Admin" })).toBeVisible();
  await expect(omar.getByRole("link", { name: "Followers: 1" })).toBeVisible();
  await omar.screenshot({ path: "test-results/shots/follow.png" });
  await omar.goto("/u/omar_sample");
  await expect(omar.getByRole("button", { name: /^Follow/ })).toHaveCount(0);
  await omar.getByRole("link", { name: "Following: 1" }).click();
  await expect(omar.getByRole("main").getByRole("link", { name: /Sample Admin/ })).toBeVisible();

  await admin.goto("/dashboard/notifications");
  await expect(admin.getByRole("link", { name: /Omar Sample started following you/ })).toHaveAttribute("href", "/u/omar_sample");
  await admin.goto("/upload");
  await admin.locator('input[type="file"][accept*=".pdf"]').setInputFiles({ name: "tips.txt", mimeType: "text/plain", buffer: Buffer.from("Sleep well before exams.") });
  await expect(admin.getByText("· Uploaded")).toBeVisible();
  await admin.getByLabel("Title").fill("Exam week tips");
  await admin.getByLabel("Description").fill("A short list of tips for exam week.");
  await admin.getByRole("combobox", { name: "Subject" }).fill("Calculus");
  await admin.getByRole("option", { name: "Calculus", exact: true }).click();
  await admin.getByLabel("Category").selectOption({ index: 1 });
  await admin.getByRole("checkbox").check();
  await admin.getByRole("button", { name: "Publish resource" }).click();
  await expect(admin).toHaveURL(/\/notes\/exam-week-tips/);
  await omar.goto("/dashboard/notifications");
  await expect(omar.getByRole("link", { name: /Sample Admin shared “Exam week tips”/ })).toHaveCount(1);

  await omar.screenshot({ path: "test-results/shots/notifications_page.png" });
  await omar.getByRole("button", { name: /^Comments/ }).click();
  await expect(omar.getByRole("link", { name: /Sample Admin shared “Exam week tips”/ })).toHaveCount(0);
  await omar.getByRole("button", { name: /^Notes/ }).click();
  await expect(omar.getByRole("link", { name: /Sample Admin shared “Exam week tips”/ })).toHaveCount(1);
  await omar.getByRole("button", { name: /^All/ }).click();
  await omar.setViewportSize({ width: 375, height: 720 });
  expect(await omar.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
  await omar.screenshot({ path: "test-results/shots/notifications_phone.png" });
  // On a phone the dashboard pages sit in one drop-down.
  const pages = omar.getByRole("navigation", { name: "Dashboard" });
  const menu = omar.getByRole("button", { name: /^Dashboard/ });
  await expect(menu).toContainText("Notifications");
  await expect(pages).toBeHidden();
  await menu.click();
  await expect(pages.getByRole("link")).toHaveCount(6);
  await expect(pages.getByRole("link", { name: "Notifications" })).toHaveAttribute("aria-current", "page");
  await omar.waitForTimeout(500); // the opening animation
  await omar.screenshot({ path: "test-results/shots/dashboard_menu.png" });
  await omar.keyboard.press("Escape");
  await expect(pages).toBeHidden();
  await menu.click();
  await pages.getByRole("link", { name: "Saved" }).click();
  await expect(omar).toHaveURL(/\/dashboard\/saved$/);
  await expect(pages).toBeHidden();
  await expect(menu).toContainText("Saved");
  await omar.goBack();
  // Every filter fits on the smallest phones, so the row never needs a scrollbar.
  await omar.setViewportSize({ width: 320, height: 720 });
  expect(await omar.getByRole("group", { name: "Show" }).evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
  await omar.screenshot({ path: "test-results/shots/notifications_small.png" });
  await omar.setViewportSize({ width: 1280, height: 720 });

  // Followed from a note, unfollowed from the list.
  await omar.goto(admin.url().split("?")[0]);
  await expect(omar.getByRole("button", { name: "Following Sample Admin" })).toBeVisible();
  await omar.goto("/u/omar_sample/following");
  await omar.getByRole("button", { name: "Following Sample Admin" }).click();
  await expect(omar.getByText("Not following anyone yet")).toBeVisible();

  const visitor = await session(browser);
  await visitor.goto("/u/site_admin");
  await visitor.getByRole("button", { name: "Follow Sample Admin" }).click();
  await expect(visitor).toHaveURL(/\/login\?next=/);
});

// Tests from here on need nothing made by the ones above, so they run beside them on a site of their own.
test("Unote saves and syncs between two visitors", { tag: "@apart" }, async ({ browser }) => {
  const a = await session(browser);
  await a.goto("/unote");
  await expect(a.getByText("Private link")).toHaveCount(0);
  await expect(a.getByText("Public name")).toHaveCount(0);
  await a.screenshot({ path: "test-results/shots/unote_start.png" });
  await openUnote(a, "Study Group");
  await expect(a).toHaveURL(/\/unote\/study-group$/);
  await a.getByLabel("Page text").fill("Meet at 6pm in the library.");
  await expect(a.getByText("Saved", { exact: true })).toBeVisible();

  const b = await session(browser);
  await openUnote(b, "study group");
  await expect(b.getByLabel("Page text")).toHaveValue("Meet at 6pm in the library.");
  await b.getByLabel("Page text").fill("Moved to 7pm.");
  await expect(a.getByLabel("Page text")).toHaveValue("Moved to 7pm.", { timeout: 10_000 });

  // The QR code carries the page's own address, and fits a phone.
  await a.setViewportSize({ width: 375, height: 720 });
  await a.getByRole("button", { name: "QR code" }).click();
  await expect(a.getByRole("img", { name: "QR code for this page" })).toBeInViewport({ ratio: 1 });
  await expect(a.getByRole("dialog").getByText(a.url())).toBeVisible();
  await a.screenshot({ path: "test-results/shots/qr.png" });
});

test("upload and file APIs refuse abuse", { tag: "@apart" }, async ({ request, baseURL }) => {
  const origin = { origin: baseURL! };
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

test("no page overflows on phone, tablet or laptop, and every internal link resolves", { tag: "@apart" }, async ({ browser }) => {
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

test("Unote keeps both people's text when they type at once", { tag: "@apart" }, async ({ browser }) => {
  const a = await session(browser);
  const b = await session(browser);
  await openUnote(a, "together");
  await a.getByLabel("Page text").fill("Top line\n\nBottom line");
  await expect(a.getByText("Saved", { exact: true })).toBeVisible();
  await openUnote(b, "together");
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

test("Notebook: draw with mouse, pen and finger, type, download and publish", { tag: "@apart" }, async ({ browser }) => {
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

  await page.getByRole("button", { name: "Delete", exact: true }).click();
  await page.getByRole("button", { name: "Delete notebook" }).click();
  await expect(page).toHaveURL(/\/notebook$/);
  await expect(page.getByText("Handwritten graph notes")).toHaveCount(0);
});

test("the side menu reaches every feature on a phone", { tag: "@apart" }, async ({ browser }) => {
  const page = await session(browser);
  await page.setViewportSize({ width: 375, height: 700 });
  await page.goto("/about");
  const menu = page.getByRole("dialog", { name: "Menu" });
  const open = page.getByRole("button", { name: "Open menu" });

  await open.click();
  for (const name of ["Home", "Library", "Notebook", "Unote", "Upload", "Subjects", "Universities"]) {
    await expect(menu.getByRole("link", { name, exact: true })).toBeVisible();
  }
  await page.keyboard.press("Escape");
  await expect(menu).toBeHidden();

  await open.click();
  await menu.getByRole("link", { name: "Notebook", exact: true }).click();
  await expect(page).toHaveURL(/\/notebook$/);
  await expect(menu).toBeHidden();

  await open.click();
  await menu.getByRole("searchbox").fill("calculus");
  await menu.getByRole("searchbox").press("Enter");
  await expect(page).toHaveURL(/\/notes\?q=calculus/);
  await expect(menu).toBeHidden();

  // The page behind stays still while the menu is open, and scrolls again once it is closed.
  await page.goto("/terms");
  const at = () => page.evaluate(() => Math.round(window.scrollY));
  await page.mouse.move(180, 400);
  await page.mouse.wheel(0, 500);
  await expect.poll(at).toBeGreaterThan(300);
  await page.waitForTimeout(400);
  const before = await at();
  await open.click();
  for (let i = 0; i < 6; i++) await page.mouse.wheel(0, 600);
  await page.waitForTimeout(500);
  expect(await at()).toBe(before);
  await menu.getByRole("button", { name: "Close menu" }).click();
  await expect(menu).toBeHidden();
  expect(await at()).toBe(before);
  await page.mouse.wheel(0, 400);
  await expect.poll(at).toBeGreaterThan(before + 200);
});

test("the side menu opens with a swipe to the right and closes with one to the left", { tag: "@apart" }, async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 375, height: 700 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  watch(page);
  const cdp = await context.newCDPSession(page);
  const menu = page.getByRole("dialog", { name: "Menu" });
  const send = (type: "touchStart" | "touchMove" | "touchEnd", x = 0, y = 0) =>
    cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y, id: 1 }] });
  /** A slow drag, so only the distance decides. `hold` runs before the finger lifts. */
  const swipe = async (from: [number, number], to: [number, number], hold?: () => Promise<void>) => {
    await send("touchStart", ...from);
    for (let i = 1; i <= 10; i++) {
      await send("touchMove", from[0] + ((to[0] - from[0]) * i) / 10, from[1] + ((to[1] - from[1]) * i) / 10);
      await page.waitForTimeout(30);
    }
    await hold?.();
    await send("touchEnd");
    await page.waitForTimeout(400);
  };
  const left = () => menu.evaluate((el) => Math.round(el.getBoundingClientRect().left));

  await page.goto("/terms");
  await page.waitForLoadState("networkidle");
  // It follows the finger, then opens fully.
  await swipe([100, 400], [280, 410], async () => {
    expect(await left()).toBeGreaterThan(-230);
    expect(await left()).toBeLessThan(-150);
    await page.screenshot({ path: "test-results/shots/menu_swipe.png" });
  });
  await expect(menu).toBeVisible();
  expect(await left()).toBe(0);
  await page.screenshot({ path: "test-results/shots/menu_open.png" });
  // The wrong way does nothing; the right way closes it, even over a link, without following it.
  await swipe([100, 500], [280, 500]);
  await expect(menu).toBeVisible();
  const link = (await menu.getByRole("link", { name: "Library", exact: true }).boundingBox())!;
  await swipe([link.x + 60, link.y + 15], [link.x - 120, link.y + 15]);
  await expect(menu).toBeHidden();
  await expect(page).toHaveURL(/\/terms$/);
  // A short swipe springs back, a swipe to the left does nothing, and up and down still scrolls the page.
  await swipe([100, 400], [150, 400]);
  await expect(menu).toBeHidden();
  await swipe([280, 400], [100, 400]);
  await expect(menu).toBeHidden();
  expect(await page.evaluate(() => scrollY)).toBe(0);
  await swipe([180, 500], [200, 200]);
  await expect(menu).toBeHidden();
  expect(await page.evaluate(() => scrollY)).toBeGreaterThan(150);
  // Buttons work after swiping, and a link leaves the menu ready for next time.
  await page.getByRole("button", { name: "Open menu" }).tap();
  await expect.poll(left).toBe(0);
  await menu.getByRole("link", { name: "Notebook", exact: true }).tap();
  await expect(page).toHaveURL(/\/notebook$/);
  await expect(menu).toBeHidden();
  // Drawing in the notebook, or typing in a box, is never taken for a swipe.
  await page.goto("/notebook/new");
  await page.waitForLoadState("networkidle");
  const sheet = (await page.getByRole("img", { name: "Page 1" }).boundingBox())!;
  await swipe([60, sheet.y + 80], [280, sheet.y + 80]);
  await expect(menu).toBeHidden();
  await page.goto("/unote");
  await page.waitForLoadState("networkidle");
  const box = (await page.getByLabel("Page name").boundingBox())!;
  await swipe([box.x + 20, box.y + 15], [box.x + 220, box.y + 15]);
  await expect(menu).toBeHidden();
  await context.close();
});

test("photos taken on a phone become a PDF resource", { tag: "@apart" }, async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 800 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  watch(page);
  await page.goto("/login");
  await page.getByLabel("Email").fill("maya@unote.test");
  await page.getByLabel("Password").fill(demoPassword);
  await page.getByRole("button", { name: "Log in" }).click();
  await page.waitForURL(/dashboard/);
  await page.goto("/upload");

  // One portrait and one landscape picture, drawn by the browser itself.
  const photo = async (name: string, width: number, height: number) => ({
    name,
    mimeType: "image/png",
    buffer: Buffer.from(await page.evaluate(([w, h]) => {
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      canvas.getContext("2d")!.fillRect(20, 20, w / 2, h / 4);
      return canvas.toDataURL("image/png").split(",")[1];
    }, [width, height]), "base64"),
  });

  await expect(page.getByText("Take a photo of your notes")).toBeVisible();
  await page.getByLabel("Take a photo of your notes").setInputFiles(await photo("first.png", 900, 1200));
  await expect(page.getByText("1 page from photos")).toBeVisible();
  await page.getByLabel("Add page").setInputFiles([await photo("second.png", 2600, 1300), await photo("extra.png", 100, 100)]);
  await page.getByRole("button", { name: "Remove page 3" }).click();
  await page.getByRole("button", { name: "Use these 2 pages" }).click();
  await expect(page.getByText("photo-notes.pdf")).toBeVisible();
  await expect(page.getByText("· Uploaded")).toBeVisible();

  await page.getByLabel("Title").fill("Photographed statistics notes");
  await page.getByLabel("Description").fill("Two photographed pages of handwritten statistics notes.");
  await page.getByRole("combobox", { name: "Subject" }).fill("Calculus");
  await page.getByRole("option", { name: "Calculus", exact: true }).click();
  await page.getByLabel("Category").selectOption({ label: "Lecture notes" });
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Publish resource" }).click();
  await expect(page).toHaveURL(/\/notes\/photographed-statistics/);
  await expect(page.getByText("Page 1 of 2")).toBeVisible();
});

test("Notebook: code being typed wraps exactly where it is drawn", { tag: "@apart" }, async ({ browser }) => {
  const page = await session(browser);
  for (const width of [360, 414, 700, 1000, 1366]) {
    await page.setViewportSize({ width, height: 1400 });
    await page.goto("/notebook/new");
    await page.getByRole("button", { name: "Write code", exact: true }).click();
    const box = (await page.getByRole("img", { name: "Page 1" }).boundingBox())!;
    await page.mouse.click(box.x + 20, box.y + 40);
    const area = page.getByLabel("Code on page");
    // Full rows of letters: breaking even one letter early would need an extra row.
    const extra = await area.evaluate(async (el: HTMLTextAreaElement) => {
      await document.fonts.load('400 16px "JetBrains Mono Variable"', "a");
      const style = getComputedStyle(el);
      const columns = Math.floor(parseFloat(style.width) / (parseFloat(style.fontSize) * 0.6));
      const probe = el.cloneNode() as HTMLTextAreaElement;
      probe.value = "a".repeat(columns * 6);
      probe.style.height = "1px";
      el.parentElement!.append(probe);
      const rows = probe.scrollHeight / parseFloat(style.lineHeight);
      probe.remove();
      return Math.round(rows) - 6;
    });
    expect(extra, `extra rows at ${width}px`).toBe(0);
    await page.evaluate(() => localStorage.clear());
  }
});

test("Notebook: code, fonts, shapes, moving and paper", { tag: "@apart" }, async ({ browser }) => {
  const page = await session(browser, "maya@unote.test");
  await page.setViewportSize({ width: 1280, height: 1300 });
  await page.goto("/notebook/new");
  const sheet = page.getByRole("img", { name: "Page 1" });
  const tool = (name: string) => page.getByRole("button", { name, exact: true });
  const choose = async (picker: string, option: string) => {
    await page.getByRole("combobox", { name: picker, exact: true }).click();
    await page.getByRole("option", { name: option, exact: true }).click();
    // Playwright may scroll the page to reach an option, which would move the paper under later clicks.
    await page.evaluate(() => scrollTo({ top: 0, behavior: "instant" }));
  };
  const draft = () => page.evaluate(() => JSON.parse(localStorage.getItem("notebook:draft") ?? "{}").pages?.[0] ?? []);
  const last = async () => (await draft()).at(-1);
  const box = (await sheet.boundingBox())!;
  const drag = async (x0: number, y0: number, x1: number, y1: number) => {
    await page.mouse.move(box.x + x0, box.y + y0);
    await page.mouse.down();
    await page.mouse.move(box.x + x1, box.y + y1, { steps: 4 });
    await page.mouse.up();
  };

  // Changing the style while typing keeps the text box open and restyles it.
  await tool("Type text").click();
  await page.mouse.click(box.x + 60, box.y + 40);
  await page.getByLabel("Text on page").fill("Chapter one");
  await choose("Font", "Caveat");
  await tool("Bold").click();
  await choose("Text size", "42");
  await tool("Purple").click();
  await expect(page.getByLabel("Text on page")).toHaveValue("Chapter one");
  await tool("Write code").click();
  await expect.poll(last).toMatchObject({ k: "t", text: "Chapter one", font: "caveat", bold: true, size: 42, color: "#7c3a8c" });

  await choose("Language", "Python");
  await page.mouse.click(box.x + 60, box.y + 140);
  await page.keyboard.type("def add(a, b):");
  await page.keyboard.press("Enter"); // indents by itself after a colon
  await page.keyboard.type("return a + b  # sum");
  await page.screenshot({ path: "test-results/shots/code_typing.png" });
  await page.keyboard.press("Escape");
  await expect.poll(last).toMatchObject({ k: "c", lang: "python", text: "def add(a, b):\n    return a + b  # sum" });

  await tool("Shapes").click();
  await choose("Shape", "Rectangle");
  await drag(60, 320, 200, 380);
  await expect.poll(async () => (await draft()).length).toBe(3);
  const before = await last();
  await tool("Select and move").click();
  await drag(130, 320, 180, 350);
  await expect.poll(async () => (await last()).pts[0] - before.pts[0]).toBeGreaterThan(40);
  await page.keyboard.press("Control+z");
  await expect.poll(async () => (await last()).pts[0]).toBe(before.pts[0]);

  await choose("Paper", "Grid paper");
  await expect.poll(async () => (await draft())[0]).toEqual({ k: "p", paper: "grid" });
  await tool("Duplicate page").click();
  await expect(page.getByText("Page 2 of 2")).toBeVisible();
  await tool("Delete page").click();
  await expect(page.getByText("Page 1 of 1")).toBeVisible();

  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "PNG" }).click();
  expect((await download).suggestedFilename()).toBe("notebook-page-1.png");
  await page.screenshot({ path: "test-results/shots/notebook_tools.png" });

  await page.getByLabel("Notebook title").fill("Python functions");
  await page.getByRole("button", { name: "Publish" }).click();
  await expect(page).toHaveURL(/\/notebook\/[0-9a-f-]{36}$/);
  const visitor = await session(browser);
  await visitor.goto(page.url());
  await expect(visitor.getByRole("img", { name: "Page 1" })).toContainText("def add(a, b):");
  await visitor.screenshot({ path: "test-results/shots/notebook_view.png" });
});

test("login and sign-up fit every screen and lead to each other", { tag: "@apart" }, async ({ browser }) => {
  const page = await session(browser);
  for (const width of [320, 375, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    for (const route of ["/login", "/register", "/forgot-password"]) {
      await page.goto(route);
      await expect(page.getByText("Write it once. Help everyone.")).toHaveCount(0);
      await expect(page.getByRole("navigation", { name: "Footer" })).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `${route} at ${width}px`).toBe(0);
      if (width === 375 || width === 1440) {
        await page.waitForTimeout(450); // the form fades in
        await page.screenshot({ path: `test-results/shots/auth_${width}${route.replace("/", "_")}.png`, fullPage: true });
      }
    }
  }
  await page.goto("/login?next=/upload");
  const tabs = page.getByRole("navigation", { name: "Account" });
  await tabs.getByRole("link", { name: "Sign up" }).click();
  await expect(page.getByRole("heading", { name: "Create your account" })).toBeVisible();
  await tabs.getByRole("link", { name: "Log in" }).click();
  await expect(page).toHaveURL(/\/login\?next=%2Fupload/);
  await page.getByLabel("Email").fill("maya@unote.test");
  await page.getByLabel("Password").fill(demoPassword);
  await page.getByRole("button", { name: "Log in" }).click();
  await expect(page).toHaveURL(/\/upload/);
});

test("Notebook: select, cut, copy and paste", { tag: "@apart" }, async ({ browser }) => {
  const page = await session(browser);
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.setViewportSize({ width: 1280, height: 1300 });
  await page.goto("/notebook/new");
  const tool = (name: string) => page.getByRole("button", { name, exact: true });
  const items = (index = 0) => page.evaluate((i) => (JSON.parse(localStorage.getItem("notebook:draft") ?? "{}").pages?.[i] ?? []) as Array<{ k: string; text?: string; font?: string; pts?: number[] }>, index);
  const count = (n: number, index = 0) => expect.poll(async () => (await items(index)).length).toBe(n);
  const box = (await page.getByRole("img", { name: "Page 1" }).boundingBox())!;
  const drag = async (x0: number, y0: number, x1: number, y1: number) => {
    await page.mouse.move(box.x + x0, box.y + y0);
    await page.mouse.down();
    await page.mouse.move(box.x + x1, box.y + y1, { steps: 4 });
    await page.mouse.up();
  };

  await expect(tool("Copy")).toBeDisabled();
  await drag(60, 60, 200, 80);
  await drag(60, 110, 200, 130);
  await tool("Type text").click();
  await page.mouse.click(box.x + 60, box.y + 200);
  await page.getByLabel("Text on page").fill("Copy these words");
  await tool("Select and move").click();
  await count(3);

  // A box around everything selects all three; pasting adds them again.
  await drag(20, 20, 400, 260);
  await page.screenshot({ path: "test-results/shots/notebook_select.png" });
  await tool("Copy").click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe("Copy these words");
  await tool("Paste").click();
  await count(6);
  await page.keyboard.press("Delete");
  await count(3);

  // Cut from one page, paste on the next.
  await page.keyboard.press("Control+a");
  await page.keyboard.press("Control+x");
  await count(0);
  await tool("Add page").click();
  await page.keyboard.press("Control+v");
  await count(3, 1);

  // Words copied in another program arrive as text, and selected text can be restyled.
  await page.evaluate(() => navigator.clipboard.writeText("From somewhere else"));
  await tool("Paste").click();
  await count(4, 1);
  await page.getByRole("combobox", { name: "Font", exact: true }).click();
  await page.waitForTimeout(300);
  await page.screenshot({ path: "test-results/shots/notebook_fonts.png" });
  await page.getByRole("option", { name: "Homemade Apple" }).click();
  await expect.poll(async () => (await items(1)).at(-1)).toMatchObject({ text: "From somewhere else", font: "apple" });

  // While typing, the buttons act on the words themselves.
  await tool("Type text").click();
  await page.evaluate(() => scrollTo({ top: 0, behavior: "instant" }));
  await page.mouse.click(box.x + 60, box.y + 600);
  await page.getByLabel("Text on page").fill("half");
  await page.keyboard.press("Control+a");
  await tool("Copy").click();
  await page.keyboard.press("End");
  await tool("Paste").click();
  await expect(page.getByLabel("Text on page")).toHaveValue("halfhalf");

  // The lists also work from the keyboard.
  await page.keyboard.press("Escape");
  const size = page.getByRole("combobox", { name: "Text size", exact: true });
  await size.focus();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Enter");
  await expect(size).toHaveText("32");
  await size.click();
  await page.waitForTimeout(300);
  await page.screenshot({ path: "test-results/shots/notebook_sizes.png" });
});

test("Notebook: hold to move, resize, and lock in place", { tag: "@apart" }, async ({ browser }) => {
  const page = await session(browser);
  await page.setViewportSize({ width: 1280, height: 1300 });
  await page.goto("/notebook/new");
  // Only the links are shown under the notebook; other pages keep the panel.
  await expect(page.getByRole("navigation", { name: "Footer" })).toBeVisible();
  await expect(page.getByText("Write it once. Help everyone.")).toHaveCount(0);

  const tool = (name: string) => page.getByRole("button", { name, exact: true });
  type Saved = { k: string; x: number; y: number; w?: number; locked?: boolean };
  const items = () => page.evaluate(() => (JSON.parse(localStorage.getItem("notebook:draft") ?? "{}").pages?.[0] ?? []) as Saved[]);
  const first = async () => (await items())[0];
  const box = (await page.getByRole("img", { name: "Page 1" }).boundingBox())!;
  const at = (x: number, y: number) => [box.x + x, box.y + y] as const;
  const drag = async (from: readonly [number, number], to: readonly [number, number], hold = 0) => {
    await page.mouse.move(...from);
    await page.mouse.down();
    if (hold) await page.waitForTimeout(hold);
    await page.mouse.move(...to, { steps: 5 });
    await page.mouse.up();
  };

  // While typing, the window moves by its title bar and the text stays.
  await tool("Write code").click();
  await page.mouse.click(...at(40, 60));
  await page.keyboard.type("int a;");
  await drag(at(300, 58), at(340, 258));
  await expect(page.getByLabel("Code on page")).toHaveValue("int a;");
  await page.keyboard.press("Escape");
  await expect.poll(async () => (await first())?.y).toBeGreaterThan(280);
  const placed = await first();

  // Holding it with the pen picks it up instead of drawing.
  await tool("Pen").click();
  const grab = at(placed.x * 0.768 + 120, placed.y * 0.768 + 50);
  await drag(grab, [grab[0] + 60, grab[1] + 150], 550);
  await expect.poll(async () => (await first()).y).toBeGreaterThan(placed.y + 150);
  expect(await items()).toHaveLength(1);
  const moved = await first();
  await page.screenshot({ path: "test-results/shots/notebook_hold.png" });

  // Locked, it cannot be moved, erased or deleted.
  await tool("Lock in place").click();
  await expect.poll(async () => (await first()).locked).toBe(true);
  await page.screenshot({ path: "test-results/shots/notebook_lock.png" });
  const held = [grab[0] + 60, grab[1] + 150] as const;
  await drag(held, [held[0], held[1] - 200], 550);
  await expect(page.getByText("This is locked in place").first()).toBeVisible();
  await tool("Eraser").click();
  await page.mouse.click(...held);
  await tool("Select and move").click();
  await page.mouse.click(...held);
  await page.keyboard.press("Delete");
  await page.waitForTimeout(400);
  expect(await first()).toMatchObject({ x: moved.x, y: moved.y, locked: true });

  // Unlocked, its right edge changes the width.
  await tool("Unlock").click();
  await expect.poll(async () => (await first()).locked).toBeUndefined();
  const now = await first();
  const edge = at((now.x + Math.min(now.w!, 980 - now.x)) * 0.768, now.y * 0.768 + 61);
  await drag(edge, [edge[0] - 200, edge[1]]);
  await expect.poll(async () => (await first()).w).toBeLessThan(now.w! - 150);

  // The big closing panel belongs to the homepage only.
  await page.goto("/about");
  await expect(page.getByText("Write it once. Help everyone.")).toHaveCount(0);
  await page.goto("/");
  await expect(page.getByText("Write it once. Help everyone.")).toBeVisible();
});

test("Unote shows typing on the other device almost at once, with the writer's cursor", { tag: "@apart" }, async ({ browser }) => {
  const writer = await session(browser);
  const reader = await session(browser);
  for (const page of [writer, reader]) await openUnote(page, "quick-sync");
  await writer.getByLabel("Page text").pressSequentially("Hello ");
  await expect(reader.getByLabel("Page text")).toHaveValue("Hello ", { timeout: 6000 });

  // Once both are connected, each word must arrive well within a second.
  for (const word of ["from ", "my ", "phone"]) {
    const started = Date.now();
    await writer.getByLabel("Page text").pressSequentially(word);
    const soFar = await writer.getByLabel("Page text").inputValue();
    await expect(reader.getByLabel("Page text")).toHaveValue(soFar, { timeout: 3000 });
    expect(Date.now() - started).toBeLessThan(1500);
  }
  await expect(reader.getByTestId("peer-caret").getByText("typing")).toBeVisible();
  await expect(writer.getByTestId("peer-caret")).toHaveCount(0);
  await reader.screenshot({ path: "test-results/shots/unote_cursor.png" });
  await expect(writer.getByText("Saved", { exact: true })).toBeVisible();
  await reader.reload();
  await expect(reader.getByLabel("Page text")).toHaveValue("Hello from my phone");
});

test("older Unote pages keep working, and new names need a PIN", { tag: "@apart" }, async ({ browser }) => {
  const owner = await session(browser);
  await oldPrivateUnote(owner, "arif", "only for my friends");
  const link = owner.url();
  const friend = await session(browser);
  await friend.goto(link);
  await expect(friend.getByLabel("Page text")).toHaveValue("only for my friends");
  await owner.goto("/unote");
  await expect(owner.getByRole("link", { name: /^arif/ })).toBeVisible();

  // An unused name offers to start the page, and cannot be written to without a PIN.
  const stranger = await session(browser);
  await stranger.goto("/unote/arif");
  await expect(stranger.getByText("There is no page with this name yet.")).toBeVisible();
  await expect(stranger.getByLabel("Page text")).toHaveCount(0);
  const write = await stranger.request.post("/api/unote/arif", { headers: { origin: new URL(link).origin }, data: { content: "open", base: 0, writer: { id: "abcdefgh12", caret: 0 } } });
  expect(write.status()).toBe(403);
  await stranger.getByLabel("6-digit PIN").fill("905172");
  await stranger.getByRole("button", { name: "Make this page" }).click();
  await expect(stranger.getByLabel("Page text")).toHaveValue("");

  // An old public page still opens by name and can be copied to a private link.
  await stranger.goto("/unote/old-public-page");
  await stranger.getByLabel("Page text").fill("started in public");
  await stranger.getByRole("button", { name: "Make a private copy" }).click();
  await expect(stranger).toHaveURL(/\/unote\/old-public-page--[a-z0-9]{16}$/);
  await expect(stranger.getByLabel("Page text")).toHaveValue("started in public");
});

test("visitors can read a resource but need an account to download it", { tag: "@apart" }, async ({ browser }) => {
  const visitor = await session(browser);
  await visitor.goto("/notes");
  await visitor.locator("article a").filter({ hasText: "CPU scheduling algorithms compared" }).click();
  await expect(visitor.getByText("Page 1 of 1")).toBeVisible(); // the preview still works
  await expect(visitor.getByRole("link", { name: "Download", exact: true })).toHaveCount(0);
  await visitor.getByRole("link", { name: "Log in to download" }).click();
  await expect(visitor).toHaveURL(/\/login\?next=/);

  const member = await session(browser, "maya@unote.test");
  await member.goto("/notes?q=CPU+scheduling");
  await member.locator("article a").first().click();
  const file = await member.getByRole("link", { name: "Download", exact: true }).getAttribute("href");
  expect((await member.request.get(file!)).headers()["content-disposition"]).toContain("attachment");

  // The address of the file itself does not get a visitor around it.
  for (const url of [file!, file!.split("?")[0]]) {
    const response = await visitor.request.get(url, { maxRedirects: 0 });
    expect(response.status(), url).toBeGreaterThanOrEqual(300);
    expect(response.headers()["location"]).toContain("/login");
  }
  expect((await visitor.request.get(`${file!.split("?")[0]}?preview=1`)).status()).toBe(200);
});

test("the maker of a private Unote page can take access back", { tag: "@apart" }, async ({ browser }) => {
  const owner = await session(browser);
  await oldPrivateUnote(owner, "study", "for the group");
  const old = owner.url();

  const friend = await session(browser);
  await friend.goto(old);
  await expect(friend.getByLabel("Page text")).toHaveValue("for the group");
  await expect(friend.getByRole("button", { name: "Revoke access" })).toHaveCount(0);

  await owner.getByRole("button", { name: "Revoke access" }).click();
  await owner.getByRole("button", { name: "Revoke and get a new link" }).click();
  await expect(owner).not.toHaveURL(old);
  await expect(owner).toHaveURL(/\/unote\/study--[a-z0-9]{16}$/);
  await expect(owner.getByLabel("Page text")).toHaveValue("for the group");

  // The friend's open page closes by itself, and the old link stays closed.
  await expect(friend.getByRole("heading", { name: "Access removed" })).toBeVisible({ timeout: 8000 });
  await friend.reload();
  await expect(friend.getByRole("heading", { name: "Access removed" })).toBeVisible();
  await expect(friend.getByText("for the group")).toHaveCount(0);
  const written = await friend.request.post(old.replace("/unote/", "/api/unote/"), {
    headers: { origin: new URL(old).origin },
    data: { content: "again", base: 0, writer: { id: "abcdefgh12", caret: 0 } },
  });
  expect(await written.json()).toEqual({ status: "revoked" });
});

test("a short Unote link opens only with its PIN or QR code", { tag: "@apart" }, async ({ browser }) => {
  const owner = await session(browser);
  await owner.goto("/unote");
  await owner.getByLabel("Page name").fill("Sabbir Notes");
  await owner.screenshot({ path: "test-results/shots/pin_start.png" });
  await owner.getByLabel("6-digit PIN").fill("123456");
  await owner.getByRole("button", { name: "Open page" }).click();
  await expect(owner.getByText("too easy to guess")).toBeVisible();
  await owner.getByLabel("6-digit PIN").fill("482915");
  await owner.getByRole("button", { name: "Open page" }).click();
  await expect(owner).toHaveURL(/\/unote\/sabbir-notes$/);
  await owner.getByLabel("Page text").fill("exam on Sunday");
  await expect(owner.getByText("Saved", { exact: true })).toBeVisible();
  const link = owner.url();
  const api = link.replace("/unote/", "/api/unote/");

  // Without the PIN neither the page nor its API gives anything away or accepts anything.
  const friend = await session(browser);
  await friend.goto(link);
  await expect(friend.getByLabel("6-digit PIN")).toBeVisible();
  await friend.screenshot({ path: "test-results/shots/pin_gate.png" });
  expect(await friend.content()).not.toContain("exam on Sunday");
  const read = await friend.request.get(`${api}?rev=0&now`);
  expect([read.status(), await read.json()]).toEqual([401, { status: "locked" }]);
  const write = await friend.request.post(api, { headers: { origin: new URL(link).origin }, data: { content: "mine", base: 0, writer: { id: "abcdefgh12", caret: 0 } } });
  expect(write.status()).toBe(401);
  await friend.getByLabel("6-digit PIN").fill("482916");
  await friend.getByRole("button", { name: "Open page" }).click();
  await expect(friend.getByText("That PIN is not right.")).toBeVisible();
  await friend.getByLabel("6-digit PIN").fill("482915");
  await friend.getByRole("button", { name: "Open page" }).click();
  await expect(friend.getByLabel("Page text")).toHaveValue("exam on Sunday");
  await expect(friend.getByRole("button", { name: "Change PIN" })).toHaveCount(0);
  await friend.reload();
  await expect(friend.getByLabel("Page text")).toHaveValue("exam on Sunday");

  // The name cannot be taken over by someone who does not know the PIN.
  const other = await session(browser);
  await other.goto("/unote");
  await other.getByLabel("Page name").fill("sabbir notes");
  await other.getByLabel("6-digit PIN").fill("905172");
  await other.getByRole("button", { name: "Open page" }).click();
  await expect(other.getByText("already used, and that is not its PIN")).toBeVisible();

  // Reads the drawn QR code's key the way a phone would open it: the page opens with no PIN and a clean address.
  const key = (await friend.context().cookies()).find((c) => c.name === "unote_pin_sabbir-notes")!.value;
  const phone = await session(browser);
  await phone.goto(`${link}#k=${key}`);
  await expect(phone.getByLabel("Page text")).toHaveValue("exam on Sunday");
  expect(phone.url()).toBe(link);

  // A new PIN shuts out open tabs, old cookies and old QR codes, but not the owner.
  await owner.getByRole("button", { name: "Change PIN" }).click();
  await owner.getByLabel("New 6-digit PIN").fill("730264");
  await owner.getByRole("button", { name: "Save new PIN" }).click();
  await expect(friend.getByLabel("6-digit PIN")).toBeVisible({ timeout: 10_000 });
  await expect(phone.getByLabel("6-digit PIN")).toBeVisible({ timeout: 10_000 });
  await phone.goto("/unote");
  await phone.goto(`${link}#k=${key}`);
  await expect(phone.getByLabel("6-digit PIN")).toBeVisible();
  await owner.reload();
  await expect(owner.getByLabel("Page text")).toHaveValue("exam on Sunday");

  // Guessing stops being answered, even with the right PIN.
  for (let i = 0; i < 8; i++) {
    await phone.getByLabel("6-digit PIN").fill(`11223${i}`);
    await phone.getByRole("button", { name: "Open page" }).click();
    await expect(phone.getByRole("button", { name: "Open page" })).toBeEnabled();
  }
  await phone.getByLabel("6-digit PIN").fill("730264");
  await phone.getByRole("button", { name: "Open page" }).click();
  await expect(phone.getByText("Too many wrong tries")).toBeVisible();

  // An existing long link can be moved to a short one.
  await oldPrivateUnote(owner, "moving", "keep this");
  const long = owner.url();
  await owner.getByRole("button", { name: "Short link + PIN" }).click();
  await owner.getByRole("dialog").getByLabel("6-digit PIN").fill("615038");
  await owner.getByRole("button", { name: "Move to short link" }).click();
  await expect(owner).toHaveURL(/\/unote\/moving$/);
  await expect(owner.getByLabel("Page text")).toHaveValue("keep this");
  await owner.screenshot({ path: "test-results/shots/pin_page.png" });
  await owner.goto(long);
  await expect(owner.getByRole("heading", { name: "Access removed" })).toBeVisible();
});

test("a member's username is their own Unote page, with a PIN they can reset by email", { tag: "@apart" }, async ({ browser }) => {
  const link = "/unote/omar_sample";
  const visitor = await session(browser);
  await visitor.goto(link);
  await expect(visitor.getByText("This name belongs to a member")).toBeVisible();
  await expect(visitor.getByLabel("Page text")).toHaveCount(0);
  const origin = new URL(visitor.url()).origin;
  const write = await visitor.request.post("/api/unote/omar_sample", { headers: { origin }, data: { content: "mine", base: 0, writer: { id: "abcdefgh12", caret: 0 } } });
  expect(write.status()).toBe(403);
  await visitor.goto("/unote");
  await visitor.getByLabel("Page name").fill("omar_sample");
  await visitor.getByLabel("6-digit PIN").fill("905172");
  await visitor.getByRole("button", { name: "Open page" }).click();
  await expect(visitor.getByText("only they can use it")).toBeVisible();

  const omar = await session(browser, "omar@unote.test");
  await omar.goto("/unote");
  await omar.screenshot({ path: "test-results/shots/unote_mine.png" });
  await omar.getByRole("link", { name: "Set up" }).click();
  await expect(omar).toHaveURL(/omar_sample$/);
  await omar.getByLabel("6-digit PIN").fill("482915");
  await omar.getByRole("button", { name: "Set up my page" }).click();
  await omar.getByLabel("Page text").fill("Omar's plan");
  await expect(omar.locator("#main").getByText("Saved", { exact: true })).toBeVisible();

  // It is his on another device too, and theirs only with the PIN.
  const laptop = await session(browser);
  await laptop.goto(link);
  await expect(laptop.getByLabel("6-digit PIN")).toBeVisible();
  for (let i = 0; i < 9; i++) {
    await laptop.getByLabel("6-digit PIN").fill(`11223${i}`);
    await laptop.getByRole("button", { name: "Open page" }).click();
    await expect(laptop.getByRole("button", { name: "Open page" })).toBeEnabled();
  }
  await expect(laptop.getByText("Too many wrong tries")).toBeVisible();

  // Forgotten: only the account's own email gets a link, and the answer never says which it was.
  const outbox = () => { try { return readFileSync(".data/e2e-apart/outbox.log", "utf8"); } catch { return ""; } };
  for (const email of ["maya@unote.test", "omar@unote.test"]) {
    await laptop.goto(link);
    await laptop.getByRole("link", { name: "Forgot PIN?" }).click();
    await expect(laptop.getByLabel("Unote page name")).toHaveValue("omar_sample");
    await laptop.getByLabel("Email").fill(email);
    await laptop.getByRole("button", { name: "Send reset link" }).click();
    await expect(laptop.getByText("a reset link is on its way")).toBeVisible();
  }
  // Sent after the answer, so that its timing gives nothing away either.
  await expect.poll(outbox).toContain("reset-pin?token=");
  expect(outbox()).not.toContain("maya@unote.test");
  const reset = outbox().match(/http\S+reset-pin\?token=\S+/g)!;
  expect(reset).toHaveLength(1);
  await laptop.goto(reset[0]);
  await laptop.getByLabel("New 6-digit PIN").fill("730264");
  await laptop.screenshot({ path: "test-results/shots/pin_reset.png" });
  await laptop.getByRole("button", { name: "Save new PIN" }).click();
  await expect(laptop.getByLabel("Page text")).toHaveValue("Omar's plan");
  await laptop.goto(reset[0]);
  await laptop.getByLabel("New 6-digit PIN").fill("615038");
  await laptop.getByRole("button", { name: "Save new PIN" }).click();
  await expect(laptop.getByText("invalid or has expired")).toBeVisible();

  // The block from wrong tries is lifted, and the new PIN works for a friend.
  await visitor.goto(link);
  await visitor.getByLabel("6-digit PIN").fill("730264");
  await visitor.getByRole("button", { name: "Open page" }).click();
  await expect(visitor.getByLabel("Page text")).toHaveValue("Omar's plan");
  await omar.goto("/dashboard/notifications");
  await expect(omar.getByRole("link", { name: /PIN of your Unote page “omar_sample” was reset/ })).toBeVisible();
});

test("visitors vote once per device and can report, but need an account to publish", { tag: "@apart" }, async ({ browser }) => {
  const visitor = await session(browser);
  await visitor.goto("/notes?q=CPU+scheduling");
  const href = (await visitor.locator("article h3 a").first().getAttribute("href"))!;
  const votes = (page: Page) => page.getByRole("group", { name: "Votes on this resource" });
  const press = (page: Page, name: RegExp) => votes(page).getByRole("button", { name }).click();
  const shows = async (page: Page, up: number, down: number) => {
    await expect(votes(page).getByRole("button", { name: `Upvote, ${up}` })).toBeEnabled();
    await expect(votes(page).getByRole("button", { name: `Downvote, ${down}` })).toBeEnabled();
  };
  await visitor.goto(href);
  await press(visitor, /^Upvote/);
  await shows(visitor, 1, 0);
  await visitor.reload();
  await expect(votes(visitor).getByRole("button", { name: "Upvote, 1" })).toHaveAttribute("aria-pressed", "true");
  await press(visitor, /^Downvote/); // changes the vote, does not add one
  await shows(visitor, 0, 1);
  await press(visitor, /^Upvote/);
  await shows(visitor, 1, 0);

  const second = await session(browser);
  await second.goto(href);
  await press(second, /^Upvote/);
  await shows(second, 2, 0);

  // Logging in on a device that has voted moves the vote to the account, and logging out frees nothing.
  const login = async (email: string) => {
    await second.goto("/login");
    await second.getByLabel("Email").fill(email);
    await second.getByLabel("Password").fill(demoPassword);
    await second.getByRole("button", { name: "Log in" }).click();
    await second.waitForURL(/dashboard/);
    await second.goto(href);
  };
  const logout = async () => {
    await second.getByRole("button", { name: "Account menu" }).click();
    await second.getByRole("button", { name: "Log out" }).click();
    await second.waitForURL(/\/($|\?)/);
    await second.goto(href);
  };
  await login("maya@unote.test");
  await press(second, /^Downvote/);
  await shows(second, 1, 1);
  await logout();
  await press(second, /^Upvote/);
  await expect(second.getByText("This device has already voted on this. Log in to change that vote.")).toBeVisible();
  await second.reload();
  await shows(second, 1, 1);

  await visitor.getByRole("button", { name: "Report", exact: true }).click();
  const report = async () => {
    await visitor.getByLabel("Reason").selectOption({ index: 1 });
    await visitor.getByRole("button", { name: "Send report" }).click();
  };
  await report();
  await expect(visitor.getByText("A moderator will review your report")).toBeVisible();
  await report();
  await expect(visitor.getByText("You have already reported this")).toBeVisible();
  const admin = await session(browser, "admin@unote.test");
  await admin.goto("/admin/reports");
  await expect(admin.getByRole("listitem").filter({ hasText: "CPU scheduling algorithms compared" }).getByText("by a visitor without an account")).toBeVisible();
  await admin.screenshot({ path: "test-results/shots/guest_report.png" });

  // The author is warned once, without a word on who reported it.
  const by = (await visitor.locator('header a[href^="/u/"]').first().getAttribute("href"))!.includes("maya") ? "maya" : "omar";
  const author = await session(browser, `${by}@unote.test`);
  await author.goto("/dashboard/notifications");
  await expect(author.getByRole("listitem").filter({ hasText: "“CPU scheduling algorithms compared” was reported." })).toHaveCount(1);
  await expect(author.getByText("Warning ·")).toBeVisible();
  await author.screenshot({ path: "test-results/shots/report_warning.png" });

  await visitor.goto("/notebook/new");
  await expect(visitor.getByRole("link", { name: "Log in to publish" })).toBeVisible();
});

test("ui: the phone menu never stays over the page", { tag: "@apart" }, async ({ browser }) => {
  const menu = (page: Page) => page.locator("dialog.sheet");
  const visitor = await session(browser);
  await visitor.setViewportSize({ width: 800, height: 1180 });
  await visitor.goto("/");
  await visitor.getByRole("button", { name: "Open menu" }).click();
  await expect(menu(visitor)).toHaveAttribute("open");
  // A tablet turned sideways has the header links instead.
  await visitor.setViewportSize({ width: 1180, height: 800 });
  await expect(menu(visitor)).not.toHaveAttribute("open");
  await visitor.getByRole("banner").getByRole("link", { name: "Library", exact: true }).click();
  await expect(visitor).toHaveURL(/\/notes$/);

  // Signing out on the homepage lands on the homepage.
  const omar = await session(browser, "omar@unote.test");
  await omar.setViewportSize({ width: 320, height: 700 });
  await omar.goto("/");
  await expect(omar.getByRole("button", { name: "Account menu" })).toBeInViewport({ ratio: 1 });
  await omar.getByRole("button", { name: "Open menu" }).click();
  await menu(omar).getByRole("button", { name: "Log out" }).click();
  await expect(menu(omar)).not.toHaveAttribute("open");
  await expect(omar.getByRole("button", { name: "Account menu" })).toHaveCount(0);
});

test("ui: Delete all under a filter leaves the other notifications", { tag: "@apart" }, async ({ browser }) => {
  const omar = await session(browser, "omar@unote.test");
  await omar.goto("/notes?q=Binary+trees");
  await omar.locator("article h3 a").first().click();
  await omar.getByLabel("Add a comment").fill("Is the second page complete?");
  await omar.getByRole("button", { name: "Post comment" }).click();
  await expect(omar.getByText("Is the second page complete?")).toBeVisible();
  await omar.goto("/u/maya_sample");
  await omar.getByRole("button", { name: "Follow Maya Sample" }).click();
  await expect(omar.getByRole("button", { name: "Following Maya Sample" })).toBeEnabled();

  const maya = await session(browser, "maya@unote.test");
  await maya.goto("/dashboard/notifications");
  const main = maya.getByRole("main");
  const followed = main.getByRole("link", { name: /Omar Sample started following you/ });
  await main.getByRole("button", { name: /^Comments/ }).click();
  await expect(main.getByRole("listitem").first()).toBeVisible();
  await main.getByRole("button", { name: "Delete all comments" }).click();
  await main.getByRole("button", { name: "Press again to delete all comments" }).click();
  await expect(main.getByRole("listitem")).toHaveCount(0);
  await maya.reload();
  await expect(followed.first()).toBeVisible();
  await expect(main.getByRole("link", { name: /commented on/ })).toHaveCount(0);
  await expect(main.getByRole("button", { name: "Delete all", exact: true })).toBeVisible();
});

test("ui: a notebook keeps unfinished work and publishes once", { tag: "@apart" }, async ({ browser }) => {
  const page = await session(browser, "maya@unote.test");
  await page.goto("/notebook/new");
  const sheet = page.getByRole("img", { name: "Page 1" });
  const type = async (y: number, text: string) => {
    await page.getByRole("button", { name: "Type text" }).click();
    await sheet.click({ position: { x: 80, y } });
    await page.getByLabel("Text on page").fill(text);
  };
  const library = page.getByRole("banner").getByRole("link", { name: "Library", exact: true });
  const draft = () => page.evaluate(() => localStorage.getItem("notebook:draft") ?? "");
  await type(120, "Still being typed");
  await page.reload();
  expect(await draft()).toContain("Still being typed");
  await type(320, "Left by a link");
  await library.click();
  await expect(page).toHaveURL(/\/notes$/);
  await expect.poll(draft).toContain("Left by a link");
  await page.goBack();

  // The page that opens after publishing is slow, and the button stays off meanwhile.
  await page.getByLabel("Notebook title").fill("Published only once");
  await page.route(/\/notebook\/[0-9a-f-]{36}/, async (route) => { await new Promise((done) => setTimeout(done, 1500)); await route.continue(); });
  await page.getByRole("button", { name: "Publish" }).click();
  await page.waitForResponse((r) => r.request().method() === "POST" && r.url().endsWith("/notebook/new"));
  await page.waitForTimeout(500);
  await expect(page.getByRole("button", { name: "Publishing…" })).toBeDisabled();
  await expect(page).toHaveURL(/\/notebook\/[0-9a-f-]{36}$/);
  await page.unrouteAll({ behavior: "ignoreErrors" });
  const url = page.url();

  // Changes to a published notebook wait on the device until Update is pressed. Nothing is said when there are none.
  const kept = page.getByText("Your unpublished changes were kept on this device.");
  await expect(page.getByText("Press Update to publish your changes.")).toBeVisible();
  await library.click();
  await expect(page).toHaveURL(/\/notes$/);
  await page.goBack();
  await expect(page.getByText("Press Update to publish your changes.")).toBeVisible();
  await expect(kept).toHaveCount(0);
  await type(520, "Added later");
  await library.click();
  await expect(page).toHaveURL(/\/notes$/);
  await page.goBack();
  await expect(kept).toBeVisible();
  await page.getByRole("button", { name: "Discard changes" }).click();
  await expect(kept).toHaveCount(0);
  await page.goto("/notebook");
  await expect(page.getByRole("link", { name: /Published only once/ })).toHaveCount(1);
  await page.goto(url);
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  await page.getByRole("button", { name: "Delete notebook" }).click();
  await expect(page).toHaveURL(/\/notebook$/);
});

test("ui: library filters keep what was chosen", { tag: "@apart" }, async ({ browser }) => {
  const page = await session(browser);
  // A course that only notes know of.
  await page.goto("/notes?course=ZZZ+999");
  await expect(page.getByLabel("Course code")).toHaveValue("ZZZ 999");
  await page.getByLabel("Sort by").selectOption("popular");
  await expect(page).toHaveURL(/sort=popular/);
  expect(page.url()).toContain("course=ZZZ");

  // Words are sorted by relevance until an order is chosen.
  await page.goto("/notes");
  const words = page.getByLabel("Search resources");
  const search = page.getByRole("main").getByRole("button", { name: "Search", exact: true });
  await words.fill("trees");
  await search.click();
  await expect(page).toHaveURL(/q=trees$/);
  await expect(page.getByLabel("Sort by")).toHaveValue("relevance");
  await page.getByLabel("Sort by").selectOption("rating");
  await expect(page).toHaveURL(/sort=rating/);
  await words.fill("heaps");
  await search.click();
  await expect(page).toHaveURL(/q=heaps&sort=rating/);

  await page.goto("/notes?university=north-south-university");
  const university = page.getByRole("combobox", { name: "University" });
  await expect(university).toHaveValue("North South University");
  await university.press("Control+a");
  await university.press("Backspace");
  await expect(page).toHaveURL(/\/notes$/);
});

test("ui: an exact @username links the member, and extra photos are mentioned", { tag: "@apart" }, async ({ browser }) => {
  const page = await session(browser, "omar@unote.test");
  await page.goto("/upload");
  const references = page.getByRole("combobox", { name: /^References/ });
  await references.fill("@maya_sample");
  await references.press("Enter");
  await expect(page.getByRole("list", { name: "Added references" })).toContainText("Maya Sample @maya_sample");
  const dot = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
  await page.locator('input[type="file"][accept*=".pdf"]').setInputFiles(Array.from({ length: 32 }, (_, i) => ({ name: `page-${i}.png`, mimeType: "image/png", buffer: dot })));
  await expect(page.getByText("30 pages from photos")).toBeVisible();
  await expect(page.getByText("Only the first 30 photos were kept.")).toBeVisible();
});

test("backend: logging in leads back to the page that was opened", { tag: "@apart" }, async ({ browser }) => {
  const visitor = await session(browser);
  for (const [address, next] of [["/dashboard/settings", "%2Fdashboard%2Fsettings"], ["/admin/resources?status=all", "%2Fadmin%2Fresources%3Fstatus%3Dall"]]) {
    await visitor.goto(address);
    await expect(visitor).toHaveURL(new RegExp(`/login\\?next=${next}$`));
  }
});

test("backend: voting and refreshing add no views", { tag: "@apart" }, async ({ browser }) => {
  const reader = await session(browser);
  await reader.goto("/notes?q=Eigenvalues");
  const href = (await reader.locator("article h3 a").first().getAttribute("href"))!;
  const views = async () => Number((await reader.getByText(/^[\d,]+ views?$/).first().innerText()).replace(/\D/g, ""));
  await reader.goto(href);
  await reader.reload();
  const before = await views();
  for (const name of [/^Upvote/, /^Upvote/]) {
    await reader.getByRole("group", { name: "Votes on this resource" }).getByRole("button", { name }).click();
    await expect(reader.getByRole("group", { name: "Votes on this resource" }).getByRole("button", { name })).toBeEnabled();
  }
  await reader.reload();
  expect(await views()).toBe(before);
});

test("backend: odd addresses are answered, and Unote names work in any capitals", { tag: "@apart" }, async ({ browser }) => {
  const page = await session(browser, "admin@unote.test");
  for (const address of ["/notes?q=%00", "/admin/users?q=a&q=b", "/admin/taxonomy?tab=toString", "/admin/user-activity?q=%00"]) {
    await page.goto(address);
    await expect(page.getByText("could not load this page")).toHaveCount(0);
  }
  expect((await page.request.get("/api/people?q=%00%00a")).status()).toBe(200);
  expect((await page.request.get(`/api/notes/${"-".repeat(36)}/file`)).status()).toBe(404);
  await page.goto("/unote/Old-Public-Page");
  await expect(page).toHaveURL(/\/unote\/old-public-page$/);
});

test("administrators see how the site is doing, and long lists have pages", { tag: "@apart" }, async ({ browser }) => {
  const admin = await session(browser, "admin@unote.test");
  await admin.goto("/admin");
  const tile = (name: string) => admin.locator("dl > div").filter({ hasText: name });
  await expect(tile("Emails today")).toContainText("of 500");
  await expect(tile("Backup since yesterday")).toContainText(/Done|Missing/);
  await expect(admin.getByRole("heading", { name: "Problems on the server" })).toBeVisible();
  await admin.screenshot({ path: "test-results/shots/admin_health.png", fullPage: true });
  await admin.goto("/dashboard/downloads?page=99");
  await expect(admin.getByRole("heading", { name: "Download history" })).toBeVisible();
});

test("notifications for a closed site can be turned on, and the keyboard keeps its place", { tag: "@apart" }, async ({ browser }) => {
  const maya = await session(browser, "maya@unote.test");
  await maya.goto("/dashboard/notifications");
  await expect(maya.getByText("Get these on this device, even when the site is closed.")).toBeVisible();
  await expect(maya.getByRole("button", { name: "Turn on" })).toBeEnabled();
  await maya.screenshot({ path: "test-results/shots/push_toggle.png" });
  const manifest = await (await maya.request.get("/manifest.webmanifest")).json();
  for (const { src } of manifest.icons) expect((await maya.request.get(src)).status()).toBe(200);
  expect((await maya.request.get("/sw.js")).headers()["content-type"]).toContain("javascript");
  // Closed with Escape from inside, a menu hands the keyboard back to its button.
  const button = maya.getByRole("button", { name: "Account menu" });
  await button.click();
  await maya.keyboard.press("Tab");
  await expect(maya.getByRole("link", { name: "Dashboard" }).last()).toBeVisible();
  await maya.keyboard.press("Escape");
  await expect(button).toBeFocused();
});

test("no console errors or warnings were seen", () => {
  expect(problems).toEqual([]);
});
