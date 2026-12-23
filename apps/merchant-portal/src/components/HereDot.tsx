"use client";

import { useEffect, useRef } from "react";

/**
 * The live green stop that marks the page you are on. It rides along the route to the next stop
 * instead of blinking out here and in there (round 5). Until the browser has measured where the
 * stop is, the link itself is green (`stop` in Sidebar.tsx), so the menu is right with no script.
 * It moves by transform only, and `prefers-reduced-motion` makes the move instant (globals.css).
 */
export function HereDot({ at }: { at: string }) {
  const dot = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const el = dot.current;
    const route = el?.parentElement;
    if (!el || !route) return;
    const place = () => {
      const here = route.querySelector<HTMLElement>("[aria-current=page] [data-stop]");
      // No stop here (the admin's other list), or a menu this width does not show.
      if (!here || here.offsetWidth === 0) {
        route.removeAttribute("data-ride");
        return;
      }
      const a = route.getBoundingClientRect();
      const b = here.getBoundingClientRect();
      // The pressed link is shrunk for a moment; its centre is not moved by that.
      const size = here.offsetWidth;
      el.style.width = el.style.height = `${size}px`;
      el.style.transform = `translate(${(b.left + b.right) / 2 - a.left - size / 2}px, ${(b.top + b.bottom) / 2 - a.top - size / 2}px)`;
      route.setAttribute("data-ride", "");
    };
    place();
    const watch = new ResizeObserver(place);
    watch.observe(route);
    return () => watch.disconnect();
  }, [at]);
  return <span ref={dot} aria-hidden className="here-dot absolute left-0 top-0 rounded-full bg-live ring-[5px] ring-deep-line" />;
}
