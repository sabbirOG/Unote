export type UniversityOption = { id: number; name: string; shortName: string; location: string };

/** Best matches first: the short name, then names starting with the words, then anything containing them all. */
export function matchUniversities<T extends UniversityOption>(list: T[], query: string): T[] {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return list;
  const q = words.join(" ");
  return list
    .map((u) => {
      const name = u.name.toLowerCase();
      const short = u.shortName.toLowerCase();
      const all = `${name} ${short} ${u.location.toLowerCase()}`;
      const rank = short === q ? 0 : short.startsWith(q) ? 1 : name.startsWith(q) ? 2 : name.includes(q) ? 3 : words.every((w) => all.includes(w)) ? 4 : -1;
      return { u, rank };
    })
    .filter((m) => m.rank >= 0)
    .sort((a, b) => a.rank - b.rank)
    .map((m) => m.u);
}
