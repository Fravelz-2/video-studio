"use client";

import { usePathname } from "next/navigation";
import { AuthGate } from "@/components/AuthGate";

const PUBLIC_PREFIXES = ["/login", "/auth", "/docs"];

export function AppAuthShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() || "/";
  const isPublic = PUBLIC_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
  if (isPublic) return children;
  return <AuthGate>{children}</AuthGate>;
}
