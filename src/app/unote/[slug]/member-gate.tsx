import { AtSign } from "lucide-react";
import Link from "next/link";
import { ActionForm, Field, Submit } from "@/components/form";
import { PIN_FIELD } from "@/lib/unote";
import { claimMyPage } from "@/server/actions/unote";

/** The page named after a member, before it exists: set up by them, closed to everyone else. */
export function MemberGate({ slug, mine, signedIn }: { slug: string; mine: boolean; signedIn: boolean }) {
  return (
    <div className="container-page max-w-md py-16">
      <div className="card p-6 text-center">
        <AtSign className="mx-auto size-8 text-brand" aria-hidden />
        <h1 className="mt-3 text-2xl font-semibold break-words">{slug}</h1>
        {mine ? (
          <>
            <p className="mt-2 text-muted">This page is reserved for you. Choose a PIN to start; anyone you give it to can open the page.</p>
            <ActionForm action={claimMyPage} className="mt-4 space-y-4 text-left">
              <Field label="6-digit PIN" name="pin" {...PIN_FIELD} autoFocus hint="If you forget it, we can email you a link to set a new one." />
              <Submit className="btn btn-primary w-full">Set up my page</Submit>
            </ActionForm>
          </>
        ) : (
          <>
            <p className="mt-2 text-muted">This name belongs to a member who has not set up their page yet.</p>
            {!signedIn && <Link href={`/login?next=/unote/${slug}`} className="btn btn-primary mt-4">This is me, log in</Link>}
          </>
        )}
      </div>
      <p className="mt-4 text-center text-sm"><Link href="/unote" className="link">{mine ? "Back to Unote" : "Make your own page"}</Link></p>
    </div>
  );
}
