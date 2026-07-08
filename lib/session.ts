import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { redirect } from "next/navigation";

export type AuthSession = {
  user: { id: string; name: string; email: string; image?: string | null };
  session: { id: string; expiresAt: Date };
};

/** Returns the current session or null if unauthenticated. */
export async function getSession(): Promise<AuthSession | null> {
  const hdrs = await headers();
  const result = await auth.api.getSession({ headers: hdrs });
  if (!result) return null;
  return result as AuthSession;
}

/** Returns the current session or redirects to /login. */
export async function requireSession(): Promise<AuthSession> {
  const s = await getSession();
  if (!s) redirect("/login");
  return s;
}
