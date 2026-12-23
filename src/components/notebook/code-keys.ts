import type { KeyboardEvent } from "react";
import type { Language } from "@/lib/code";
import type { Cursor } from "./draw";

export function cursorAt(text: string, position: number): Cursor {
  const before = text.slice(0, position).split("\n");
  return { line: before.length, column: before.at(-1)!.length + 1 };
}

const PAIRS: Record<string, string> = { "(": ")", "[": "]", "{": "}", '"': '"', "'": "'" };

/** What to type, and how far to step the caret back afterwards. */
export type Edit = { from: number; to: number; insert: string; back: number };

/** The edit a code editor would make for this key, or null to let the browser type it. */
export function smartEdit(key: string, shift: boolean, text: string, start: number, end: number, language: Language): Edit | null {
  const before = text.slice(0, start);
  const next = text[end] ?? "";
  const lineStart = before.lastIndexOf("\n") + 1;
  const indent = /^ */.exec(text.slice(lineStart, start))![0];

  if (key === "Tab" && shift) {
    const spaces = /^ {0,4}/.exec(text.slice(lineStart))![0].length;
    return { from: lineStart, to: lineStart + spaces, insert: "", back: -Math.max(0, start - lineStart - spaces) };
  }
  if (key === "Tab") return { from: start, to: end, insert: "    ", back: 0 };
  if (language === "text") return null;
  if (key === "Enter") {
    const last = before.trimEnd().at(-1) ?? "";
    const opens = "{([".includes(last) && last !== "" || (language === "python" && last === ":");
    const deeper = opens ? `${indent}    ` : indent;
    // Between a pair of brackets, the closing one drops to its own line.
    const tail = opens && PAIRS[last] === next && next ? `\n${indent}` : "";
    return { from: start, to: end, insert: `\n${deeper}${tail}`, back: tail.length };
  }
  if (start !== end) return null;
  // Typing the closing half that is already there just steps over it.
  if (next === key && Object.values(PAIRS).includes(key)) return { from: start, to: start + 1, insert: key, back: 0 };
  if (key in PAIRS && !/[\w"']/.test(next)) {
    const quote = PAIRS[key] === key;
    if (quote && /[\w"']/.test(before.at(-1) ?? "")) return null;
    return { from: start, to: end, insert: key + PAIRS[key], back: 1 };
  }
  if (key === "Backspace" && before && PAIRS[before.at(-1)!] === next && next) return { from: start - 1, to: start + 1, insert: "", back: 0 };
  if (key === "}" && !text.slice(lineStart, start).trim() && indent.length >= 4) return { from: start - 4, to: end, insert: "}", back: 0 };
  return null;
}

export function editorKey(e: KeyboardEvent<HTMLTextAreaElement>, language: Language) {
  if (e.ctrlKey || e.metaKey || e.altKey || e.nativeEvent.isComposing) return;
  const box = e.currentTarget;
  const edit = smartEdit(e.key, e.shiftKey, box.value, box.selectionStart, box.selectionEnd, language);
  if (!edit) return;
  e.preventDefault();
  box.setSelectionRange(edit.from, edit.to);
  // Unlike assigning the value, this keeps the browser's own undo working.
  if (edit.insert) document.execCommand("insertText", false, edit.insert);
  else if (edit.from !== edit.to) document.execCommand("delete");
  const caret = Math.max(0, edit.from + edit.insert.length - edit.back);
  box.setSelectionRange(caret, caret);
}
