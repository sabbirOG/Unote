export const FILE_TYPES: Record<string, { label: string; mime: string }> = {
  pdf: { label: "PDF", mime: "application/pdf" },
  docx: { label: "Word", mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" },
  pptx: { label: "Slides", mime: "application/vnd.openxmlformats-officedocument.presentationml.presentation" },
  xlsx: { label: "Spreadsheet", mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" },
  txt: { label: "Text", mime: "text/plain; charset=utf-8" },
  md: { label: "Markdown", mime: "text/plain; charset=utf-8" },
};
export const ACCEPT = Object.keys(FILE_TYPES).map((e) => `.${e}`).join(",");

export const HARD_MAX_UPLOAD_MB = 50;
export const PAGE_SIZE = 12;
export const UNOTE_MAX_CHARS = 100_000;
export const SEMESTERS = Array.from({ length: 12 }, (_, i) => i + 1);

export const SORTS = {
  newest: "Newest",
  popular: "Most popular",
  rating: "Top rated",
  relevance: "Relevance",
} as const;
export type Sort = keyof typeof SORTS;

export const REPORT_REASONS = {
  copyright: "Copyright violation",
  inappropriate: "Inappropriate or offensive",
  spam: "Spam or advertising",
  wrong: "Wrong or misleading content",
  other: "Something else",
} as const;

export const RESERVED_USERNAMES = ["admin", "unote", "notesfornotes", "support", "api", "root", "moderator"];

export type FormState = { ok?: string; error?: string; fields?: Record<string, string> } | null;
