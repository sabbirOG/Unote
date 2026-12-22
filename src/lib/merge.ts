import DiffMatchPatch from "diff-match-patch";

const dmp = new DiffMatchPatch();

/** Re-apply my edits (base → mine) on top of someone else's version. `clean` is false if any of my edits no longer fit. */
export function mergeText(base: string, mine: string, theirs: string): { text: string; clean: boolean } {
  if (mine === base || mine === theirs) return { text: theirs, clean: true };
  if (theirs === base) return { text: mine, clean: true };
  const [text, applied] = dmp.patch_apply(dmp.patch_make(base, mine), theirs);
  return { text, clean: applied.every(Boolean) };
}

/** Where a caret at `position` in `before` belongs in `after`. */
export function moveCaret(before: string, after: string, position: number) {
  return dmp.diff_xIndex(dmp.diff_main(before, after), position);
}
