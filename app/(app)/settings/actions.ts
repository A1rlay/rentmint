"use server";

import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { APIError } from "better-auth";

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
