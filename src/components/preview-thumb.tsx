"use client";

import { useState } from "react";

/** The first-page picture that visitors will see, for the moderator. Nothing when there is none yet. */
export function PreviewThumb({ noteId }: { noteId: string }) {
  const [gone, setGone] = useState(false);
  if (gone) return null;
  // eslint-disable-next-line @next/next/no-img-element -- only members may fetch it, so it cannot be optimised.
  return <img src={`/api/notes/${noteId}/preview`} alt="First page, as visitors will see it" title="First page, as visitors will see it" loading="lazy" onError={() => setGone(true)} className="h-20 w-auto shrink-0 rounded-md border border-line bg-white object-contain" />;
}
