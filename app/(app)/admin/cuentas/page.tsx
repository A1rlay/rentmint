import { requireOperator } from "@/lib/session";
import { listAccounts } from "@/lib/admin-dal";
import { formatES } from "@/lib/dates";
import StatusForm from "./_components/status-form";

export const metadata = { title: "Cuentas · RentMind" };

const STATUS_LABEL: Record<string, { text: string; tone: string }> = {
  pending: { text: "En revisión", tone: "warning" },
  approved: { text: "Activa", tone: "success" },
  rejected: { text: "Rechazada", tone: "danger" },
  suspended: { text: "Suspendida", tone: "danger" },
};

const BUSINESS_LABEL: Record<string, string> = {
  LANDLORD: "Arrendador",
  PROPERTY_MANAGER: "Administrador",
  CAR_DEALER: "Automotriz",
  REAL_ESTATE: "Inmobiliaria",
  OTHER: "Otro",
};

export default async function AccountsPage() {
  await requireOperator();
  const accounts = await listAccounts();
  const pending = accounts.filter((a) => a.accessStatus === "pending");

  return (
    <div className="grid gap-6 max-w-5xl">
      <header className="rm-head">
        <div>
          <h1 className="rm-h1">Cuentas</h1>
          <p className="rm-muted">
            {pending.length > 0
              ? `${pending.length} ${pending.length === 1 ? "cuenta espera" : "cuentas esperan"} revisión.`
              : "No hay cuentas esperando revisión."}
          </p>
        </div>
      </header>

      {accounts.length === 0 ? (
        <div className="rm-panel rm-panel--pad text-center">
          <p className="rm-muted">Todavía no hay cuentas registradas.</p>
        </div>
      ) : (
        <ul className="rm-panel rm-panel--pad">
          {accounts.map((a) => {
            const status = STATUS_LABEL[a.accessStatus] ?? {
              text: a.accessStatus,
              tone: "neutral",
            };
            return (
              <li key={a.id} className="rm-note">
                <div className="grid gap-3">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h2 className="rm-h2 truncate">{a.name}</h2>
                        <span data-tone={status.tone} className="rm-status">
                          {status.text}
                        </span>
                      </div>
                      <p className="rm-muted truncate">{a.ownerEmail ?? "sin correo"}</p>
                      <p className="rm-small rm-muted mt-1">
                        {BUSINESS_LABEL[a.businessType] ?? a.businessType} ·{" "}
                        {a.customerCount}{" "}
                        {a.customerCount === 1 ? "cliente" : "clientes"} · Registrada{" "}
                        {formatES(new Date(a.createdAt), "d MMM yyyy")}
                      </p>
                    </div>
                  </div>

                  {a.accessNote && <p className="rm-small rm-muted">{a.accessNote}</p>}

                  <StatusForm orgId={a.id} current={a.accessStatus} />
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
