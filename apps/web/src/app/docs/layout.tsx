import type { Metadata } from "next";
import Link from "next/link";
import { DocsNav } from "@/components/docs/DocsNav";

export const metadata: Metadata = {
  title: {
    default: "Agent docs",
    template: "%s · Video Studio Docs",
  },
  description:
    "Cómo operar Video Studio por API: auth, playbooks y referencia HTTP.",
  robots: { index: true, follow: true },
  openGraph: {
    type: "website",
    siteName: "Video Studio Docs",
    title: "Agent docs",
    description:
      "Cómo operar Video Studio por API: auth, playbooks y referencia HTTP.",
  },
};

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
          <Link
            href="/docs"
            className="inline-flex items-center gap-2 text-[1em] font-medium tracking-tight text-foreground no-underline"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/brand/logo.svg"
              alt=""
              width={22}
              height={22}
              className="rounded-sm"
            />
            <span>
              Video Studio{" "}
              <span className="font-normal text-muted">· Agent docs</span>
            </span>
          </Link>
          <nav aria-label="Accesos rápidos" className="flex items-center gap-4">
            <Link
              href="/"
              className="text-[0.95em] text-muted hover:text-foreground"
            >
              Abrir studio
            </Link>
          </nav>
        </div>
      </header>
      <div className="mx-auto flex max-w-5xl flex-col gap-8 px-4 py-8 sm:flex-row sm:px-6">
        <DocsNav />
        <main className="min-w-0 flex-1 text-[1em] leading-relaxed">
          {children}
        </main>
      </div>
    </div>
  );
}
