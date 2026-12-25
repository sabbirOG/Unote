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

/** Member actions shown in the admin panel's user activity log. */
export const USER_ACTIONS = {
  "account.register": "Signed up",
  "email.verified": "Confirmed email",
  "auth.login": "Logged in",
  "auth.failed": "Wrong password",
  "auth.logout": "Logged out",
  "password.reset_requested": "Asked for a password reset",
  "password.reset": "Reset password",
  "password.changed": "Changed password",
  "profile.update": "Updated profile",
  "resource.upload": "Uploaded",
  "resource.edit": "Edited a resource",
  "resource.delete": "Deleted a resource",
  "resource.download": "Downloaded",
  "review.save": "Reviewed",
  "comment.add": "Commented",
  "report.send": "Reported",
  "unote.pin_reset_requested": "Asked for a Unote PIN reset",
  "unote.pin_reset": "Reset a Unote PIN",
  "notebook.publish": "Published a notebook",
  "notebook.delete": "Deleted a notebook",
} as const;
export type UserAction = keyof typeof USER_ACTIONS;
/** Older entries are removed, which keeps the free database small. */
export const USER_LOG_DAYS = 90;
export const NOTICE_DAYS = 90;
