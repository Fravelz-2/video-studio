/**
 * Flip a user's plan in Postgres.
 *   pnpm user:set-plan --email you@gmail.com --plan pro
 */
import { ensureSystemUser, setUserPlan } from "@video-studio/db";

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  if (i === -1) return undefined;
  return process.argv[i + 1];
}

async function main() {
  const email = arg("email")?.trim();
  const planRaw = arg("plan")?.trim().toLowerCase();
  if (!email || (planRaw !== "free" && planRaw !== "pro")) {
    console.error(
      "Usage: pnpm user:set-plan --email you@gmail.com --plan pro|free",
    );
    process.exit(1);
  }

  await ensureSystemUser();
  const updated = await setUserPlan(email, planRaw);
  if (!updated) {
    console.error(`No user with email ${email}`);
    process.exit(1);
  }
  console.log(`ok ${updated.email} → ${updated.plan}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
