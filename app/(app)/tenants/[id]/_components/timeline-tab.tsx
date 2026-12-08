import { describeAuditEntry } from "@/lib/timeline";
import { IconClock } from "@/app/_components/icons";
import { formatInAppTZ } from "@/lib/dates";
import type { AuditLog } from "@/lib/db";

export default function TimelineTab({ entries }: { entries: AuditLog[] }) {
  if (entries.length === 0) {
    return (
      <div className="text-center py-12 text-muted-foreground">
        <IconClock className="h-8 w-8 mx-auto mb-3" />
        <p className="font-medium text-foreground">Sin actividad registrada todavía</p>
        <p className="text-sm mt-1">
          Aquí queda el registro de cada cambio: pagos, recibos, contrato y enlace del portal.
        </p>
      </div>
    );
  }

  const items = entries.map((entry) => describeAuditEntry(entry));

  return (
    <div className="relative pl-6 space-y-4">
      <div className="absolute left-[9px] top-2 bottom-2 w-px bg-card-border" />
      {items.map((item) => (
        <div key={item.id} className="relative">
          <div className="absolute -left-6 top-0.5 w-5 h-5 rounded-full bg-card border border-card-border flex items-center justify-center text-xs">
            {item.icon}
          </div>
          <div className="app-card p-3">
            <p className="text-sm text-foreground">{item.label}</p>
            <p className="text-xs text-muted-foreground mt-0.5">
              {item.actor} · {formatInAppTZ(item.createdAt, "d MMM yyyy, HH:mm")}
            </p>
          </div>
        </div>
      ))}
    </div>
  );
}
