/**
 * Next.js instrumentation — local persistence health on server boot.
 * Skipped / soft on Vercel (ephemeral /tmp is expected).
 */
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME === "edge") return;

  const {
    assertLocalPersistenceHealthy,
    configureSqlitePragmas,
    formatLocalHealthReport,
    prisma,
  } = await import("@video-studio/db");

  try {
    await configureSqlitePragmas(prisma);
    const report = await assertLocalPersistenceHealthy({
      requireDb: !process.env.VERCEL,
      client: prisma,
    });
    if (!report.ok) {
      console.error("[persistence]\n" + formatLocalHealthReport(report));
      if (process.env.LOCAL_PERSISTENCE_STRICT === "1") {
        throw new Error(
          "Local persistence unhealthy. Run pnpm db:push:app (or unset LOCAL_PERSISTENCE_STRICT).",
        );
      }
    } else if (report.issues.length > 0) {
      console.warn("[persistence]\n" + formatLocalHealthReport(report));
    } else {
      console.log(`[persistence] ok — ${report.dbPath}`);
    }
  } catch (err) {
    console.error(
      "[persistence] startup check failed:",
      err instanceof Error ? err.message : err,
    );
    if (process.env.LOCAL_PERSISTENCE_STRICT === "1") throw err;
  }
}
