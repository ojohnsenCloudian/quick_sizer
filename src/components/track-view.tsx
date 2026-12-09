"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { trackPageView } from "@/lib/track";

export function TrackView() {
  const pathname = usePathname();

  useEffect(() => {
    if (/^\/(admin|analytics)(\/|$)/.test(pathname)) return;
    trackPageView(pathname);
  }, [pathname]);

  return null;
}
