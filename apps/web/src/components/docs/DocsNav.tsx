"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { DOCS_NAV } from "@/components/docs/docs-nav-data";

export function DocsNav() {
  const pathname = usePathname();

  return (
    <nav
      aria-label="Documentación"
      className="w-full shrink-0 sm:w-48 sm:sticky sm:top-6 sm:self-start"
    >
      <p className="mb-2 px-2 text-[0.75em] font-medium uppercase tracking-[0.14em] text-muted">
        Secciones
      </p>
      <ul className="flex flex-wrap gap-2 sm:flex-col sm:gap-1">
        {DOCS_NAV.map((item) => {
          const active = pathname === item.href;
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={
                  active
                    ? "block rounded-md bg-panel-elevated px-2 py-1.5 text-[0.95em] text-foreground"
                    : "block rounded-md px-2 py-1.5 text-[0.95em] text-muted hover:bg-panel-elevated hover:text-foreground"
                }
              >
                {item.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
