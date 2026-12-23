// Cloudflare Turnstile keeps automated sign-ups and password guessing off the account forms.
// It is switched on only when both keys are set, so local development needs none.

export const turnstileSiteKey = () => (process.env.TURNSTILE_SECRET_KEY ? process.env.TURNSTILE_SITE_KEY : undefined);

export const BOT_CHECK_FAILED = "The check that you are not a robot did not pass. Wait a moment and try again.";

/** True when the form carries a fresh pass from the widget, or the check is switched off. */
export async function passedBotCheck(form: FormData, ip: string) {
  const secret = process.env.TURNSTILE_SECRET_KEY;
  if (!secret || !process.env.TURNSTILE_SITE_KEY) return true;
  const token = String(form.get("cf-turnstile-response") ?? "");
  if (!token || token.length > 2048) return false;
  try {
    const response = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      body: new URLSearchParams({ secret, response: token, remoteip: ip }),
      signal: AbortSignal.timeout(8000),
    });
    return ((await response.json()) as { success?: boolean }).success === true;
  } catch (err) {
    console.error("Turnstile could not be reached", err);
    return false;
  }
}
