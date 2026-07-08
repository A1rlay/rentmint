"use server";

import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { APIError } from "better-auth";

export async function signIn(formData: FormData) {
  const email = formData.get("email") as string;
  const password = formData.get("password") as string;

  try {
    await auth.api.signInEmail({
      body: { email, password },
    });
  } catch (e) {
    if (e instanceof APIError) {
      // Re-throw with a user-facing message embedded in search params
      redirect(`/login?error=${encodeURIComponent("Credenciales incorrectas")}`);
    }
    throw e;
  }

  redirect("/dashboard");
}

export async function signUp(formData: FormData) {
  const name = formData.get("name") as string;
  const email = formData.get("email") as string;
  const password = formData.get("password") as string;

  try {
    await auth.api.signUpEmail({
      body: { name, email, password },
    });
  } catch (e) {
    if (e instanceof APIError) {
      redirect(
        `/signup?error=${encodeURIComponent("No se pudo crear la cuenta. El correo podría ya estar registrado.")}`
      );
    }
    throw e;
  }

  redirect("/dashboard");
}

export async function signOut() {
  await auth.api.signOut({
    headers: new Headers(),
  });
  redirect("/login");
}
