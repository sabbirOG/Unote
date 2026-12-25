import type { Metadata } from "next";
import { ProsePage } from "@/components/prose";

export const metadata: Metadata = { title: "Privacy", description: "What NotesforNotes stores about you, why, and how to have it removed.", alternates: { canonical: "/privacy" } };

export default function Privacy() {
  return (
    <ProsePage title="Privacy" intro="What this platform stores. The operator should adapt this notice to the laws that apply to them before launch.">
      <h2>Stored about you</h2>
      <ul><li>Your email, name, username and profile details.</li><li>A one-way hash of your password, never the password itself.</li><li>Your uploads, reviews, comments, saved items and download history.</li><li>A record of account actions such as logins, uploads and downloads, which administrators can see. It is removed after 90 days.</li><li>Your network address, briefly, to limit abuse.</li><li>If you turn on notifications for a device, the delivery address its browser gives us, until you turn them off or log out there.</li></ul>
      <p>A private backup of the database is made every night and deleted after 30 days.</p>
      <h2>Bot protection</h2><p>When signing up, logging in or resetting a password, Cloudflare Turnstile may check that you are a person. Cloudflare receives technical details of your browser and network for this.</p>
      <h2>Cookies</h2><p>One essential cookie keeps you signed in. If you vote, send a report or log in, another marks your device, so each device votes once and strangers guessing your password cannot lock you out on it. Unote uses cookies to remember pages you made or opened with a PIN. There is no advertising or analytics tracking.</p>
      <h2>Public information</h2><p>Your name, username, profile, published resources, and whom you follow and are followed by are visible to everyone. Your email is not. Published notebooks are visible to everyone. Unote pages are visible and editable to anyone who has or guesses the address, or, on pages with a PIN, to anyone who knows it. Administrators can see Unote pages to act on abuse.</p>
    </ProsePage>
  );
}
