import type { AuditLog } from "@/lib/db";
import { formatMXN } from "@/lib/dates";

const MONTH_NAMES_ES = [
  "enero", "febrero", "marzo", "abril", "mayo", "junio",
  "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre",
];

function parseJSON(value: string | null): Record<string, unknown> | null {
  if (!value) return null;
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}

function periodLabel(data: Record<string, unknown> | null): string | null {
  const year = data?.periodYear;
  const month = data?.periodMonth;
  if (typeof year !== "number" || typeof month !== "number") return null;
  return `${MONTH_NAMES_ES[month - 1]} ${year}`;
}

export type TimelineEntry = {
  id: string;
  createdAt: Date;
  icon: string;
  label: string;
  actor: string;
};

const ACTOR_LABELS: Record<string, string> = {
  owner: "Propietario",
  tenant: "Inquilino",
  system: "Sistema",
};

export function describeAuditEntry(entry: AuditLog): TimelineEntry {
  const next = parseJSON(entry.newValue);
  const prev = parseJSON(entry.previousValue);
  const period = periodLabel(next) ?? periodLabel(prev);
  const actor = ACTOR_LABELS[entry.actorType] ?? entry.actorType;

  let icon = "•";
  let label = entry.action;

  switch (entry.action) {
    case "tenant.created":
      icon = "🏠"; label = "Inquilino registrado"; break;
    case "tenant.updated":
      icon = "✏️"; label = "Datos del inquilino actualizados"; break;
    case "tenant.archived":
      icon = "📦"; label = "Inquilino archivado"; break;
    case "tenant.restored":
      icon = "↩️"; label = "Inquilino restaurado"; break;
    case "payment.created":
      icon = "💰"; label = period ? `Pago de ${period} registrado` : "Pago registrado"; break;
    case "payment.updated":
      icon = "💰"; label = period ? `Pago de ${period} actualizado` : "Pago actualizado"; break;
    case "payment.unmarked":
      icon = "↩️"; label = period ? `Pago de ${period} marcado como pendiente` : "Pago marcado como pendiente"; break;
    case "payment.acknowledged":
      icon = "✅"; label = period ? `Inquilino confirmó el pago de ${period} (pendiente de verificación)` : "Inquilino confirmó un pago (pendiente de verificación)"; break;
    case "payment.acknowledgment_verified":
      icon = "🔒"; label = period ? `Propietario verificó la confirmación del pago de ${period}` : "Propietario verificó una confirmación de pago"; break;
    case "payment.acknowledgment_rejected":
      icon = "🚫"; label = period ? `Propietario rechazó la confirmación del pago de ${period}` : "Propietario rechazó una confirmación de pago"; break;
    case "bill.created":
      icon = "🧾"; label = period ? `Recibo de servicio agregado (${period})` : "Recibo de servicio agregado"; break;
    case "bill.updated":
      icon = "🧾"; label = "Recibo de servicio actualizado"; break;
    case "bill.deleted":
      icon = "🗑️"; label = "Recibo de servicio eliminado"; break;
    case "lease.created":
      icon = "📄"; label = "Contrato creado"; break;
    case "lease.updated":
      icon = "📄"; label = "Contrato actualizado"; break;
    case "lease.renewed":
      icon = "🔁"; label = "Contrato renovado"; break;
    case "lease.terminated":
      icon = "⛔"; label = "Contrato terminado"; break;
    case "lease.document_uploaded":
      icon = "📎"; label = "Documento de contrato subido"; break;
    case "lease.document_deleted":
      icon = "🗑️"; label = "Documento de contrato eliminado"; break;
    case "communication.created":
      icon = "💬"; label = "Comunicación registrada"; break;
    case "communication.deleted":
      icon = "🗑️"; label = "Comunicación eliminada"; break;

    // ── Portal link ────────────────────────────────────────────────────────
    case "tenant.inviteCreated":
      icon = "🔗"; label = "Se generó el enlace del cliente"; break;
    case "tenant.inviteRegenerated":
      icon = "🔗"; label = "Se generó un enlace nuevo (el anterior dejó de funcionar)"; break;
    case "tenant.inviteRevoked":
      icon = "🚫"; label = "Se revocó el enlace del cliente"; break;

    // ── Abonos ─────────────────────────────────────────────────────────────
    case "payment.abono": {
      const amount = next?.amountCentavos;
      const settled = next?.settled === true;
      const amountLabel =
        typeof amount === "number" ? ` de ${formatMXN(amount)}` : "";
      icon = settled ? "💰" : "🧾";
      label = settled
        ? `Abono${amountLabel} — pago liquidado`
        : `Abono${amountLabel} registrado`;
      break;
    }

    // ── Groups and announcements ───────────────────────────────────────────
    case "group.created":
      icon = "👥"; label = "Grupo creado"; break;
    case "group.updated":
      icon = "✏️"; label = "Nombre del grupo actualizado"; break;
    case "group.archived":
      icon = "📦"; label = "Grupo archivado"; break;
    case "tenant.group_changed": {
      // The only one of these that lands on a customer's own timeline
      // (entityId is the tenant). `groupName` is the owner's own label for
      // the group, snapshotted at the time, so a later rename or archive
      // does not rewrite history.
      const groupName = next?.groupName;
      const previousName = prev?.groupName;
      icon = "👥";
      if (typeof groupName === "string" && groupName !== "") {
        label = `Agregado al grupo «${groupName}»`;
      } else if (typeof previousName === "string" && previousName !== "") {
        label = `Quitado del grupo «${previousName}»`;
      } else if (next && next.groupId === null) {
        label = "Quitado de su grupo";
      } else {
        label = "Cambio de grupo";
      }
      break;
    }
    case "announcement.created":
      icon = "📣"; label = "Aviso publicado"; break;
    case "announcement.updated": {
      // Pin and unpin are recorded as updates carrying only `pinned`.
      const pinned = next?.pinned;
      const contentChanged = next !== null && ("body" in next || "title" in next);
      icon = "📣";
      if (!contentChanged && pinned === true) label = "Aviso fijado";
      else if (!contentChanged && pinned === false) label = "Aviso desfijado";
      else label = "Aviso editado";
      break;
    }
    case "announcement.deleted":
      icon = "🗑️"; label = "Aviso eliminado"; break;

    // ── Account lifecycle ──────────────────────────────────────────────────
    case "organization.created":
      icon = "🏢"; label = "Cuenta creada"; break;
    case "organization.approved":
      icon = "✅"; label = "Cuenta activada"; break;
    case "organization.rejected":
      icon = "🚫"; label = "Solicitud de cuenta rechazada"; break;
    case "organization.suspended":
      icon = "⛔"; label = "Cuenta suspendida"; break;
    case "organization.pending":
      icon = "⏳"; label = "Cuenta puesta en revisión"; break;
  }

  // A raw action code is a bug, not a label. `entry.action` is a machine
  // identifier like "payment.abono" and must never reach a person; if a new
  // action ships without a case above, degrade to something readable and
  // leave a breadcrumb in the server log rather than printing the code.
  if (label === entry.action) {
    if (process.env.NODE_ENV !== "production") {
      console.warn(`[timeline] no Spanish label for audit action "${entry.action}"`);
    }
    label = "Actividad registrada";
  }

  return { id: entry.id, createdAt: new Date(entry.createdAt), icon, label, actor };
}
