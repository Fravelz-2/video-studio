import Link from "next/link";
import { DOCS_NAV } from "@/lib/agent-docs";

export default function DocsLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div
      className="min-h-screen bg-background text-foreground"
      style={{ fontSize: 16 }}
    >
      <header className="border-b border-border bg-panel px-4 py-3 sm:px-6">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-4">
          <Link href="/docs" className="text-[1em] font-medium tracking-tight">
            Video Studio · Agent docs
          </Link>
          <Link
            href="/"
            className="text-[0.95em] text-muted hover:text-foreground"
          >
            Abrir studio
          </Link>
        </div>
      </header>
      <div className="mx-auto flex max-w-5xl flex-col gap-8 px-4 py-8 sm:flex-row sm:px-6">
        <nav
          aria-label="Docs"
          className="w-full shrink-0 sm:w-48 sm:sticky sm:top-6 sm:self-start"
        >
          <ul className="flex flex-wrap gap-2 sm:flex-col sm:gap-1">
            {DOCS_NAV.map((item) => (
              <li key={item.href}>
                <Link
                  href={item.href}
                  className="block rounded-md px-2 py-1.5 text-[0.95em] text-muted hover:bg-panel-elevated hover:text-foreground"
                >
                  {item.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <main className="min-w-0 flex-1 text-[1em] leading-relaxed">
          {children}
        </main>
      </div>
    </div>
  );
}
