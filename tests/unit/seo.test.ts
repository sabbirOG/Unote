import { describe, expect, it } from "vitest";
import { breadcrumbJsonLd, clip, courseSlug, noteJsonLd, noteTitle, pageMeta } from "@/lib/seo";

const note = {
  title: "Binary trees and heaps", description: "A summary of trees.", slug: "binary-trees-abc123", keywords: "trees, heaps", courseCode: "CSE 2215",
  ratingSum: 0, ratingCount: 0, createdAt: new Date("2026-01-02"), updatedAt: new Date("2026-01-03"),
};
const names = { author: "Maya", username: "maya", subject: "Data Structures", university: "United International University" };

describe("search details", () => {
  it("cuts descriptions at a word", () => {
    expect(clip("Short.\n Text")).toBe("Short. Text");
    const long = clip("word ".repeat(80));
    expect(long.length).toBeLessThanOrEqual(155);
    expect(long.endsWith("word…")).toBe(true);
  });
  it("adds only what a title does not already say", () => {
    expect(noteTitle(note, { shortName: "UIU" })).toBe("Binary trees and heaps — CSE 2215, UIU");
    expect(noteTitle({ ...note, title: "CSE 2215 heaps" }, null)).toBe("CSE 2215 heaps");
  });
  it("makes one address per course code", () => {
    expect(["CSE 2215", "cse-2215", " CSE  2215 "].map(courseSlug)).toEqual(["cse-2215", "cse-2215", "cse-2215"]);
  });
  it("keeps empty pages out of search but follows their links", () => {
    expect(pageMeta({ title: "t", description: "d", path: "/x", index: false }).robots).toEqual({ index: false, follow: true });
    expect(pageMeta({ title: "t", description: "d", path: "/x" })).not.toHaveProperty("robots");
  });
  it("shows ratings only when there are some", () => {
    expect(noteJsonLd(note, names)).not.toHaveProperty("aggregateRating");
    expect(noteJsonLd({ ...note, ratingSum: 9, ratingCount: 2 }, names).aggregateRating).toMatchObject({ ratingValue: 4.5, ratingCount: 2 });
  });
  it("numbers breadcrumbs with full addresses", () => {
    expect(breadcrumbJsonLd([{ name: "Library", href: "/notes" }]).itemListElement[0]).toMatchObject({ position: 1, item: expect.stringMatching(/^http.*\/notes$/) });
  });
});
