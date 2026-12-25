import type { Metadata } from "next";
import { ProsePage } from "@/components/prose";

export const metadata: Metadata = { title: "About", description: "NotesforNotes is a free library of study material written and shared by university students in Bangladesh.", alternates: { canonical: "/about" } };

export default function About() {
  return (
    <ProsePage title="About NotesforNotes" intro="NotesforNotes is a library of study material written and shared by students.">
      <h2>What you can do</h2>
      <ul>
        <li>Search by title, course code, subject, university or keyword.</li>
        <li>Preview PDFs and text files before downloading.</li>
        <li>Save, rate, review and discuss resources.</li>
        <li>Upload your own notes and build a public profile.</li>
        <li>Use Unote: a live page of text at an address you choose, opened with a PIN.</li>
      </ul>
      <h2>How quality is kept</h2>
      <p>Uploads are reviewed by moderators before publication unless the administrators have turned on automatic approval. Anyone signed in can report a problem.</p>
    </ProsePage>
  );
}
