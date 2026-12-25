import { expect, it } from "vitest";
import { linkEmail } from "@/lib/link-email";

it("shows a button, not the address, and escapes what people typed", () => {
  const url = "https://example.test/verify-email?token=abc&x=1";
  const { text, html } = linkEmail({ intro: "Page “<b>hi</b>”", button: "Click to verify", url, outro: "Bye" });
  expect(text).toContain(url);
  expect(html).toContain('href="https://example.test/verify-email?token=abc&amp;x=1"');
  expect(html.replace(/<[^>]*>/g, "")).not.toContain("example.test");
  expect(html).toContain("&lt;b&gt;hi");
});
