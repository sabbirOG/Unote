import { describe, expect, it } from "vitest";
import { canStillEdit } from "@/lib/utils";

describe("comment editing window", () => {
  const posted = new Date("2026-01-01T00:00:00Z");
  const after = (hours: number) => posted.getTime() + hours * 3_600_000;
  it("is open for three days", () => expect(canStillEdit(posted, after(71))).toBe(true));
  it("then closes", () => expect(canStillEdit(posted, after(72))).toBe(false));
});
