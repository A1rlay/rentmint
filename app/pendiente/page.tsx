import { redirect } from "next/navigation";
import { checkAccess } from "@/lib/session";
import { signOut } from "@/app/(auth)/actions";
import Logo from "@/app/_components/logo";
import { copyFor } from "@/lib/verticals";

export const metadata = { title: "Cuenta en revisión · RentMind" };

/**
 * What an owner sees before an operator has approved their account.
 *
 * Deliberately outside the (app) route group: that group's layout enforces
 * the gate, so putting this page inside it would redirect to itself.
 */
export default async function PendingPage() {
  const access = await checkAccess();

  if (access.ok) redirect("/dashboard");
  if (access.reason === "unauthenticated") redirect("/login");

  const status =
    access.reason === "blocked" ? access.org.accessStatus : "pending";
  const note = access.reason === "blocked" ? access.org.accessNote : null;

  // The words for the people who pay follow the business type chosen at
  // signup, as everywhere else; before there is an organization, "clientes".
  const vocabulary = copyFor(access.reason === "blocked" ? access.org.businessType : "OTHER");

  const copy = {
    pending: {
      title: "Tu cuenta está en revisión",
      body: "Tu registro quedó guardado; no necesitas hacer nada más. Revisamos cada cuenta a mano antes de activarla y normalmente toma unas horas en horario hábil. Vuelve a entrar con tu correo y contraseña para ver si ya está lista.",
      tone: "alert-warning",
    },
    rejected: {
      title: "No pudimos activar tu cuenta",
      body: "Revisamos tu solicitud y no pudimos activarla por ahora. Si abajo hay una nota, ahí está el motivo. Si crees que es un error, escríbenos y lo revisamos.",
      tone: "alert-error",
    },
    suspended: {
      title: "Tu cuenta está suspendida",
      body: `El acceso a tu panel está pausado y no se borró nada. Tus ${vocabulary.customerPlural} siguen viendo sus pagos en su portal con normalidad. Si abajo hay una nota, ahí está el motivo.`,
      tone: "alert-error",
    },
    approved: {
      title: "Tu cuenta está lista",
      body: "Ya puedes entrar a tu panel.",
      tone: "alert-warning",
    },
  }[status] ?? {
    title: "Tu cuenta está en revisión",
    body: "Revisamos cada cuenta a mano antes de activarla.",
    tone: "alert-warning",
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-muted px-4 py-10">
      <div className="rm-panel rm-panel--pad grid w-full max-w-md gap-6">
        <div className="flex justify-center">
          <Logo className="h-12 w-auto" />
        </div>

        <div className={`rounded-lg border ${copy.tone} px-4 py-3 space-y-1`}>
          <h1 className="text-base font-semibold">{copy.title}</h1>
          <p className="text-sm">{copy.body}</p>
        </div>

        {note && (
          <div className="grid gap-1">
            <p className="rm-small rm-muted">Nota de quien revisó tu cuenta</p>
            <p className="text-sm text-foreground">{note}</p>
          </div>
        )}

        {status === "pending" && (
          <div className="space-y-3">
            <p className="text-sm font-medium text-foreground">
              Mientras tanto, ve juntando esto:
            </p>
            <ul className="space-y-2 text-sm rm-muted">
              <li className="flex gap-2">
                <span aria-hidden="true">·</span>
                <span>La lista de tus {vocabulary.customerPlural} actuales, con su teléfono.</span>
              </li>
              <li className="flex gap-2">
                <span aria-hidden="true">·</span>
                <span>Cuánto paga cada uno y cada cuándo.</span>
              </li>
              <li className="flex gap-2">
                <span aria-hidden="true">·</span>
                <span>Desde qué fecha te paga cada uno y cuántos pagos lleva.</span>
              </li>
            </ul>
            <p className="rm-small rm-muted">
              Con eso puedes registrarlos a todos el primer día.
            </p>
          </div>
        )}

        <div className="border-t border-card-border pt-4 grid gap-3">
          <p className="rm-small rm-muted text-center">
            ¿Dudas o prisa? Escríbenos y le damos seguimiento.
          </p>
          <form action={signOut}>
            <button type="submit" className="rm-btn rm-btn--line rm-btn--block">
              Cerrar sesión
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
