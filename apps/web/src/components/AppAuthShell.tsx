"use client";

import { usePathname } from "next/navigation";
import { AuthGate } from "@/components/AuthGate";
import { FirebaseSessionRefresh } from "@/components/FirebaseSessionRefresh";

const PUBLIC_PREFIXES = ["/login", "/auth", "/docs"];

export function AppAuthShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() || "/";
  const isPublic = PUBLIC_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
  if (isPublic) {
    return (
      <>
        <FirebaseSessionRefresh />
        {children}
      </>
    );
  }
  return (
    <>
      <FirebaseSessionRefresh />
      <AuthGate>{children}</AuthGate>
    </>
  );
}
