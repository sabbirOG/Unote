import type { Metadata } from "next";
import { ProsePage } from "@/components/prose";

export const metadata: Metadata = { title: "Terms of use" };

export default function Terms() {
  return (
    <ProsePage title="Terms of use" intro="These are starter terms. The operator of this site should have them reviewed by a lawyer before launch.">
      <h2>Your uploads</h2><p>You keep ownership of what you upload. You give the platform permission to store it, show it and let other users download it for personal study.</p>
      <h2>Your responsibility</h2><p>You confirm that you have the right to share everything you upload, and that it follows the community guidelines.</p>
      <h2>Moderation</h2><p>Content may be rejected or removed, and accounts suspended, for breaking the guidelines.</p>
      <h2>No warranty</h2><p>Resources are written by students and may contain mistakes. Check important facts against your course material.</p>
    </ProsePage>
  );
}
