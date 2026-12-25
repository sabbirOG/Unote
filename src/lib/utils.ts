export const cn = (...classes: Array<string | false | null | undefined>) => classes.filter(Boolean).join(" ");

export function slugify(input: string) {
  return input
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .replace(/-+$/g, "");
}

export function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export const formatDate = (d: Date | string) =>
  new Intl.DateTimeFormat("en", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(d));

export const formatCount = (n: number) => new Intl.NumberFormat("en", { notation: "compact" }).format(n);

export const plural = (n: number, word: string, many = `${word}s`) => `${formatCount(n)} ${n === 1 ? word : many}`;

/** Only allow same-site relative redirect targets. */
export function safeNext(value: unknown, fallback = "/dashboard") {
  if (typeof value !== "string" || !/^\/(?![/\\])[^\\\s]*$/.test(value)) return fallback;
  try {
    // Browsers tidy "/.//site" into "//site", which is another site.
    const url = new URL(value, "http://n");
    return url.origin === "http://n" && !url.pathname.startsWith("//") ? value : fallback;
  } catch {
    return fallback;
  }
}

/** The name a file is downloaded under. It always ends in the type that was checked, and hides nothing. */
export function downloadName(name: string, ext: string) {
  // Control characters, and marks that make text read backwards ("exe.txt" shown as "txt.exe").
  const base = name.replace(/\.[^.\s]*$/, "").replace(/[\u0000-\u001f\u007f\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, "").replace(/[\\/:*?"<>|]/g, "_").replace(/^[.\s]+|[.\s]+$/g, "");
  return `${[...base].slice(0, 150).join("") || "note"}.${ext}`;
}

/** One value from an address, where a name can be repeated or hold a character the database refuses. */
export const param = (value: unknown) => (typeof value === "string" ? value.replaceAll("\0", "").trim() : "");

export const appUrl = () => (process.env.APP_URL || (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "http://localhost:3000")).replace(/\/$/, "");

/** How long after posting a comment its writer may still change it. */
export const EDIT_DAYS = 3;
export const canStillEdit = (createdAt: Date, now = Date.now()) => now - createdAt.getTime() < EDIT_DAYS * 86_400_000;

/** "Just now", "5m", "3h", "2d", then the date. */
export function timeAgo(iso: string, now = Date.now()) {
  const minutes = Math.floor((now - new Date(iso).getTime()) / 60_000);
  if (minutes < 1) return "Just now";
  if (minutes < 60) return `${minutes}m`;
  if (minutes < 1440) return `${Math.floor(minutes / 60)}h`;
  if (minutes < 10_080) return `${Math.floor(minutes / 1440)}d`;
  return formatDate(iso);
}

/** The page asked for in an address, kept within the pages there are. */
export function pageOf(asked: unknown, total: number, size: number) {
  const pages = Math.max(1, Math.ceil(total / size));
  return { pages, page: Math.min(Math.max(1, Math.floor(Number(asked)) || 1), pages) };
}

/** For a list that opens under its field: puts it above when there is no room below and more above. */
export function fit(list: HTMLElement | null) {
  const field = list?.parentElement?.getBoundingClientRect();
  if (!list || !field) return;
  const below = window.innerHeight - field.bottom;
  if (below < Math.min(280, list.offsetHeight + 16) && field.top > below) Object.assign(list.style, { top: "auto", bottom: "100%", marginTop: "0", marginBottom: "0.5rem" });
}
