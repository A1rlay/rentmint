import { unstable_rethrow } from "next/navigation";
import type { ActionResult } from "@/lib/groups";

/**
 * Shown when an action throws (database unreachable, network down). It is the
 * fallback for every group action — publish, rename, archive, pin, delete,
 * add, remove — so it cannot say "guardar". It answers the owner's next
 * question ("do I do it again?"): yes — every group action is safe to repeat
 * (contract §3), and a response lost after the write is the one case where
 * we cannot honestly say "nothing was saved".
 */
export const GENERIC_ACTION_ERROR =
  "No pudimos completar el cambio. Revisa tu conexión e inténtalo de nuevo; si ya se había aplicado, no se duplica.";

/**
 * Runs a server action and always comes back with an `ActionResult`.
 *
 * The group actions RETURN expected failures and THROW unexpected ones. Left
 * alone, a throw inside `useActionState` unmounts the form into the route's
 * error boundary — and takes whatever the owner had typed with it. Turning it
 * into a result keeps the form, and its text, on screen.
 *
 * Next's own control-flow errors are not failures and are passed through: an
 * expired session makes the action redirect to /login, which reaches the
 * client as a rejected promise that the router must receive.
 */
export async function settle<Extra extends object>(
  call: () => Promise<ActionResult<Extra>>
): Promise<ActionResult<Extra>> {
  try {
    const result = await call();
    // A missing result is not a success. Treat it as a failure rather than
    // announcing "guardado" for something we cannot confirm.
    if (!result || typeof result.ok !== "boolean") {
      return { ok: false, error: GENERIC_ACTION_ERROR };
    }
    return result;
  } catch (error) {
    unstable_rethrow(error);
    console.error("[groups] action failed", error);
    return { ok: false, error: GENERIC_ACTION_ERROR };
  }
}
