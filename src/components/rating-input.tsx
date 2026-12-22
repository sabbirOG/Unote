"use client";

import { Star } from "lucide-react";
import { useState } from "react";
import { cn } from "@/lib/utils";

export function RatingInput({ initial = 0 }: { initial?: number }) {
  const [value, setValue] = useState(initial);
  const [hover, setHover] = useState(0);
  return (
    <fieldset>
      <legend className="label">Your rating</legend>
      <div className="flex gap-1" onMouseLeave={() => setHover(0)}>
        {[1, 2, 3, 4, 5].map((i) => (
          <label key={i} onMouseEnter={() => setHover(i)} className="rounded p-0.5 has-focus-visible:outline-2 has-focus-visible:outline-brand">
            <input type="radio" name="rating" value={i} className="sr-only" checked={value === i} onChange={() => setValue(i)} />
            <Star aria-hidden className={cn("size-7 transition-colors", i <= (hover || value) ? "fill-marker text-marker" : "text-ink/20")} />
            <span className="sr-only">{i} star{i > 1 && "s"}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
