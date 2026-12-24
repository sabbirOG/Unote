import { expect, it } from "vitest";
import { pinProblem } from "@/lib/unote";

it("refuses PINs that are not six digits or are guessed first", () => {
  for (const bad of ["", "12345", "1234567", "12a456", "000000", "123456", "654321", "123123", "121212"]) expect(pinProblem(bad), bad).toBeTruthy();
  for (const good of ["482915", "730264", "135790"]) expect(pinProblem(good), good).toBeNull();
});
