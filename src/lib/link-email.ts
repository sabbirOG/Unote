const escape = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

export type LinkEmail = { intro: string; button: string; url: string; outro: string };

/** An email built around one button. The plain version carries the address, for apps that show no buttons. */
export function linkEmail({ intro, button, url, outro }: LinkEmail) {
  const text = `${intro}\n\n${button}:\n${url}\n\n${outro}`;
  const html = `<!doctype html><html><body style="margin:0;padding:24px 12px;background:#fff3cf;font-family:Arial,Helvetica,sans-serif;color:#16171d">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;background:#fffdf8;border-radius:20px"><tr><td style="padding:32px;text-align:center">
<p style="margin:0 0 20px;font-size:20px;font-weight:bold">NotesforNotes</p>
<p style="margin:0 0 24px;font-size:16px;line-height:1.5">${escape(intro)}</p>
<a href="${escape(url)}" style="display:inline-block;padding:14px 28px;background:#16171d;color:#ffffff;border-radius:999px;font-size:16px;font-weight:bold;text-decoration:none">${escape(button)}</a>
<p style="margin:24px 0 0;font-size:13px;line-height:1.5;color:#6b6250">${escape(outro)}</p>
</td></tr></table></td></tr></table></body></html>`;
  return { text, html };
}
