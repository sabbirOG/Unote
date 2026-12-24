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
  return typeof value === "string" && /^\/(?![/\\])[^\\\s]*$/.test(value) ? value : fallback;
}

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
