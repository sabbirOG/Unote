"use client";

import { useEffect, useRef } from "react";
import { useFormStateContext } from "./form";

type Api = {
  render(el: HTMLElement, options: Record<string, unknown>): string;
  reset(id: string): void;
  remove(id: string): void;
};
const api = () => (window as unknown as { turnstile?: Api }).turnstile;
const SRC = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

/** The "are you human" box. It adds a hidden `cf-turnstile-response` field to the form around it. */
export function Turnstile({ siteKey }: { siteKey?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const widget = useRef<string>(undefined);
  const { state } = useFormStateContext();

  useEffect(() => {
    if (!siteKey) return;
    let timer: ReturnType<typeof setInterval> | undefined;
    if (!document.querySelector(`script[src="${SRC}"]`)) {
      const script = document.createElement("script");
      script.src = SRC;
      script.async = true;
      document.head.append(script);
    }
    timer = setInterval(() => {
      if (!api() || !box.current) return;
      clearInterval(timer);
      widget.current = api()!.render(box.current, { sitekey: siteKey, theme: "light", size: "flexible" });
    }, 100);
    return () => {
      clearInterval(timer);
      if (widget.current) api()?.remove(widget.current);
      widget.current = undefined;
    };
  }, [siteKey]);

  // A pass works once, so every answer from the server needs a new one.
  useEffect(() => {
    if (state && widget.current) api()?.reset(widget.current);
  }, [state]);

  return siteKey ? <div ref={box} data-bot-check className="min-h-[65px]" /> : null;
}
