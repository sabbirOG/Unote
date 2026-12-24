export type Notice = { id: number; message: string; link: string; read: boolean; createdAt: string };
export type LiveMessage = { type: "new"; item: Notice } | { type: "read"; upTo: number }
  | { type: "thread" };
/** Window events that keep the bell and the list in step within one page. */
export const NOTICE_EVENT = "notes:notification";
export const READ_EVENT = "notes:notifications-read";
export const SYNC_EVENT = "notes:notifications-sync";
