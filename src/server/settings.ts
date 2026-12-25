import { cache } from "react";
import { db, schema } from "@/db";
import { HARD_MAX_UPLOAD_MB } from "@/lib/constants";

export const DEFAULT_SETTINGS = {
  autoApprove: false,
  allowRegistration: true,
  /** Visitors can read files in the browser, but need an account to download them. */
  downloadNeedsAccount: true,
  /** Stricter: visitors cannot read files either. */
  requireLoginToDownload: false,
  maxUploadMb: 25,
  announcement: "",
  /** Shown on the terms and guidelines pages. */
  contactEmail: "",
};
export type Settings = typeof DEFAULT_SETTINGS;

export const getSettings = cache(async (): Promise<Settings> => {
  const rows = await db.select().from(schema.settings);
  const merged = { ...DEFAULT_SETTINGS, ...Object.fromEntries(rows.filter((r) => r.key in DEFAULT_SETTINGS).map((r) => [r.key, r.value])) } as Settings;
  merged.maxUploadMb = Math.min(Math.max(merged.maxUploadMb, 1), HARD_MAX_UPLOAD_MB);
  return merged;
});
