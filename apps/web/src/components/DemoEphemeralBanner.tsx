/** Visible only on Vercel — cloud preview is ephemeral. */
export function DemoEphemeralBanner() {
  if (!process.env.VERCEL) return null;

  return (
    <div
      role="status"
      className="border-b border-amber-500/40 bg-amber-950/90 px-3 py-2 text-center text-sm text-amber-100"
    >
      <strong className="font-semibold">Demo en la nube:</strong> los cambios no
      se guardan (almacenamiento temporal). Edita en local para trabajo
      persistente.
    </div>
  );
}
