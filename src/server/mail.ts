import { appendFile } from "node:fs/promises";
import nodemailer from "nodemailer";
import { linkEmail, type LinkEmail } from "@/lib/link-email";

/** Whether members can receive email. Without it nobody could confirm an address, so none is asked for. */
export const mailReady = () => Boolean(process.env.MAIL_OUTBOX_FILE || (process.env.GMAIL_USER && process.env.GMAIL_APP_PASSWORD) || process.env.NODE_ENV !== "production");

/** Sends from a Gmail account when configured; otherwise prints to the server log (development). */
export async function sendMail(to: string, subject: string, content: LinkEmail) {
  const { text, html } = linkEmail(content);
  // Test hook: capture outgoing mail in a file instead of sending it.
  if (process.env.MAIL_OUTBOX_FILE) {
    await appendFile(process.env.MAIL_OUTBOX_FILE, `To: ${to}\n${subject}\n${text}\n\n`);
    return;
  }
  const user = process.env.GMAIL_USER;
  // Google shows app passwords in groups of four; the spaces are not part of it.
  const pass = process.env.GMAIL_APP_PASSWORD?.replace(/\s/g, "");
  if (!user || !pass) {
    if (process.env.NODE_ENV === "production") {
      console.warn("[mail] GMAIL_USER and GMAIL_APP_PASSWORD are not set; email was not sent.");
      return;
    }
    console.log(`\n[mail] To: ${to}\n[mail] ${subject}\n${text}\n`);
    return;
  }
  try {
    const transport = nodemailer.createTransport({
      host: "smtp.gmail.com", port: 465, secure: true, auth: { user, pass },
      connectionTimeout: 10_000, greetingTimeout: 10_000, socketTimeout: 15_000,
    });
    await transport.sendMail({ from: { name: "NotesforNotes", address: user }, to, subject, text, html });
  } catch (err) {
    // The caller must not reveal whether an address has an account, so a failure is only logged.
    console.error("[mail] send failed", (err as { code?: string }).code ?? err);
  }
}
