/**
 * "Morph" animations: something new grows out of the thing that was tapped.
 * Used by dropdown menus, widget pages and the profile picker. Animates
 * clip-path only, so nothing is laid out again while it runs (A10 iPad).
 */
type Rect = { left: number; top: number; right: number; bottom: number };

const EASE = "cubic-bezier(0.22, 1, 0.36, 1)";
/** A tap further back than this has nothing to do with what's opening now. */
const FRESH_MS = 1500;

let origin: { rect: Rect; at: number } | null = null;

/** Remember what was tapped, for the page or screen that is about to open. */
export function setMorphOrigin(el: Element) {
  origin = { rect: el.getBoundingClientRect(), at: Date.now() };
}

export const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Animate `el` between the outline of `from` and its own full size. */
export function morph(el: HTMLElement, from: Rect, { radius = 18, duration = 320, close = false } = {}): Animation | null {
  if (reducedMotion()) return null;
  const to = el.getBoundingClientRect();
  const small = `inset(${from.top - to.top}px ${to.right - from.right}px ${to.bottom - from.bottom}px ${from.left - to.left}px round ${radius}px)`;
  const full = `inset(0px 0px 0px 0px round ${radius}px)`;
  return el.animate({ clipPath: close ? [full, small] : [small, full] }, { duration, easing: EASE, fill: close ? "forwards" : "none" });
}

/** Grow `el` out of the last tapped element, if there was one just now. */
export function morphFromOrigin(el: HTMLElement): Animation | null {
  if (!origin || Date.now() - origin.at > FRESH_MS) return null;
  return morph(el, origin.rect, { duration: 420 });
}
