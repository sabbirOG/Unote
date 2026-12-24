export type Notice = { id: number; message: string; link: string; kind: string; actor: string; read: boolean; createdAt: string };
export const toNotice = ({ id, message, link, kind, actor, read, createdAt }: Omit<Notice, "createdAt"> & { createdAt: Date }): Notice =>
  ({ id, message, link, kind, actor, read, createdAt: createdAt.toISOString() });
export type LiveMessage = { type: "new"; item: Notice } | { type: "read"; upTo: number }
  | { type: "read-one"; id: number }
  | { type: "thread" };
/** Window events that keep the bell and the list in step within one page. */
export const NOTICE_EVENT = "notes:notification";
export const READ_EVENT = "notes:notifications-read";
export const SYNC_EVENT = "notes:notifications-sync";
