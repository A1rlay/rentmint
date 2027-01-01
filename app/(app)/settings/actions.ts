"use server";

import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { APIError } from "better-auth";
import { requireApprovedSession } from "@/lib/session";
import { dalFor } from "@/lib/dal";
import { recordAudit } from "@/lib/audit";
import { isValidClabe } from "@/lib/queue";

export async function updateName(formData: FormData) {
  const name = (formData.get("name") as string)?.trim();
  if (!name) {
    redirect(`/settings?error=${encodeURIComponent("Escribe tu nombre antes de guardar.")}`);
  }

  try {
    const hdrs = await headers();
    await auth.api.updateUser({ body: { name }, headers: hdrs });
  } catch (e) {
    if (e instanceof APIError) {
      redirect(`/settings?error=${encodeURIComponent("No pudimos guardar tu nombre. Vuelve a intentarlo en un momento.")}`);
    }
    throw e;
  }

  redirect("/settings?success=name");
}

export async function changePassword(formData: FormData) {
  const currentPassword = formData.get("currentPassword") as string;
  const newPassword = formData.get("newPassword") as string;
  const confirmPassword = formData.get("confirmPassword") as string;

  if (newPassword !== confirmPassword) {
    redirect(`/settings?error=${encodeURIComponent("Las dos contraseñas nuevas no son iguales. Escríbelas otra vez.")}`);
  }
  if (newPassword.length < 8) {
    redirect(`/settings?error=${encodeURIComponent("La contraseña nueva necesita al menos 8 caracteres.")}`);
  }

  try {
    const hdrs = await headers();
    await auth.api.changePassword({
      body: { currentPassword, newPassword, revokeOtherSessions: true },
      headers: hdrs,
    });
  } catch (e) {
    if (e instanceof APIError) {
      redirect(`/settings?error=${encodeURIComponent("No pudimos cambiar la contraseña. Revisa que la contraseña actual esté bien escrita e inténtalo de nuevo.")}`);
    }
    throw e;
  }

  redirect("/settings?success=password");
}

export async function updatePayInfo(formData: FormData): Promise<void> {
  const session = await requireApprovedSession();
  const scoped = dalFor(session);

  // Trimmed, then cut to the column's limit; empty means "not given".
  const field = (key: string, max: number): string | null => {
    const raw = formData.get(key);
    const value = typeof raw === "string" ? raw.trim().slice(0, max).trim() : "";
    return value === "" ? null : value;
  };

  const bank = field("payBank", 80);
  const holder = field("payHolder", 120);
  const note = field("payNote", 300);
  const clabeRaw = formData.get("payClabe");
  const clabe =
    typeof clabeRaw === "string" && clabeRaw.replace(/\s/g, "") !== ""
      ? clabeRaw.replace(/\s/g, "")
      : null;
  if (clabe !== null && !isValidClabe(clabe)) {
    redirect(`/settings?error=${encodeURIComponent("Revisa la CLABE: son 18 dígitos y alguno no coincide.")}`);
  }

  const updated = await scoped.organization.updatePayInfo({ bank, holder, clabe, note });
  if (!updated) throw new Error("organization.updatePayInfo: no organization row was updated");

  await recordAudit({
    orgId: session.orgId,
    actorType: "owner",
    actorId: session.user.id,
    action: "organization.pay_info_updated",
    entityType: "organization",
    entityId: session.orgId,
  });

  redirect("/settings?success=pay");
}
