"use client";

import { useLayoutEffect, useRef } from "react";

/** A text box that is always as tall as its text (Safari 17 has no `field-sizing`). */
export function AutoTextarea({ minRows = 2, ...props }: React.ComponentProps<"textarea"> & { minRows?: number }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const fit = () => {
      // Shrinking to "auto" first can make the surrounding dialog jump, so put its scroll back.
      const scroller = el.closest(".modal");
      const top = scroller?.scrollTop ?? 0;
      el.style.height = "auto";
      el.style.height = `${el.scrollHeight + el.offsetHeight - el.clientHeight}px`;
      if (scroller) scroller.scrollTop = top;
    };
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, [props.value]);
  return <textarea ref={ref} rows={minRows} {...props} className={`auto-textarea ${props.className ?? ""}`} />;
}
