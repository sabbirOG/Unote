import { expect, test, type Page } from "@playwright/test";

// Reads the sample data only, so it can run before or after the workflow tests.
const head = (page: Page) => page.evaluate(() => {
  const meta = (key: string) => document.querySelector(`meta[name="${key}"], meta[property="${key}"]`)?.getAttribute("content") ?? null;
  return {
    title: document.title, description: meta("description"), robots: meta("robots"), image: meta("og:image"),
    canonical: document.querySelector("link[rel=canonical]")?.getAttribute("href") ?? null,
    h1: document.querySelectorAll("h1").length,
    data: [...document.querySelectorAll('script[type="application/ld+json"]')].map((s) => JSON.parse(s.textContent!)),
  };
});

test("public pages describe themselves to search engines", async ({ page, request }) => {
  await page.goto("/notes");
  const href = (await page.locator('article a[href*="cpu-scheduling"]').first().getAttribute("href"))!;
  const pages = ["/", "/notes", "/subjects", "/universities", "/subjects/operating-systems", "/courses/cse-4305", href];
  const titles = new Set<string>();
  for (const path of pages) {
    await page.goto(path);
    const seen = await head(page);
    expect(seen.h1, path).toBe(1);
    expect(seen.description!.length, path).toBeGreaterThan(50);
    expect(seen.description!.length, path).toBeLessThanOrEqual(155);
    expect(new URL(seen.canonical!).pathname, path).toBe(path);
    expect(seen.robots, path).toBeNull();
    expect((await request.get(new URL(seen.image!).pathname)).headers()["content-type"], path).toBe("image/png");
    titles.add(seen.title);
  }
  expect(titles.size).toBe(pages.length);

  const { data } = await head(page);
  expect(data.find((d) => d["@type"] === "LearningResource")).toMatchObject({ name: "CPU scheduling algorithms compared", isAccessibleForFree: true });
  expect(data.find((d) => d["@type"] === "BreadcrumbList").itemListElement).toHaveLength(3);
});

test("empty and filtered pages stay out of search", async ({ page, request }) => {
  for (const path of ["/universities/bandarban-university", "/subjects/marketing", "/notes?subject=calculus", "/register", "/login", "/unote/seo-check--abcdefgh12345678"]) {
    await page.goto(path);
    expect((await head(page)).robots, path).toContain("noindex");
  }
  const map = await (await request.get("/sitemap.xml")).text();
  expect(map).toContain("/subjects/operating-systems</loc>");
  expect(map).toContain("/courses/cse-4305</loc>");
  expect(map).not.toContain("bandarban-university");
  expect(map).not.toContain("/subjects/marketing<");
  expect(map).not.toContain("newton"); // waiting for review
  expect(map).not.toContain("/unote/");
  // A crawler has to read a Unote page to see its noindex.
  expect(await (await request.get("/robots.txt")).text()).not.toContain("/unote");
});

test("course addresses have one spelling", async ({ page, request }) => {
  await page.goto("/courses/CSE%204305");
  await expect(page).toHaveURL(/\/courses\/cse-4305$/);
  await expect(page.getByRole("heading", { level: 1, name: "CSE 4305 notes" })).toBeVisible();
  expect((await request.get("/courses/abc-9999")).status()).toBe(404);
  expect((await request.get("/indexnow.txt")).status()).toBe(404);
});
