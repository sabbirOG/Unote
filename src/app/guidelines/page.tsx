import { Check, X } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { ContactLine, PolicyPage, type PolicySection } from "@/components/policy";

export const metadata: Metadata = { title: "Community guidelines", description: "What to share, how to treat each other and what happens when rules are broken.", alternates: { canonical: "/guidelines" } };

function Pair({ yes, no }: { yes: string[]; no: string[] }) {
  return (
    <div className="mt-4 grid gap-4 sm:grid-cols-2">
      {([["Good to share", yes, Check, "bg-surface"], ["Do not share", no, X, "bg-brand-soft"]] as const).map(([title, list, Icon, tone]) => (
        <div key={title} className={`rounded-3xl p-5 ${tone}`}>
          <h3 className="mt-0!">{title}</h3>
          <ul className="mt-3 list-none! space-y-2 pl-0!">
            {list.map((t) => <li key={t} className="flex gap-2.5"><Icon className="mt-1.5 size-4 shrink-0" aria-hidden />{t}</li>)}
          </ul>
        </div>
      ))}
    </div>
  );
}

const sections: PolicySection[] = [
  { id: "purpose", title: "Why we have guidelines", body: <>
    <p>NotesforNotes works because students help students they may never meet. These guidelines keep the library useful, fair and safe to take part in.</p>
    <p>They apply to everything here: uploads, notebooks, Unote pages, reviews, comments, usernames and profiles. They apply to everyone, moderators included. They are part of our <Link href="/terms">Terms of use</Link>.</p>
  </> },
  { id: "respect", title: "How we treat each other", body: <>
    <ul>
      <li><strong>Be kind.</strong> Someone gave their time to share a note. Speak as you would to a classmate sitting next to you.</li>
      <li><strong>Be helpful.</strong> “Page 3 uses the wrong formula, it should be v = u + at” helps. “This is useless” does not.</li>
      <li><strong>Be honest.</strong> Say what is yours and what is not. Admit mistakes and correct them.</li>
      <li><strong>Be welcoming.</strong> People here come from different universities, backgrounds and levels. No question is too basic, and you may write in Bangla, English or another language.</li>
    </ul>
  </> },
  { id: "share", title: "What to share", body: <>
    <Pair
      yes={["Lecture notes in your own words", "Summaries, formula sheets and mind maps you made", "Worked solutions to practice problems", "Your own lab reports and assignments, after grading and if your course allows it", "Past papers that your institution lets students share"]}
      no={["Textbooks, solution manuals or scanned chapters", "A teacher’s slides or handouts without their permission", "Exam questions that are leaked or still in use", "Work written by someone else under your name", "Empty, unreadable or duplicate files"]} />
    <p>Not sure? Ask the person who made it, or leave it out.</p>
  </> },
  { id: "honesty", title: "Academic honesty", body: <>
    <p>Notes are for learning, not for handing in as your own work.</p>
    <ul>
      <li>Do not submit something you found here as if you wrote it.</li>
      <li>Do not share answers to a test, quiz or assignment that is still open.</li>
      <li>Do not offer or ask for someone to do graded work, paid or free.</li>
      <li>Follow your own university’s rules. When they are stricter than ours, theirs come first.</li>
    </ul>
  </> },
  { id: "credit", title: "Copyright and giving credit", body: <>
    <p>Write in your own words and draw your own diagrams where you can. If you use a short quotation, a figure or an idea from somewhere else, name the source in the note or its description.</p>
    <p>Crediting a source does not replace permission. If you want to share most or all of someone’s work, you need them to agree.</p>
  </> },
  { id: "ai", title: "Using AI tools", body: <>
    <p>You may use AI tools to tidy, translate or summarise your notes. Check every fact, formula and reference yourself first, and mention in the description if AI wrote a large part. Do not upload unchecked AI text in bulk.</p>
  </> },
  { id: "quality", title: "Notes that get found and used", body: <>
    <ul>
      <li><strong>Give a clear title.</strong> “CSE 2215 — Binary trees and heaps, lecture summary” works. “final notes v2” does not.</li>
      <li><strong>Describe it.</strong> Say what it covers, which course and semester it is for, and what is missing.</li>
      <li><strong>Choose the right subject and category,</strong> and add the course code.</li>
      <li><strong>Make it readable.</strong> Photograph pages in good light, flat and the right way up, and put them in order.</li>
      <li><strong>Keep it current.</strong> Correct errors that readers point out. An edited resource may be reviewed again.</li>
    </ul>
  </> },
  { id: "reviews", title: "Reviews and comments", body: <>
    <ul>
      <li>Rate the resource, not the person.</li>
      <li>Review only what you have opened and read.</li>
      <li>Do not ask friends for good ratings, trade them, or vote more than once. Each device has one vote.</li>
      <li>Stay on the topic of the resource. Do not advertise in comments.</li>
    </ul>
  </> },
  { id: "privacy", title: "Privacy and safety", body: <>
    <ul>
      <li>Remove names, student numbers, phone numbers, grades and signatures from files before you upload them.</li>
      <li>Do not share photos, messages or personal details of others without their agreement.</li>
      <li>Never put passwords, bank details or anything private on a Unote page. Anyone who can open it can read and change it.</li>
      <li>Do not wipe or spoil a Unote page that others are using.</li>
    </ul>
    <p>If someone is in immediate danger, contact your local emergency service first. In Bangladesh, call 999.</p>
  </> },
  { id: "not-allowed", title: "What is never allowed", body: <>
    <ul>
      <li>Harassment, bullying, threats or encouraging others to target someone.</li>
      <li>Hatred or insults based on religion, ethnicity, gender, disability, sexuality, nationality or region.</li>
      <li>Sexual content, and any content that sexualises or exploits children.</li>
      <li>Content that promotes violence, terrorism or self-harm.</li>
      <li>Spam, scams, adverts, and files or links that carry malware.</li>
      <li>Pretending to be a teacher, university, moderator or another member.</li>
      <li>New accounts made to get around a suspension.</li>
    </ul>
  </> },
  { id: "report", title: "How to report a problem", body: <>
    <p>Press Report on the resource or comment, choose a reason and add details. The author is told that it was reported, but never by whom. For a notebook, a Unote page or a profile, contact us and include its address.</p>
    <p>Report things because they break these guidelines, not because you disagree with them. Please do not argue with or go after the person yourself.</p>
  </> },
  { id: "enforcement", title: "What happens when rules are broken", body: <>
    <p>A moderator looks at what happened, how serious it is, and whether it has happened before. Depending on that, we may:</p>
    <ol>
      <li>ask you to change something, or decline an upload and tell you why;</li>
      <li>remove the content;</li>
      <li>suspend the account; or</li>
      <li>close the account for good.</li>
    </ol>
    <p>These steps do not always go in order. Threats, child exploitation, malware and leaked exams can lead to closing the account at once, and we may inform the authorities or the institution when the law requires it or someone is at risk.</p>
  </> },
  { id: "appeal", title: "If you think we got it wrong", body: <>
    <p>Moderators are people and can make mistakes. If your upload was declined, read the reason in your dashboard, fix it and save it again: it goes back for review. For anything else, contact us, say what happened and why you disagree.</p>
  </> },
  { id: "changes", title: "Changes to these guidelines", body: <p>We will improve these guidelines as the community grows. The date at the top shows the latest version, and we will announce important changes on the site.</p> },
  { id: "contact", title: "Contact us", body: <ContactLine /> },
];

export default function Guidelines() {
  return (
    <PolicyPage title="Community guidelines" intro="Share what helps others learn, and treat people the way you want to be treated." updated="23 December 2026" sections={sections}
      short={[
        "Share your own work, or work you have permission to share.",
        "Be kind and useful in reviews and comments.",
        "No cheating, leaked exams, harassment, hate or spam.",
        "Take private details out before you upload.",
        "See something wrong? Report it and let a moderator handle it.",
      ]} />
  );
}
