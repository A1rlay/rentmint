import { describeAuditEntry } from "@/lib/timeline";
import { formatInAppTZ } from "@/lib/dates";
import type { AuditLog } from "@/lib/db";

export default function TimelineTab({ entries }: { entries: AuditLog[] }) {
  if (entries.length === 0) {
    return (
      <div className="rm-empty">
        <p>Sin actividad registrada todavía</p>
        <p className="rm-small rm-muted">
          Aquí queda el registro de cada cambio: pagos, recibos, contrato y enlace del portal.
        </p>
      </div>
    );
  }

  const items = entries.map((entry) => describeAuditEntry(entry));

  return (
    <div>
      {items.map((item) => (
        <div key={item.id} className="rm-note">
          <div>
            <p>{item.label}</p>
            <span className="rm-small rm-muted">
              {item.actor} · {formatInAppTZ(item.createdAt, "d MMM yyyy, HH:mm")}
            </span>
          </div>
        </div>
      ))}
    </div>
  );
}
