"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { dal } from "@/lib/dal";

async function getOwner() {
  const hdrs = await headers();
  const session = await auth.api.getSession({ headers: hdrs });
  if (!session) throw new Error("No autenticado");
  return session.user;
}

export async function restoreTenantAction(tenantId: string): Promise<{ ok: boolean }> {
  const owner = await getOwner();
  const scoped = dal(owner.id);
  const ok = await scoped.tenants.restore(tenantId);
  revalidatePath("/tenants/archived");
  revalidatePath("/dashboard");
  return { ok };
}
