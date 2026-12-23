import Link from "next/link";

/** The line under each form that leads to the other one, keeping the page the visitor was heading to. */
export function AuthTabs({ active, next }: { active: "login" | "register"; next: string }) {
  const [question, page, label] = active === "login" ? ["New here?", "register", "Sign up"] : ["Already have an account?", "login", "Log in"];
  return (
    <nav aria-label="Account" className="mt-6 text-center text-sm">
      {question} <Link href={`/${page}?next=${encodeURIComponent(next)}`} className="font-semibold underline decoration-2 underline-offset-4 hover:decoration-[#f59300]">{label}</Link>
    </nav>
  );
}
