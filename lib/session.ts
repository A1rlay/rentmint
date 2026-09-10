import { headers } from "next/headers";
import { eq } from "drizzle-orm";
import { auth } from "@/lib/auth";
import { db, user as userTable, organization } from "@/lib/db";
import type { Organization } from "@/lib/db";
import { redirect } from "next/navigation";

export type AuthSession = {
  user: { id: string; name: string; email: string; image?: string | null };
  session: { id: string; expiresAt: Date };
};

/**
 * Brand carried only by a session that has been checked against the access
 * gate. It cannot be constructed anywhere but `requireApprovedSession()` /
 * `getApprovedSession()` below, because `approved` is a module-private
 * unique symbol. Anything that demands an `ApprovedSession` therefore
 * cannot be called with an unchecked one — "I forgot the gate" is a type
 * error rather than a code-review catch.
 */
declare const approved: unique symbol;

export type ApprovedSession = AuthSession & {
  readonly [approved]: true;
  /** The scoping root for every application query. */
  orgId: string;
  org: Organization;
  isOperator: boolean;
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

export type AccessCheck =
  | { ok: true; session: ApprovedSession }
  | { ok: false; reason: "unauthenticated" }
  | { ok: false; reason: "no-organization" }
  | { ok: false; reason: "blocked"; org: Organization };

/**
 * Resolves the session AND its organization's access status.
 *
 * The status is read from the database on every call rather than baked into
 * the session cookie. Sessions last 14 days (lib/auth.ts), so a cached flag
 * would let a suspended account keep working for a fortnight. Better-Auth's
 * cookie cache is off by default, so `getSession` is already hitting the
 * database — this adds one indexed lookup, not a round trip that wasn't
 * happening.
 */
export async function checkAccess(): Promise<AccessCheck> {
  const s = await getSession();
  if (!s) return { ok: false, reason: "unauthenticated" };

  const rows = await db
    .select({
      organizationId: userTable.organizationId,
      isOperator: userTable.isOperator,
      org: organization,
    })
    .from(userTable)
    .leftJoin(organization, eq(userTable.organizationId, organization.id))
    .where(eq(userTable.id, s.user.id))
    .limit(1);

  const row = rows[0];
  if (!row?.organizationId || !row.org) return { ok: false, reason: "no-organization" };
  if (row.org.accessStatus !== "approved")
    return { ok: false, reason: "blocked", org: row.org };

  return {
    ok: true,
    session: {
      ...s,
      orgId: row.org.id,
      org: row.org,
      isOperator: row.isOperator,
    } as ApprovedSession,
  };
}

/**
 * The gate. Every authenticated surface goes through this — pages, server
 * actions, and route handlers alike. A layout check alone is not enough:
 * server actions are independently addressable endpoints and no layout runs
 * before them.
 */
export async function requireApprovedSession(): Promise<ApprovedSession> {
  const result = await checkAccess();
  if (result.ok) return result.session;
  if (result.reason === "unauthenticated") redirect("/login");
  redirect("/pendiente");
}

/**
 * Non-redirecting variant for route handlers. `redirect()` inside a route
 * handler serves a 307 to whatever called it, which for a `fetch()` is a
 * confusing success rather than a refusal — these callers want to send
 * their own 401/403.
 */
export async function getApprovedSession(): Promise<ApprovedSession | null> {
  const result = await checkAccess();
  return result.ok ? result.session : null;
}

/** Guards the operator-only admin surface. */
export async function requireOperator(): Promise<ApprovedSession> {
  const session = await requireApprovedSession();
  if (!session.isOperator) redirect("/dashboard");
  return session;
}
