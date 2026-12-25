export type Notice = { id: number; message: string; link: string; kind: string; actor: string; read: boolean; createdAt: string };
export const toNotice = ({ id, message, link, kind, actor, read, createdAt }: Omit<Notice, "createdAt"> & { createdAt: Date }): Notice =>
  ({ id, message, link, kind, actor, read, createdAt: createdAt.toISOString() });
/** Deleted: one, or all up to an id. */
export type Gone = { id: number } | { upTo: number };
export const isGone = (id: number, what: Gone) => ("id" in what ? id === what.id : id <= what.upTo);
export type LiveMessage = { type: "new"; item: Notice } | { type: "read"; upTo: number }
  | { type: "read-one"; id: number }
  | { type: "gone"; what: Gone }
  | { type: "verified" }
  | { type: "thread" };
/** Window events that keep the bell and the list in step within one page. */
export const NOTICE_EVENT = "notes:notification";
export const READ_EVENT = "notes:notifications-read";
export const GONE_EVENT = "notes:notifications-gone";
export const SYNC_EVENT = "notes:notifications-sync";
