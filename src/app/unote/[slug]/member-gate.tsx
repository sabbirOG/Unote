import { AtSign, KeyRound } from "lucide-react";
import Link from "next/link";
import { ActionForm, Field, Submit } from "@/components/form";
import { PIN_FIELD } from "@/lib/unote";
import { claimMyPage } from "@/server/actions/unote";
import { openShare } from "../open";

/** A page that does not exist yet. Anyone may start it with a PIN, unless the name is a member's: then only they may. */
export function NewPageGate({ slug, taken, mine, signedIn }: { slug: string; taken: boolean; mine: boolean; signedIn: boolean }) {
  const free = mine || !taken;
  const Icon = taken ? AtSign : KeyRound;
  return (
    <div className="container-page max-w-md py-16">
      <div className="card p-6 text-center">
        <Icon className="mx-auto size-8 text-brand" aria-hidden />
        <h1 className="mt-3 text-2xl font-semibold break-words">{slug}</h1>
        {free ? (
          <>
            <p className="mt-2 text-muted">{mine ? "This page is reserved for you." : "There is no page with this name yet."} Choose a PIN to start it. Anyone you give the PIN to can open the page.</p>
            <ActionForm action={mine ? claimMyPage : openShare} className="mt-4 space-y-4 text-left">
              <input type="hidden" name="name" value={slug} />
              <Field label="6-digit PIN" name="pin" {...PIN_FIELD} autoFocus hint={signedIn ? "If you forget it, we can email you a link to set a new one." : "Write it down. It cannot be shown again."} />
              <Submit className="btn btn-primary w-full">{mine ? "Set up my page" : "Make this page"}</Submit>
            </ActionForm>
          </>
        ) : (
          <>
            <p className="mt-2 text-muted">This name belongs to a member who has not set up their page yet.</p>
            {!signedIn && <Link href={`/login?next=/unote/${slug}`} className="btn btn-primary mt-4">This is me, log in</Link>}
          </>
        )}
      </div>
      <p className="mt-4 text-center text-sm"><Link href="/unote" className="link">{free ? "Back to Unote" : "Make your own page"}</Link></p>
    </div>
  );
}
