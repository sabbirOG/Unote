import { appendFile } from "node:fs/promises";

/** Sends through Resend when configured; otherwise prints to the server log (development). */
export async function sendMail(to: string, subject: string, text: string) {
  const key = process.env.RESEND_API_KEY;
  // Test hook: capture outgoing mail in a file instead of sending it.
  if (process.env.MAIL_OUTBOX_FILE) {
    await appendFile(process.env.MAIL_OUTBOX_FILE, `To: ${to}\n${subject}\n${text}\n\n`);
    return;
  }
  if (!key) {
    if (process.env.NODE_ENV === "production") {
      console.warn("[mail] RESEND_API_KEY is not set; email was not sent.");
      return;
    }
    console.log(`\n[mail] To: ${to}\n[mail] ${subject}\n${text}\n`);
    return;
  }
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: process.env.EMAIL_FROM, to, subject, text }),
  });
  if (!res.ok) console.error("[mail] send failed", res.status);
}
