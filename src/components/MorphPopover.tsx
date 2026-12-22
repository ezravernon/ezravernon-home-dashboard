"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { morph } from "@/lib/morph";

const MARGIN = 10;

/**
 * A button that turns into a panel: the panel grows out of the button and
 * shrinks back into it. Base for every dropdown (see Select).
 */
export function MorphPopover({
  trigger,
  className = "",
  ariaLabel,
  popup = "menu",
  disabled,
  children,
}: {
  trigger: React.ReactNode;
  className?: string;
  ariaLabel?: string;
  popup?: "menu" | "listbox";
  disabled?: boolean;
  children: (close: () => void) => React.ReactNode;
}) {
  const [button, setButton] = useState<HTMLButtonElement | null>(null);
  const [open, setOpen] = useState(false);
  const onClosed = useCallback(() => {
    setOpen(false);
    button?.focus({ preventScroll: true });
  }, [button]);
  return (
    <>
      <button
        ref={setButton}
        type="button"
        className={className}
        style={open ? { opacity: 0 } : undefined}
        aria-haspopup={popup}
        aria-expanded={open}
        aria-label={ariaLabel}
        disabled={disabled}
        onClick={() => setOpen(true)}
      >
        {trigger}
      </button>
      {open && button && createPortal(<Panel anchor={button} popup={popup} label={ariaLabel} onClosed={onClosed}>{children}</Panel>, document.body)}
    </>
  );
}

function Panel({
  anchor,
  popup,
  label,
  onClosed,
  children,
}: {
  anchor: HTMLButtonElement;
  popup: "menu" | "listbox";
  label?: string;
  onClosed: () => void;
  children: (close: () => void) => React.ReactNode;
}) {
  const panel = useRef<HTMLDivElement>(null);
  const [closing, setClosing] = useState(false);
  const close = useCallback(() => setClosing(true), []);

  useLayoutEffect(() => {
    const el = panel.current!;
    const from = anchor.getBoundingClientRect();
    el.style.minWidth = `${from.width}px`;
    const { offsetWidth: w, offsetHeight: h } = el;
    const clamp = (v: number, size: number, max: number) => Math.max(MARGIN, Math.min(v, max - size - MARGIN));
    // Cover the button; open upwards when there's no room below it.
    const down = from.top + h + MARGIN <= window.innerHeight;
    el.style.left = `${clamp(from.left + w + MARGIN <= window.innerWidth ? from.left : from.right - w, w, window.innerWidth)}px`;
    el.style.top = `${clamp(down ? from.top : from.bottom - h, h, window.innerHeight)}px`;
    const animation = morph(el, from, { radius: 14 });
    const first = el.querySelector<HTMLElement>('[aria-selected="true"]') ?? el.querySelector<HTMLElement>("button");
    first?.focus({ preventScroll: true });
    first?.scrollIntoView({ block: "nearest" });
    return () => animation?.cancel();
  }, [anchor]);

  useEffect(() => {
    if (!closing) return;
    const animation = morph(panel.current!, anchor.getBoundingClientRect(), { radius: 14, duration: 200, close: true });
    if (!animation) return onClosed();
    animation.onfinish = onClosed;
    return () => animation.cancel();
  }, [closing, anchor, onClosed]);

  // The button moves when the window does (rotation, keyboard): just close.
  useEffect(() => {
    window.addEventListener("resize", close);
    return () => window.removeEventListener("resize", close);
  }, [close]);

  function onKeyDown(e: React.KeyboardEvent) {
    e.stopPropagation();
    if (e.key === "Escape" || e.key === "Tab") {
      e.preventDefault();
      return close();
    }
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault();
    const items = [...panel.current!.querySelectorAll<HTMLElement>("button:not(:disabled)")];
    const at = items.indexOf(document.activeElement as HTMLElement);
    items[(at + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length]?.focus();
  }

  return (
    <div className="morph-layer" onClick={(e) => (e.stopPropagation(), e.target === e.currentTarget && close())}>
      <div ref={panel} className={`morph-panel ${closing ? "closing" : ""}`} role={popup} aria-label={label} onKeyDown={onKeyDown}>
        {children(close)}
      </div>
    </div>
  );
}
