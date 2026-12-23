/** Who made the latest change, and where their cursor was. `id` is random for each open tab. */
export type Writer = { id: string; caret: number };
export type Share = { content: string; revision: number; writer: Writer | null; revoked?: boolean };
export type SaveResult =
  | { status: "saved"; revision: number }
  | ({ status: "conflict" } & Share)
  | { status: "revoked" }
  | { status: "error"; message: string };

// A private page carries a long random key in its address, so knowing or guessing the name is not enough.
// 32 letters to the power of 16 is about a trillion trillion possibilities.
export const KEY_LETTERS = "abcdefghijkmnpqrstuvwxyz23456789";
export const KEY_LENGTH = 16;
const PRIVATE = /--[a-z0-9]{16}$/;
export const isPrivate = (slug: string) => PRIVATE.test(slug);
/** The name without its key, for showing on screen. */
export const pageName = (slug: string) => slug.replace(PRIVATE, "");
/** A typed name as it appears in an address. Never ends up looking like a private one by accident. */
export const cleanName = (raw: string) => raw.toLowerCase().replace(/[^a-z0-9_]+/g, "-").replace(/^[-_]+|[-_]+$/g, "");
export const privateSlug = (name: string, key: string) => `${cleanName(pageName(name)).slice(0, 30).replace(/[-_]+$/, "") || "note"}--${key}`;
