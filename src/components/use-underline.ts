"use client";

import { useEffect, useRef, useState } from "react";

export type LinkPos = { left: number; top: number; width: number; height: number };

/**
 * Tracks the offset position of a row of links so an underline can slide between them.
 * A ResizeObserver fires once on observe and again whenever fonts load or a breakpoint
 * changes the link size, so no manual re-measuring is needed.
 */
export function useUnderline() {
  const links = useRef<(HTMLElement | null)[]>([]);
  const [pos, setPos] = useState<LinkPos[] | null>(null);

  useEffect(() => {
    const els = links.current.filter((el): el is HTMLElement => !!el);
    const measure = () => setPos(els.map((el) => ({ left: el.offsetLeft, top: el.offsetTop, width: el.offsetWidth, height: el.offsetHeight })));
    const ro = new ResizeObserver(measure);
    // Observe the row too: a viewport change can move (re-wrap) links without resizing them.
    new Set([...els, ...els.map((el) => el.parentElement)]).forEach((el) => el && ro.observe(el));
    return () => ro.disconnect();
  }, []);

  const linkRef = (i: number) => (el: HTMLElement | null) => {
    links.current[i] = el;
  };

  return { pos, linkRef };
}
