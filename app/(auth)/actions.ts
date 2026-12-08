"use server";

import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { APIError } from "better-auth";
import { db, user as userTable, organization } from "@/lib/db";
import { BUSINESS_TYPES, DEFAULT_MODULES } from "@/lib/db";
import type { BusinessType } from "@/lib/db";
import { recordAudit } from "@/lib/audit";

export async function signIn(formData: FormData) {
  const email = formData.get("email") as string;
  const password = formData.get("password") as string;

  try {
    await auth.api.signInEmail({
      body: { email, password },
    });
  } catch (e) {
    if (e instanceof APIError) {
      redirect(`/login?error=${encodeURIComponent("El correo o la contraseña no coinciden. Revísalos e inténtalo de nuevo.")}`);
    }
    throw e;
  }

  // Where they land depends on whether an operator has approved them yet.
  // The (app) layout would bounce an unapproved account anyway; sending them
  // straight to /pendiente avoids a pointless flash of the dashboard shell.
  redirect("/dashboard");
}

const SignUpSchema = z.object({
  name: z.string().trim().min(1, "Escribe tu nombre completo.").max(200, "El nombre es demasiado largo: usa hasta 200 caracteres."),
  email: z.string().trim().toLowerCase().email("Revisa tu correo: debe verse como nombre@correo.com."),
  password: z.string().min(8, "La contraseña necesita al menos 8 caracteres."),
  businessType: z.enum(BUSINESS_TYPES, {
    message: "Elige qué tipo de cuenta necesitas.",
  }),
  businessName: z.string().trim().max(200, "El nombre del negocio es demasiado largo: usa hasta 200 caracteres.").optional(),
});

/**
 * Owner signup. Customers never reach this — they have no accounts at all
 * and see their data through a portal link instead.
 *
 * Creates the user, then the organization the user acts for. The org starts
 * at accessStatus 'pending': the account exists and can log in, but every
 * gated surface refuses until an operator approves it.
 */
export async function signUp(formData: FormData) {
  const parsed = SignUpSchema.safeParse({
    name: formData.get("name"),
    email: formData.get("email"),
    password: formData.get("password"),
    businessType: formData.get("businessType"),
    businessName: formData.get("businessName") || undefined,
  });

  if (!parsed.success) {
    const first = parsed.error.issues[0]?.message ?? "Revisa los datos del formulario e inténtalo de nuevo.";
    redirect(`/signup?error=${encodeURIComponent(first)}`);
  }

  const { name, email, password, businessType, businessName } = parsed.data;

  try {
    await auth.api.signUpEmail({ body: { name, email, password } });
  } catch (e) {
    if (e instanceof APIError) {
      // Better-Auth's own codes, mapped to Spanish. Anything unrecognised is
      // logged rather than swallowed into a misleading "email taken".
      const code = (e.body as { code?: string } | undefined)?.code;
      const messages: Record<string, string> = {
        USER_ALREADY_EXISTS: "Ese correo ya tiene una cuenta. Inicia sesión o usa otro correo.",
        PASSWORD_TOO_SHORT: "La contraseña necesita al menos 8 caracteres.",
        PASSWORD_TOO_LONG: "La contraseña es demasiado larga. Usa una más corta.",
        INVALID_EMAIL: "Revisa tu correo: debe verse como nombre@correo.com.",
      };
      const message =
        (code && messages[code]) ??
        "No pudimos crear tu cuenta. Vuelve a intentarlo en un momento.";
      if (code && !messages[code]) {
        console.error("[signUp] unmapped Better-Auth code:", code, e.message);
      }
      redirect(`/signup?error=${encodeURIComponent(message)}`);
    }
    throw e;
  }

  // Better-Auth has created the user row; look it up to get its id. The
  // neon-http driver has no interactive transactions (see lib/db/index.ts),
  // so the org write below is a separate statement rather than part of the
  // signup transaction.
  const rows = await db
    .select({ id: userTable.id })
    .from(userTable)
    .where(eq(userTable.email, email))
    .limit(1);
  const created = rows[0];

  if (!created) {
    console.error("[signUp] user row missing immediately after signUpEmail", { email });
    redirect(
      `/signup?error=${encodeURIComponent("No pudimos crear tu cuenta. Vuelve a intentarlo en un momento.")}`
    );
  }

  const type = businessType as BusinessType;
  const orgId = created.id;

  await db.batch([
    db.insert(organization).values({
      id: orgId,
      name: businessName?.trim() || name,
      businessType: type,
      enabledModules: DEFAULT_MODULES[type],
      accessStatus: "pending",
    }),
    db
      .update(userTable)
      .set({ organizationId: orgId, updatedAt: new Date() })
      .where(eq(userTable.id, orgId)),
  ]);

  await recordAudit({
    orgId,
    actorType: "system",
    actorId: created.id,
    action: "organization.created",
    entityType: "organization",
    entityId: orgId,
    next: { businessType: type, accessStatus: "pending" },
  });

  redirect("/pendiente");
}

export async function signOut() {
  const hdrs = await headers();
  await auth.api.signOut({ headers: hdrs });
  redirect("/login");
}
