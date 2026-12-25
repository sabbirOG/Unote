/** Who made the latest change, and where their cursor was. `id` is random for each open tab. */
export type Writer = { id: string; caret: number };
export type Share = { content: string; revision: number; writer: Writer | null; revoked?: boolean };
export type SaveResult =
  | { status: "saved"; revision: number }
  | ({ status: "conflict" } & Share)
  | { status: "revoked" }
  | { status: "locked" }
  | { status: "error"; message: string };

// A private page carries a long random key in its address, so knowing or guessing the name is not enough.
// 32 letters to the power of 16 is about a trillion trillion possibilities.
export const KEY_LETTERS = "abcdefghijkmnpqrstuvwxyz23456789";
export const KEY_LENGTH = 16;
const PRIVATE = /--[a-z0-9]{16}$/;
export const isPrivate = (slug: string) => PRIVATE.test(slug);
/** The name without its key, for showing on screen. */
export const pageName = (slug: string) => slug.replace(PRIVATE, "");
/** A typed name as it appears in an address. Never ends up looking like a private one by accident. Underscores stay, as usernames may start or end with them. */
export const cleanName = (raw: string) => raw.toLowerCase().replace(/[^a-z0-9_]+/g, "-").replace(/^-+|-+$/g, "");
export const privateSlug = (name: string, key: string) => `${cleanName(pageName(name)).slice(0, 30).replace(/^[-_]+|[-_]+$/g, "") || "note"}--${key}`;
/** The address of a page that is opened by name alone. */
export const shortName = (raw: string) => cleanName(raw).slice(0, 49).replace(/-+$/, "");

export const PIN_FIELD = { inputMode: "numeric", pattern: "[0-9]{6}", minLength: 6, maxLength: 6, required: true, autoComplete: "off", title: "Six digits" } as const;
/** Why a PIN will not do, or null. The ones people try first are refused. */
export function pinProblem(pin: string) {
  if (!/^\d{6}$/.test(pin)) return "Use exactly 6 digits for the PIN.";
  const steps = [...pin].slice(1).map((d, i) => Number(d) - Number(pin[i]));
  if (steps.every((s) => s === steps[0] && Math.abs(s) <= 1) || pin.slice(0, 3) === pin.slice(3) || /^(\d\d)\1\1$/.test(pin)) return "That PIN is too easy to guess. Choose another.";
  return null;
}
