import { useCallback, useEffect, type RefObject } from "react";

/** How far a finger moves before we decide what it is doing, and how far or fast it must go to count. */
const DECIDE = 8;
const FAR = 80;
const FAST = 0.4; // px per ms

/** Whether the touched thing has a use of its own for a sideways swipe: typing, drawing, deleting, scrolling. */
function taken(from: EventTarget | null, sheet: Element) {
  if (!(from instanceof Element) || from.closest("input, textarea, select, [contenteditable]")) return true;
  for (let el: Element | null = from; el && el !== sheet; el = el.parentElement) {
    const style = getComputedStyle(el);
    if (style.touchAction !== "auto" && style.touchAction !== "manipulation") return true;
    if (/auto|scroll/.test(style.overflowX) && el.scrollWidth > el.clientWidth + 1) return true;
    if (style.position === "fixed" || el.tagName === "DIALOG") return true; // a panel or window above the page
  }
  return false;
}

/**
 * A full-screen menu that lives off the left edge: it follows a finger swiping right to open and left to close.
 * Returns `slide`, which does the same for the buttons.
 */
export function useSwipeSheet(sheet: RefObject<HTMLDialogElement | null>) {
  const slide = useCallback((open: boolean, from = open ? -innerWidth : 0) => {
    const el = sheet.current;
    if (!el) return;
    if (open && !el.open) el.showModal();
    el.style.transform = "";
    el.style.setProperty("--shade", open ? "1" : "0");
    const to = open ? 0 : -innerWidth;
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const move = el.animate([{ transform: `translateX(${from}px)` }, { transform: `translateX(${to}px)` }], { duration: still ? 0 : 220, easing: "ease-out", fill: "forwards" });
    move.onfinish = () => {
      if (!open) el.close();
      move.cancel();
    };
  }, [sheet]);

  useEffect(() => {
    const el = sheet.current;
    if (!el) return;
    let start: { x: number; y: number; at: number; open: boolean } | null = null;
    let shift: number | null = null; // set once the finger is moving the menu
    let last = { x: 0, at: 0 }, speed = 0;

    const down = (e: TouchEvent) => {
      if (shift !== null) return finish(false); // a second finger: put it back
      start = null;
      if (e.touches.length !== 1 || el.getAnimations().length || matchMedia("(min-width: 64rem)").matches) return;
      if ((visualViewport?.scale ?? 1) > 1.01 || document.fullscreenElement || getSelection()?.isCollapsed === false) return;
      if (!el.open && document.querySelector("dialog[open]")) return;
      if (taken(e.target, el)) return;
      const { clientX: x, clientY: y } = e.touches[0];
      start = { x, y, at: e.timeStamp, open: el.open };
      last = { x, at: e.timeStamp };
      speed = 0;
    };
    const move = (e: TouchEvent) => {
      if (!start) return;
      const { clientX: x, clientY: y } = e.touches[0];
      const dx = x - start.x, dy = y - start.y;
      if (shift === null) {
        if (Math.hypot(dx, dy) < DECIDE) return;
        const wanted = start.open ? dx < 0 : dx > 0;
        if (!wanted || Math.abs(dx) < Math.abs(dy) * 1.5 || !e.cancelable) { start = null; return; }
        if (!start.open) {
          el.showModal();
          el.focus({ preventScroll: true }); // rather than ringing the close button
        }
      }
      if (e.cancelable) e.preventDefault(); // no scrolling, no tap at the end
      if (e.timeStamp > last.at) speed = (x - last.x) / (e.timeStamp - last.at);
      last = { x, at: e.timeStamp };
      shift = Math.min(0, Math.max(-innerWidth, start.open ? dx : dx - innerWidth));
      el.style.transform = `translateX(${shift}px)`;
      el.style.setProperty("--shade", String(1 + shift / innerWidth));
    };
    /** Goes the way it was heading when far or fast enough, and back where it came from otherwise. */
    const finish = (counts: boolean) => {
      const was = start, at = shift;
      start = shift = null;
      if (!was || at === null) return;
      const gone = was.open ? -at : at + innerWidth;
      const pace = was.open ? -speed : speed;
      const done = counts && (pace > FAST || (gone > FAR && pace > -FAST));
      slide(done ? !was.open : was.open, at);
    };
    const up = () => finish(true);
    const cancel = () => finish(false);
    // Closed some other way (Escape, a link): nothing of the swipe is left behind.
    const closed = () => {
      start = shift = null;
      el.style.transform = "";
      el.style.removeProperty("--shade");
    };
    document.addEventListener("touchstart", down, { passive: true });
    document.addEventListener("touchmove", move, { passive: false });
    document.addEventListener("touchend", up);
    document.addEventListener("touchcancel", cancel);
    el.addEventListener("close", closed);
    return () => {
      document.removeEventListener("touchstart", down);
      document.removeEventListener("touchmove", move);
      document.removeEventListener("touchend", up);
      document.removeEventListener("touchcancel", cancel);
      el.removeEventListener("close", closed);
    };
  }, [sheet, slide]);

  return slide;
}
