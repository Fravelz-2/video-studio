/** Visible on Vercel only when Postgres is not configured (legacy demo). */
export function DemoEphemeralBanner() {
  if (!process.env.VERCEL) return null;
  const durable = /^postgres(ql)?:\/\//i.test(process.env.DATABASE_URL ?? "");
  if (durable) return null;

  return (
    <div
      role="status"
      className="border-b border-amber-500/40 bg-amber-950/90 px-3 py-2 text-center text-sm text-amber-100"
    >
      <strong className="font-semibold">Demo en la nube:</strong> los cambios no
      se guardan (almacenamiento temporal). Configura Postgres — ver
      docs/ops/cloud-accounts.md.
    </div>
  );
}
