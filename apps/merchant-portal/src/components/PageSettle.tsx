"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";

/**
 * Lets a page's entrance motion run once, when the page is opened (round 3). The board and the
 * overview refresh every 8 seconds (AutoRefresh), and a refresh can mount their blocks again,
 * which replayed the rise-in, the ring and the bars: the page faded and rose every 8 seconds.
 * The entrance classes in globals.css apply only while <html> is not `data-settled`; this marks
 * it settled once the motion is over and clears the mark only on a real navigation.
 */
export function PageSettle() {
  const pathname = usePathname();
  useEffect(() => {
    const root = document.documentElement;
    delete root.dataset.settled;
    const done = setTimeout(() => { root.dataset.settled = "1"; }, 1200);
    return () => clearTimeout(done);
  }, [pathname]);
  return null;
}
