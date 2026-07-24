import Link from "next/link";

type Props = {
  params: Promise<{ id: string }>;
};

export default async function EditPage({ params }: Props) {
  const { id } = await params;

  return (
    <main className="flex min-h-full flex-col">
      <header className="flex items-center justify-between border-b border-border px-4 py-3">
        <div className="flex items-center gap-4">
          <Link href="/" className="text-sm text-muted hover:text-accent">
            ← Automate
          </Link>
          <h1 className="text-sm font-medium text-foreground">
            Editor · <span className="font-mono text-muted">{id}</span>
          </h1>
        </div>
        <p className="text-xs text-muted">Timeline P5 · layout stub P1</p>
      </header>

      <div className="grid flex-1 grid-cols-1 lg:grid-cols-[220px_1fr_260px]">
        <aside className="border-r border-border bg-panel p-4 text-sm text-muted">
          Media bin
        </aside>
        <section className="flex flex-col">
          <div className="flex flex-1 items-center justify-center bg-background text-muted">
            Preview
          </div>
          <div className="h-40 border-t border-border bg-panel p-4 text-sm text-muted">
            Timeline
          </div>
        </section>
        <aside className="border-l border-border bg-panel p-4 text-sm text-muted">
          Inspector · AI panel
        </aside>
      </div>
    </main>
  );
}
