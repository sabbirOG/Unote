import { isPrivate } from "@/lib/unote";

const KEY = "unote:recent";

export function recentPages(): string[] {
  try {
    const list: unknown = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(list) ? list.filter((s): s is string => typeof s === "string" && isPrivate(s)) : [];
  } catch {
    return [];
  }
}

function store(list: string[]) {
  try { localStorage.setItem(KEY, JSON.stringify(list)); } catch { /* The list is only a convenience. */ }
  return list;
}
export const rememberPage = (slug: string) => store([slug, ...recentPages().filter((s) => s !== slug)].slice(0, 12));
export const forgetPage = (slug: string) => store(recentPages().filter((s) => s !== slug));
