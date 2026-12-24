"use client";

import { Loader2, Lock } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ActionForm, Field, Submit } from "@/components/form";
import { PIN_FIELD } from "@/lib/unote";
import { openWithKey, openWithPin } from "@/server/actions/unote";

/** Asks for the PIN. A scanned QR code brings a key along instead, so nothing has to be typed. */
export function PinGate({ slug }: { slug: string }) {
  const router = useRouter();
  const [scanning, setScanning] = useState(false);
  useEffect(() => {
    const key = /^#k=([0-9a-f]{64})$/.exec(location.hash)?.[1];
    if (!key) return;
    // Out of the address bar, so it is not copied along with the link.
    history.replaceState(null, "", location.pathname);
    setScanning(true);
    openWithKey(slug, key).then((ok) => (ok ? router.refresh() : setScanning(false)), () => setScanning(false));
  }, [slug, router]);

  return (
    <div className="container-page max-w-md py-16">
      <div className="card p-6 text-center">
        <Lock className="mx-auto size-8 text-brand" aria-hidden />
        <h1 className="mt-3 text-2xl font-semibold break-words">{slug}</h1>
        {scanning ? <p role="status" className="mt-4 flex items-center justify-center gap-2 text-muted"><Loader2 className="size-4 animate-spin" aria-hidden />Opening…</p> : (
          <ActionForm action={openWithPin} className="mt-4 space-y-4 text-left">
            <input type="hidden" name="slug" value={slug} />
            <Field label="6-digit PIN" name="pin" {...PIN_FIELD} autoFocus hint="Ask the person who made this page." />
            <Submit className="btn btn-primary w-full">Open page</Submit>
            <p className="text-center text-sm"><Link href={`/forgot-pin?page=${slug}`} className="link">Forgot PIN?</Link></p>
          </ActionForm>
        )}
      </div>
      <p className="mt-4 text-center text-sm"><Link href="/unote" className="link">Make your own page</Link></p>
    </div>
  );
}
