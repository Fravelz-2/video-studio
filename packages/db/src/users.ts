import { prisma } from "./client";
import {
  clearPrincipalCache,
  peekPrincipalCache,
  principalCacheMatches,
  putPrincipalCache,
  type PrincipalRow,
} from "./principal-cache";

/** Machine / n8n principal. Default plan is pro so automation is not Gratis-capped. */
export const SYSTEM_USER_ID = "00000000-0000-0000-0000-000000000001";
export const SYSTEM_USER_EMAIL = "system@studio.local";

function toRow(u: {
  id: string;
  email: string;
  displayName: string;
  plan: string;
}): PrincipalRow {
  return {
    id: u.id,
    email: u.email,
    displayName: u.displayName,
    plan: u.plan,
  };
}

export async function ensureSystemUser(): Promise<PrincipalRow> {
  const cached = peekPrincipalCache(SYSTEM_USER_ID);
  if (cached) return cached;

  const existing = await prisma.user.findUnique({
    where: { id: SYSTEM_USER_ID },
  });
  if (existing) {
    const row = toRow(existing);
    putPrincipalCache(row);
    return row;
  }

  const created = await prisma.user.upsert({
    where: { id: SYSTEM_USER_ID },
    create: {
      id: SYSTEM_USER_ID,
      email: SYSTEM_USER_EMAIL,
      displayName: "Studio system",
      plan: "pro",
    },
    update: {},
  });
  const row = toRow(created);
  putPrincipalCache(row);
  return row;
}

export async function ensureUserFromAuth(opts: {
  id: string;
  email: string;
  displayName?: string | null;
}): Promise<PrincipalRow> {
  const email = opts.email.trim().toLowerCase();
  const displayName = (opts.displayName ?? "").trim();

  const cached = peekPrincipalCache(opts.id);
  if (cached && principalCacheMatches(cached, { email, displayName })) {
    return cached;
  }

  const existing = await prisma.user.findUnique({ where: { id: opts.id } });
  if (
    existing &&
    existing.email === email &&
    (!displayName || existing.displayName === displayName)
  ) {
    const row = toRow(existing);
    putPrincipalCache(row);
    return row;
  }

  const saved = await prisma.user.upsert({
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
  const row = toRow(saved);
  putPrincipalCache(row);
  return row;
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
  const updated = await prisma.user.update({
    where: { id: user.id },
    data: { plan },
  });
  clearPrincipalCache(user.id);
  return updated;
}
