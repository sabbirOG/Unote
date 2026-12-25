import { appendFile } from "node:fs/promises";
import nodemailer from "nodemailer";
import { linkEmail, type LinkEmail } from "@/lib/link-email";
import { notifyAdmins } from "./notify";
import { recordProblem } from "./problems";
import { allow } from "./rate-limit";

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
    const mail = { from: { name: "NotesforNotes", address: user }, to, subject, text, html };
    // Tried once more, unless Gmail itself refused it for good.
    await transport.sendMail(mail).catch(async (err: { responseCode?: number }) => {
      if (err.responseCode && err.responseCode >= 500) throw err;
      await new Promise((done) => setTimeout(done, 2000));
      return transport.sendMail(mail);
    });
    await allow("mail-day", Infinity, 86_400); // only counted, for the admin page
  } catch (err) {
    // The caller must not reveal whether an address has an account, so a failure is only logged.
    const { code, responseCode } = err as { code?: string; responseCode?: number };
    console.error("[mail] send failed", code ?? err);
    await recordProblem("Email", `Not sent: ${[code, responseCode].filter(Boolean).join(" ") || "unknown reason"}`);
    // Members would wait for a link that never comes, so someone has to know.
    if (await allow("mail-alert", 1, 6 * 3600)) await notifyAdmins("Emails are not being sent. Gmail may have reached its daily limit.", "/admin", { kind: "warning" });
  }
}
