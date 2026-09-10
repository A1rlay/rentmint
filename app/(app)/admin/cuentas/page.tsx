import { requireOperator } from "@/lib/session";
import { listAccounts } from "@/lib/admin-dal";
import { formatES } from "@/lib/dates";
import StatusForm from "./_components/status-form";

export const metadata = { title: "Cuentas · RentMind" };

const STATUS_LABEL: Record<string, { text: string; badge: string }> = {
  pending: { text: "En revisión", badge: "badge-warning" },
  approved: { text: "Activa", badge: "badge-paid" },
  rejected: { text: "Rechazada", badge: "badge-overdue" },
  suspended: { text: "Suspendida", badge: "badge-overdue" },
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
    <div className="space-y-6">
      <div>
        <h1 className="app-title text-3xl text-foreground">Cuentas</h1>
        <p className="text-sm text-muted-foreground">
          {pending.length > 0
            ? `${pending.length} ${pending.length === 1 ? "cuenta espera" : "cuentas esperan"} revisión.`
            : "No hay cuentas esperando revisión."}
        </p>
      </div>

      {accounts.length === 0 ? (
        <div className="app-card p-8 text-center">
          <p className="text-sm text-muted-foreground">Todavía no hay cuentas registradas.</p>
        </div>
      ) : (
        <ul className="space-y-3">
          {accounts.map((a) => {
            const status = STATUS_LABEL[a.accessStatus] ?? {
              text: a.accessStatus,
              badge: "badge-pending",
            };
            return (
              <li
                key={a.id}
                className="app-card p-4 sm:p-5 space-y-3"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h2 className="font-semibold text-foreground truncate">{a.name}</h2>
                      <span
                        className={`text-xs px-2 py-0.5 rounded-full border ${status.badge}`}
                      >
                        {status.text}
                      </span>
                    </div>
                    <p className="text-sm text-muted-foreground truncate">
                      {a.ownerEmail ?? "sin correo"}
                    </p>
                    <p className="text-xs text-muted-foreground mt-1">
                      {BUSINESS_LABEL[a.businessType] ?? a.businessType} ·{" "}
                      {a.customerCount}{" "}
                      {a.customerCount === 1 ? "cliente" : "clientes"} · Registrada{" "}
                      {formatES(new Date(a.createdAt), "d MMM yyyy")}
                    </p>
                  </div>
                </div>

                {a.accessNote && (
                  <p className="text-xs text-muted-foreground border-l-2 border-card-border pl-3">
                    {a.accessNote}
                  </p>
                )}

                <StatusForm orgId={a.id} current={a.accessStatus} />
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
