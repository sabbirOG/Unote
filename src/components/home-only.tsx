"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

/** Shows its content on the homepage and nowhere else. */
export function HomeOnly({ children }: { children: ReactNode }) {
  return usePathname() === "/" ? children : null;
}
