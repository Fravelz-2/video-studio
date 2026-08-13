import { prisma } from "./client";

/** Machine / n8n principal. Default plan is pro so automation is not Gratis-capped. */
export const SYSTEM_USER_ID = "00000000-0000-0000-0000-000000000001";
export const SYSTEM_USER_EMAIL = "system@studio.local";

export async function ensureSystemUser(): Promise<{
  id: string;
  email: string;
  displayName: string;
  plan: string;
}> {
  return prisma.user.upsert({
    where: { id: SYSTEM_USER_ID },
    create: {
      id: SYSTEM_USER_ID,
      email: SYSTEM_USER_EMAIL,
      displayName: "Studio system",
      plan: "pro",
    },
    update: {},
  });
}

export async function ensureUserFromAuth(opts: {
  id: string;
  email: string;
  displayName?: string | null;
}): Promise<{
  id: string;
  email: string;
  displayName: string;
  plan: string;
}> {
  const email = opts.email.trim().toLowerCase();
  const displayName = (opts.displayName ?? "").trim();
  return prisma.user.upsert({
    where: { id: opts.id },
    create: {
      id: opts.id,
      email,
      displayName,
      plan: "free",
    },
    update: {
      email,
      ...(displayName ? { displayName } : {}),
    },
  });
}

export async function getUserById(id: string) {
  return prisma.user.findUnique({ where: { id } });
}

export async function getUserByEmail(email: string) {
  return prisma.user.findUnique({
    where: { email: email.trim().toLowerCase() },
  });
}

export async function setUserPlan(email: string, plan: "free" | "pro") {
  const user = await getUserByEmail(email);
  if (!user) return null;
  return prisma.user.update({
    where: { id: user.id },
    data: { plan },
  });
}
