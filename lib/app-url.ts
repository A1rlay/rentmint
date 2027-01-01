import "server-only";
import { headers } from "next/headers";

/**
 * The origin the customer-facing links are built on: the same derivation as
 * getWhatsAppReminderUrl in app/(app)/tenants/actions.ts.
 */
export async function appUrl(): Promise<string> {
  const hdrs = await headers();
  const host = hdrs.get("x-forwarded-host") ?? hdrs.get("host") ?? "";
  const proto = hdrs.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return process.env.NEXT_PUBLIC_APP_URL ?? `${proto}://${host}`;
}
