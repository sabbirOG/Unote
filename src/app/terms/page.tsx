import type { Metadata } from "next";
import Link from "next/link";
import { ContactLine, PolicyPage, type PolicySection } from "@/components/policy";

export const metadata: Metadata = { title: "Terms of use", description: "The agreement between you and NotesforNotes.", alternates: { canonical: "/terms" } };

const sections: PolicySection[] = [
  { id: "agreement", title: "Agreeing to these terms", body: <>
    <p>These terms are an agreement between you and the operator of NotesforNotes (“we”, “us”). They cover the website and everything on it: the library, Notebook, Unote, profiles, reviews and comments.</p>
    <p>By creating an account or using the site, you accept these terms and the <Link href="/guidelines">Community Guidelines</Link>. The <Link href="/privacy">Privacy page</Link> explains what we store about you. If you do not agree, please do not use the site.</p>
  </> },
  { id: "who", title: "Who can use the site", body: <>
    <p>You must be at least 13 years old. If the law where you live asks for a higher age, or for a parent’s permission, that applies to you too.</p>
    <p>You may not use the site if we suspended your account and have not restored it, or if the law forbids you from using it.</p>
  </> },
  { id: "account", title: "Your account", body: <>
    <p>You can browse the library, vote, report problems and use Unote without an account. You need one to download files, upload, publish a notebook, save, review or comment.</p>
    <ul>
      <li>Give a correct email address. It is the only way to reset a forgotten password.</li>
      <li>Choose the university you really attend. Your notes are filed under it for your classmates.</li>
      <li>Keep your password to yourself. You are responsible for what happens through your account.</li>
      <li>Do not pretend to be another person, a teacher or an institution.</li>
      <li>Tell us quickly if you think someone else has used your account.</li>
    </ul>
    <p>We do not check that members attend the university they choose. A university appearing on this site does not mean that it runs, sponsors or approves the site.</p>
  </> },
  { id: "service", title: "What we provide", body: <>
    <ul>
      <li><strong>Library.</strong> Study material uploaded by members. New uploads normally wait for a moderator before others can see them.</li>
      <li><strong>Notebook.</strong> Pages you write, draw or type on. An unpublished notebook is kept only in your own browser. If you clear the browser’s data or change device, it is gone, so download what matters.</li>
      <li><strong>Unote.</strong> Shared pages of text at an address you choose, opened with a PIN. Anyone with the PIN can read, change or erase the page. Older pages without a PIN are open to anyone who has or guesses the address.</li>
    </ul>
    <p>The site is free to use at the moment. If we ever add something you pay for, we will show the price and its terms before you decide.</p>
    <p>We may add, change or remove features. We try to keep the site running, but we do not promise that it will always be available.</p>
  </> },
  { id: "ownership", title: "Your content stays yours", body: <>
    <p>“Your content” means everything you put on the site: files, notebooks, Unote text, reviews, comments and your profile. You keep all the rights you have in it. We do not claim to own it.</p>
  </> },
  { id: "licence", title: "The permission you give us and others", body: <>
    <p>To run the site we need your permission to handle your content. When you add it, you give us a worldwide, free and non-exclusive licence to store, copy, resize, convert, display and share it, only to operate, protect and present NotesforNotes.</p>
    <p>When you publish a resource or a notebook, you also allow other people to view it, download it and use it for their own study. They may not sell it, claim that they wrote it or publish it elsewhere without your permission.</p>
    <p>This permission ends when your content is deleted from the site. It cannot undo downloads people already made. Copies may also remain in backups for a limited time.</p>
  </> },
  { id: "responsibility", title: "What you promise about your content", body: <>
    <p>Each time you add content, you confirm that:</p>
    <ul>
      <li>you created it, or you have permission to share it here;</li>
      <li>sharing it does not break the law, a contract or your institution’s rules;</li>
      <li>it does not reveal someone’s private information without their agreement; and</li>
      <li>it follows the <Link href="/guidelines">Community Guidelines</Link>.</li>
    </ul>
    <p>Lecture slides, textbooks and exam papers usually belong to the teacher, publisher or university. Having a copy is not the same as having permission to share it.</p>
  </> },
  { id: "acceptable-use", title: "What you may not do", body: <>
    <p>You may not use the site to:</p>
    <ul>
      <li>break the law or help someone else break it;</li>
      <li>share material that infringes copyright or another right;</li>
      <li>cheat, or help others cheat, in an exam or graded work;</li>
      <li>threaten, harass or bully anyone, or promote hatred against a group;</li>
      <li>share sexual content, or anything that harms or exploits children;</li>
      <li>upload viruses or files made to damage or spy on a device;</li>
      <li>send spam, advertise, or raise ratings, votes or downloads artificially;</li>
      <li>collect members’ personal information;</li>
      <li>copy large parts of the site with automated tools without our written permission; or</li>
      <li>get around security, limits, moderation or a suspension, or overload the site.</li>
    </ul>
    <p>If you find a security problem, tell us privately and give us time to fix it before you share it.</p>
  </> },
  { id: "moderation", title: "Moderation and removal", body: <>
    <p>We may review content before or after it appears. We may decline, unpublish or delete anything that we reasonably believe breaks these terms, the guidelines or the law. When an upload is declined, the reason is shown in your dashboard.</p>
    <p>We do not check everything, and approval does not mean that we vouch for a resource. Members remain responsible for what they share.</p>
  </> },
  { id: "copyright", title: "Copyright complaints", body: <>
    <p>If your work is on the site without your permission, use the Report button on the resource and choose “Copyright violation”, or contact us as described at the end of this page. Please include:</p>
    <ul>
      <li>your name and how to reach you;</li>
      <li>the work that was copied, and where the original can be found if it is online;</li>
      <li>the address of the page on this site;</li>
      <li>a statement that you honestly believe the use is not allowed; and</li>
      <li>a statement that your information is accurate and that you own the work or may act for its owner.</li>
    </ul>
    <p>We will look into it and may remove the material while we do. If yours was removed by mistake, contact us and explain why you had the right to share it. We may pass each side’s explanation to the other. We close the accounts of people who infringe repeatedly.</p>
  </> },
  { id: "our-rights", title: "Our name, design and code", body: <>
    <p>The NotesforNotes name, logo, design and software belong to us or to those who licensed them to us. You may link to the site and mention it by name. Do not use our name or logo in a way that suggests we made or approved something when we did not.</p>
    <p>If you send us an idea or suggestion, we may use it without owing you anything.</p>
  </> },
  { id: "other-sites", title: "Other sites and services", body: <>
    <p>Members’ content may link to other websites. We do not control them and are not responsible for them. We also rely on other companies for hosting, storage and email, and a fault on their side can affect the site.</p>
  </> },
  { id: "ending", title: "Leaving, suspension and closing accounts", body: <>
    <p>You can stop using the site at any time. You can delete your own resources and notebooks yourself. To have your whole account deleted, contact us from the email address on the account.</p>
    <p>We may limit, suspend or close an account that breaks these terms or the guidelines, puts others at risk, or must be closed by law. Where we reasonably can, we will explain why. If you think we were wrong, you can ask us to look again.</p>
    <p>The parts of these terms that naturally continue after an account ends still apply, such as those on ownership, disclaimers and liability.</p>
  </> },
  { id: "disclaimers", title: "No guarantees", body: <>
    <p>The site and everything on it are provided “as is” and “as available”. As far as the law allows, we give no warranties of any kind, including that content is accurate, complete or suitable for a purpose, or that the site will be secure and free of errors.</p>
    <p>Resources are written by students and can be wrong or out of date. They do not replace your course, your teacher or professional advice. We make no promise about grades or exam results.</p>
  </> },
  { id: "liability", title: "Limits on our responsibility", body: <>
    <p>As far as the law allows, we are not responsible for indirect or knock-on losses, for lost data, marks, income or opportunities, or for what members and other third parties do or share.</p>
    <p>Nothing in these terms removes responsibility that the law does not let us remove, or takes away rights you have as a consumer.</p>
  </> },
  { id: "indemnity", title: "If your actions cause a claim against us", body: <>
    <p>If someone brings a claim against us because of your content, or because you broke these terms or the law, you agree to cover the reasonable costs and losses that result, as far as the law allows.</p>
  </> },
  { id: "law", title: "Law and disagreements", body: <>
    <p>Please contact us first. Most problems can be solved by talking.</p>
    <p>These terms follow the laws of Bangladesh, and its courts decide any dispute we cannot settle between us. If consumer law where you live gives you the right to use your local courts or law, you keep that right.</p>
  </> },
  { id: "changes", title: "Changes to these terms", body: <>
    <p>We may update these terms when the site or the law changes. The date at the top shows the latest version. If a change matters, we will announce it on the site before it takes effect. If you keep using the site after that, you accept the new version.</p>
  </> },
  { id: "general", title: "Other important points", body: <>
    <ul>
      <li>These terms, the Community Guidelines and the Privacy page are the whole agreement between us about the site.</li>
      <li>If a court finds one part invalid, the rest still applies.</li>
      <li>If we do not enforce a rule once, we can still enforce it later.</li>
      <li>You may not transfer your account or this agreement to someone else. We may transfer it to whoever takes over the site, and we will tell you if that happens.</li>
    </ul>
  </> },
  { id: "contact", title: "Contact us", body: <ContactLine /> },
];

export default function Terms() {
  return (
    <PolicyPage title="Terms of use" intro="The agreement between you and NotesforNotes, in plain words." updated="23 December 2026" sections={sections}
      short={[
        "What you upload stays yours. You let us show it, and let others use it to study.",
        "Share only what you made or have permission to share.",
        "Published resources and notebooks are public. Anyone with a Unote page's PIN can change that page.",
        "We can remove content and suspend accounts that break the rules.",
        "Notes are written by students and can contain mistakes, so check what matters.",
      ]} />
  );
}
