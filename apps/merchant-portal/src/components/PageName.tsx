"use client";

import { usePathname } from "next/navigation";
import { PORTAL_PAGES } from "@/lib/access";

/** The name, as the menu has it, of the page being opened: shown while its server render runs. */
export function PageName() {
  const pathname = usePathname();
  return PORTAL_PAGES.find((page) => page.href === pathname)?.label ?? "Loading…";
}
