"use client";

import { useLayoutEffect, useRef, useState } from "react";

/** A paragraph cut to a few lines, with "Read more" only when there is more to read. */
export function ExpandableText({ text, className = "" }: { text: string; className?: string }) {
  const ref = useRef<HTMLParagraphElement>(null);
  const [open, setOpen] = useState(false);
  const [overflows, setOverflows] = useState(false);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const check = () => setOverflows(el.scrollHeight > el.clientHeight + 1);
    check();
    const ro = new ResizeObserver(check);
    ro.observe(el);
    return () => ro.disconnect();
  }, [text]);

  return (
    <div className="flex flex-col items-start gap-1.5">
      <p ref={ref} className={`${open ? "" : "line-clamp-3"} ${className}`}>
        {text}
      </p>
      {(overflows || open) && (
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          className="min-h-9 text-sm font-semibold text-accent-soft hover:text-white"
        >
          {open ? "Show less" : "Read more"}
        </button>
      )}
    </div>
  );
}
