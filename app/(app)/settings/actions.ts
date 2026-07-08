"use server";

import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { APIError } from "better-auth";

export async function updateName(formData: FormData) {
  const name = (formData.get("name") as string)?.trim();
  if (!name) {
    redirect(`/settings?error=${encodeURIComponent("El nombre no puede estar vacío")}`);
  }

  try {
    const hdrs = await headers();
    await auth.api.updateUser({ body: { name }, headers: hdrs });
  } catch (e) {
    if (e instanceof APIError) {
      redirect(`/settings?error=${encodeURIComponent("No se pudo actualizar el nombre")}`);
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
    redirect(`/settings?error=${encodeURIComponent("Las contraseñas nuevas no coinciden")}`);
  }
  if (newPassword.length < 8) {
    redirect(`/settings?error=${encodeURIComponent("La contraseña debe tener al menos 8 caracteres")}`);
  }

  try {
    const hdrs = await headers();
    await auth.api.changePassword({
      body: { currentPassword, newPassword, revokeOtherSessions: false },
      headers: hdrs,
    });
  } catch (e) {
    if (e instanceof APIError) {
      redirect(`/settings?error=${encodeURIComponent("Contraseña actual incorrecta")}`);
    }
    throw e;
  }

  redirect("/settings?success=password");
}
