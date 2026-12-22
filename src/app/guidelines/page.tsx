import type { Metadata } from "next";
import { ProsePage } from "@/components/prose";

export const metadata: Metadata = { title: "Community guidelines" };

export default function Guidelines() {
  return (
    <ProsePage title="Community guidelines" intro="Share what helps others learn, and only what you have the right to share.">
      <h2>Welcome</h2>
      <ul><li>Your own lecture notes, summaries and worked solutions.</li><li>Lab reports and assignments you wrote, once sharing them is allowed by your course.</li><li>Past papers your institution permits students to share.</li></ul>
      <h2>Not allowed</h2>
      <ul><li>Textbooks, publisher slides or other copyrighted work without permission.</li><li>Live exam questions, answer leaks or anything that helps someone cheat.</li><li>Personal information about other people.</li><li>Spam, advertising, harassment or offensive content.</li></ul>
      <h2>Titles that get found</h2>
      <p>Say the topic and the course: “CSE 2215 — Binary trees and heaps, lecture summary” works far better than “notes final v2”.</p>
    </ProsePage>
  );
}
