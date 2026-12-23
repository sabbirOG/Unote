export const LANGUAGES = {
  c: "C", cpp: "C++", java: "Java", python: "Python", js: "JavaScript", sql: "SQL", html: "HTML", text: "Plain text",
} as const;
export type Language = keyof typeof LANGUAGES;
export type Token = "plain" | "keyword" | "string" | "comment" | "number";

const C = "auto break case char const continue default do double else enum extern float for goto if int long register return short signed sizeof static struct switch typedef union unsigned void volatile while";
const WORDS: Record<Language, string> = {
  c: C,
  cpp: `${C} bool catch class cin cout delete endl explicit false friend inline namespace new nullptr operator override private protected public std string template this throw true try using vector virtual`,
  java: "abstract boolean break byte case catch char class const continue default do double else enum extends false final finally float for if implements import instanceof int interface long new null package private protected public return short static String super switch synchronized System this throw throws true try void while",
  python: "and as assert async await break class continue def del elif else except False finally for from global if import in is lambda None nonlocal not or pass print raise range return self True try while with yield",
  js: "async await break case catch class const console continue default delete do else export extends false finally for function if import in instanceof let new null of return static super switch this throw true try typeof undefined var void while yield",
  sql: "add all alter and as asc avg between by case check column constraint count create database default delete desc distinct drop else end exists foreign from full group having in index inner insert int into is join key left like limit max min not null on or order outer primary references right select set sum table then union unique update values varchar view when where with",
  html: "",
  text: "",
};

const COMMENT: Record<Language, string> = {
  c: "//[^\\n]*|/\\*[\\s\\S]*?(?:\\*/|$)", cpp: "//[^\\n]*|/\\*[\\s\\S]*?(?:\\*/|$)", java: "//[^\\n]*|/\\*[\\s\\S]*?(?:\\*/|$)", js: "//[^\\n]*|/\\*[\\s\\S]*?(?:\\*/|$)",
  python: "#[^\\n]*", sql: "--[^\\n]*|/\\*[\\s\\S]*?(?:\\*/|$)", html: "<!--[\\s\\S]*?(?:-->|$)", text: "(?!)",
};
const QUOTED = `"(?:\\\\.|[^"\\\\\\n])*"?|'(?:\\\\.|[^'\\\\\\n])*'?`;
const STRING: Partial<Record<Language, string>> = {
  python: `"""[\\s\\S]*?(?:"""|$)|'''[\\s\\S]*?(?:'''|$)|${QUOTED}`,
  js: `\`(?:\\\\.|[^\`\\\\])*\`?|${QUOTED}`,
  text: "(?!)",
};

/** Splits code into coloured pieces. Joining the pieces always gives back the original text. */
export function highlight(code: string, language: Language): Array<{ text: string; token: Token }> {
  const words = new Set(WORDS[language].split(" "));
  const word = language === "html" ? "</?[A-Za-z][\\w-]*|/?>" : "#(?:include|define|ifdef|ifndef|if|else|endif|pragma)\\b|[A-Za-z_]\\w*";
  const pattern = new RegExp(`(${COMMENT[language]})|(${STRING[language] ?? QUOTED})|(\\b\\d[\\w.]*)|(${word})`, "g");
  const out: Array<{ text: string; token: Token }> = [];
  let last = 0;
  for (const m of code.matchAll(pattern)) {
    if (!m[0]) continue;
    if (m.index > last) out.push({ text: code.slice(last, m.index), token: "plain" });
    const known = language === "html" || m[0].startsWith("#") || words.has(language === "sql" ? m[0].toLowerCase() : m[0]);
    out.push({ text: m[0], token: language === "text" ? "plain" : m[1] ? "comment" : m[2] ? "string" : m[3] ? "number" : known ? "keyword" : "plain" });
    last = m.index + m[0].length;
  }
  if (last < code.length) out.push({ text: code.slice(last), token: "plain" });
  return out;
}

export const TOKEN_COLORS: Record<Token, string> = {
  plain: "#fffdf8", keyword: "#ffb81c", string: "#9ddf9f", comment: "#9a9cab", number: "#ff9d7a",
};
