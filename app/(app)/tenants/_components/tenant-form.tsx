"use client";

import { useActionState, useMemo, useState } from "react";
import type { Tenant } from "@/lib/db";
import type { VerticalCopy } from "@/lib/verticals";
import {
  FREQUENCIES,
  FREQUENCY_LABEL,
  buildSchedule,
  type Frequency,
} from "@/lib/schedule";
import { parsePesosToCentavos, todayMX } from "@/lib/dates";
import TenantPhotoInput from "./tenant-photo-input";
import SchedulePreview, { type SchedulePreviewState } from "./schedule-preview";

type Props = {
  action: (prev: unknown, formData: FormData) => Promise<{ error?: string }>;
  defaultValues?: Tenant;
  /** Vertical vocabulary, resolved on the server and passed down — this is a
   *  client component and cannot read the session itself. */
  copy: VerticalCopy;
  /**
   * The owner's live groups. When there are none the "Grupo" field is not
   * rendered at all — and a form without the field leaves the customer's
   * group untouched on save (contract §4).
   */
  groups?: { id: string; name: string }[];
};

const FIELD =
  "w-full rounded-lg border border-card-border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary";
const LABEL = "text-sm font-medium text-foreground";

/** Anchor presets for quincenal. "Último" is 31, which clamps to month end. */
const ANCHOR_PRESETS = [
  { a: 1, b: 16, label: "Los días 1 y 16" },
  { a: 15, b: 31, label: "Los días 15 y último" },
] as const;

export default function TenantForm({ action, defaultValues, copy, groups = [] }: Props) {
  const [state, formAction, pending] = useActionState(action, {});
  // Controlled, so a refused save does not snap the choice back. A group id
  // that is not among the options (its group was archived) reads as "none".
  const [groupId, setGroupId] = useState(
    defaultValues?.groupId && groups.some((g) => g.id === defaultValues.groupId)
      ? defaultValues.groupId
      : ""
  );
  const kind = copy.intake.kind;
  const isFinancing = kind === "financiamiento";

  // Rentals never see a frequency selector by default: 99% are monthly, and a
  // required choice the operator has no opinion about is pure friction. It is
  // a default with an escape hatch, not a question.
  const [showFrequency, setShowFrequency] = useState(kind !== "renta");
  const [frequency, setFrequency] = useState<Frequency>(
    (defaultValues?.frequency as Frequency) ?? "MENSUAL"
  );
  const [anchorPreset, setAnchorPreset] = useState(1);
  const [amount, setAmount] = useState(
    defaultValues ? (defaultValues.rentAmountCentavos / 100).toFixed(2) : ""
  );
  const [count, setCount] = useState(
    defaultValues?.paymentCount ? String(defaultValues.paymentCount) : ""
  );
  const [firstDue, setFirstDue] = useState(
    defaultValues?.firstDueDate ?? defaultValues?.rentSince ?? ""
  );
  const [downPayment, setDownPayment] = useState("");
  const [assetValue, setAssetValue] = useState("");

  const anchors = ANCHOR_PRESETS[anchorPreset];

  /**
   * The live preview. `buildSchedule` is a pure function over integers and
   * dates with no server dependency, so calling it here is safe — and the
   * server recomputes it on submit as the authority. What is on screen is
   * never what gets stored.
   */
  const preview: SchedulePreviewState = useMemo(() => {
    if (!amount.trim()) return { status: "incompleto", falta: "el monto del pago" };
    if (!firstDue) return { status: "incompleto", falta: copy.intake.firstDueDateLabel.toLowerCase() };

    let amountCentavos: number;
    try {
      amountCentavos = parsePesosToCentavos(amount);
    } catch {
      return { status: "error", mensaje: "El monto no es una cantidad válida." };
    }
    if (amountCentavos <= 0) {
      return { status: "error", mensaje: "El monto debe ser mayor a cero." };
    }

    // Financing needs a term; rentals are perpetual and preview a year ahead.
    const n = count.trim() ? Number(count) : null;
    if (isFinancing && (n === null || !Number.isInteger(n) || n < 1)) {
      return { status: "incompleto", falta: "el número de pagos" };
    }

    let downCentavos = 0;
    if (downPayment.trim()) {
      try {
        downCentavos = parsePesosToCentavos(downPayment);
      } catch {
        return { status: "error", mensaje: "El enganche no es una cantidad válida." };
      }
    }

    try {
      const installments = buildSchedule({
        frequency,
        anchorDayA: frequency === "QUINCENAL" ? anchors.a : undefined,
        anchorDayB: frequency === "QUINCENAL" ? anchors.b : undefined,
        count: n,
        amountCentavos,
        firstDueDate: firstDue,
        // A perpetual plan has no end; preview one year so the operator can
        // see the cadence without implying a term that does not exist.
        through: n === null ? addYear(firstDue) : undefined,
      });
      let assetCentavos = 0;
      if (assetValue.trim()) {
        try {
          assetCentavos = parsePesosToCentavos(assetValue);
        } catch {
          return { status: "error", mensaje: "El precio no es una cantidad válida." };
        }
      }
      return {
        status: "listo",
        installments,
        frequency,
        count: n,
        downPaymentCentavos: downCentavos,
        assetValueCentavos: assetCentavos,
      };
    } catch (e) {
      return {
        status: "error",
        mensaje: e instanceof Error ? e.message : "No se pudo armar el plan.",
      };
    }
  }, [amount, firstDue, count, frequency, anchors, isFinancing, downPayment, assetValue, copy]);

  return (
    <form action={formAction} className="space-y-6">
      {state?.error && (
        <div className="rounded-lg border alert-error px-4 py-3 text-sm" role="alert">
          {state.error}
        </div>
      )}

      <TenantPhotoInput
        label={`Foto del ${copy.customer}`}
        currentPhotoUrl={
          defaultValues?.photoDocumentId
            ? `/api/documents/${defaultValues.photoDocumentId}`
            : null
        }
      />

      {/* ── Who ────────────────────────────────────────────────────────── */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="sm:col-span-2 space-y-1">
          <label htmlFor="name" className={LABEL}>Nombre completo</label>
          <input id="name" name="name" type="text" required
            defaultValue={defaultValues?.name} className={FIELD} placeholder="María García" />
        </div>

        <div className="space-y-1">
          <label htmlFor="phone" className={LABEL}>Teléfono / WhatsApp</label>
          <input id="phone" name="phone" type="tel" required
            aria-describedby="phone-hint"
            defaultValue={defaultValues?.phone ?? ""} className={FIELD} placeholder="55 1234 5678" />
          <p id="phone-hint" className="text-xs text-muted-foreground">
            A este número se abren los recordatorios de pago por WhatsApp.
          </p>
        </div>

        {/* What they are paying for: an address, a vehicle, or a lot. */}
        <div className="space-y-1">
          <label htmlFor="address" className={LABEL}>
            {copy.intake.subjectLabel}
            {!copy.intake.subjectRequired && (
              <span className="text-muted-foreground font-normal"> (opcional)</span>
            )}
          </label>
          <input id="address" name="address" type="text"
            required={copy.intake.subjectRequired}
            defaultValue={defaultValues?.address ?? ""} className={FIELD}
            placeholder={copy.intake.subjectPlaceholder} />
        </div>

        {groups.length > 0 && (
          <div className="sm:col-span-2 space-y-1">
            <label htmlFor="groupId" className={LABEL}>
              Grupo <span className="text-muted-foreground font-normal">(opcional)</span>
            </label>
            {/* The value this selector was RENDERED with. The server changes the
                group only when the submitted value differs from it, so saving a
                form opened before the customer was moved elsewhere does not move
                them back. Derived from props, never from state: it must not
                follow the selector. */}
            <input
              type="hidden"
              name="groupIdRendered"
              value={
                defaultValues?.groupId && groups.some((g) => g.id === defaultValues.groupId)
                  ? defaultValues.groupId
                  : ""
              }
            />
            <select id="groupId" name="groupId" className={FIELD}
              value={groupId} onChange={(e) => setGroupId(e.target.value)}
              aria-describedby="groupId-hint">
              <option value="">Sin grupo</option>
              {groups.map((g) => (
                <option key={g.id} value={g.id}>{g.name}</option>
              ))}
            </select>
            <p id="groupId-hint" className="text-xs text-muted-foreground">
              Verá en su portal los avisos que publiques para ese grupo. Puede estar en un solo
              grupo a la vez; si eliges otro, deja de ver los del anterior.
            </p>
          </div>
        )}

        {copy.intake.asksTitleStatus && (
          <div className="sm:col-span-2 space-y-1">
            <label htmlFor="titleStatus" className={LABEL}>Estatus de escrituración</label>
            <input id="titleStatus" name="titleStatus" type="text" className={FIELD}
              placeholder="Escriturado, en trámite, contrato privado…" />
          </div>
        )}
      </div>

      {/* ── The plan ───────────────────────────────────────────────────── */}
      <fieldset className="space-y-4 border-t border-card-border pt-5">
        <legend className="sr-only">Plan de pagos</legend>

        {/* Frequency. Locked to monthly for rentals unless asked for. */}
        {showFrequency ? (
          <div className="space-y-1">
            <label htmlFor="frequency" className={LABEL}>¿Cada cuándo paga?</label>
            <select id="frequency" name="frequency" className={FIELD}
              value={frequency}
              onChange={(e) => setFrequency(e.target.value as Frequency)}>
              {FREQUENCIES.map((f) => (
                <option key={f} value={f}>
                  {FREQUENCY_LABEL[f].label} — {FREQUENCY_LABEL[f].hint}
                </option>
              ))}
            </select>
          </div>
        ) : (
          <>
            <input type="hidden" name="frequency" value="MENSUAL" />
            <p className="text-sm text-muted-foreground">
              Cobro mensual.{" "}
              <button type="button" onClick={() => setShowFrequency(true)}
                className="text-primary font-medium hover:underline">
                Cambiar frecuencia
              </button>
            </p>
          </>
        )}

        {/* Quincenal is 24 payments on two calendar days — never every 14. */}
        {frequency === "QUINCENAL" && (
          <div className="space-y-2">
            <span className={LABEL}>¿Qué días del mes?</span>
            <div className="space-y-1.5">
              {ANCHOR_PRESETS.map((p, i) => (
                <label key={p.label} className="flex items-center gap-2 text-sm">
                  <input type="radio" name="anchorPreset" checked={anchorPreset === i}
                    onChange={() => setAnchorPreset(i)} className="accent-[var(--primary)]" />
                  <span>{p.label}</span>
                </label>
              ))}
            </div>
            <input type="hidden" name="anchorDayA" value={anchors.a} />
            <input type="hidden" name="anchorDayB" value={anchors.b} />
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1">
            <label htmlFor="amountPesos" className={LABEL}>
              {copy.intake.paymentAmountLabel} (MXN)
            </label>
            <input id="amountPesos" name="amountPesos" type="text" inputMode="decimal" required
              aria-describedby="amountPesos-hint"
              value={amount} onChange={(e) => setAmount(e.target.value)}
              className={FIELD} placeholder="5000.00" />
            <p id="amountPesos-hint" className="text-xs text-muted-foreground">
              Solo números, sin comas ni signo de pesos.
            </p>
          </div>

          <div className="space-y-1">
            <label htmlFor="firstDueDate" className={LABEL}>
              {copy.intake.firstDueDateLabel}
            </label>
            <input id="firstDueDate" name="firstDueDate" type="date" required
              value={firstDue} onChange={(e) => setFirstDue(e.target.value)} className={FIELD} />
          </div>

          {kind !== "renta" && (
            <div className="space-y-1">
              <label htmlFor="paymentCount" className={LABEL}>
                Número de pagos
                {kind === "libre" && (
                  <span className="text-muted-foreground font-normal"> (opcional)</span>
                )}
              </label>
              <input id="paymentCount" name="paymentCount" type="number" min="1" max="600"
                required={isFinancing}
                value={count} onChange={(e) => setCount(e.target.value)}
                className={FIELD} placeholder="36" />
              {kind === "libre" && (
                <p className="text-xs text-muted-foreground">
                  Déjalo vacío si el cobro no tiene fin.
                </p>
              )}
            </div>
          )}

          {isFinancing && (
            <div className="space-y-1">
              <label htmlFor="assetValuePesos" className={LABEL}>
                Precio total{" "}
                <span className="text-muted-foreground font-normal">(opcional)</span>
              </label>
              <input id="assetValuePesos" name="assetValuePesos" type="text" inputMode="decimal"
                value={assetValue} onChange={(e) => setAssetValue(e.target.value)}
                className={FIELD} placeholder="185000.00" />
            </div>
          )}

          {isFinancing && (
            <div className="space-y-1">
              <label htmlFor="downPaymentPesos" className={LABEL}>
                Enganche <span className="text-muted-foreground font-normal">(opcional)</span>
              </label>
              <input id="downPaymentPesos" name="downPaymentPesos" type="text" inputMode="decimal"
                value={downPayment} onChange={(e) => setDownPayment(e.target.value)}
                className={FIELD} placeholder="20000.00" />
            </div>
          )}
        </div>

        {/* Only on create, and only when the first payment is already past: the
            server then writes the past as settled. Not rendered at all otherwise,
            so nothing is sent. */}
        {!defaultValues && firstDue !== "" && firstDue < todayMX() && (
          <div className="space-y-1">
            <label className="flex items-center gap-2 text-sm text-foreground">
              <input type="checkbox" name="openingSettled" defaultChecked className="h-4 w-4" />
              Los pagos anteriores a hoy ya están pagados
            </label>
            <p className="text-xs text-muted-foreground">
              Empiezas sin deudas viejas. Quítalo si te debe alguno.
            </p>
          </div>
        )}

        {/* The moment of value: the operator watches their real plan appear. */}
        <SchedulePreview state={preview} />
      </fieldset>

      {/* ── Collection options, collapsed ──────────────────────────────── */}
      <details className="border-t border-card-border pt-4">
        <summary className="cursor-pointer text-sm font-medium text-foreground">
          Opciones de cobro
        </summary>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mt-4">
          <div className="space-y-1">
            <label htmlFor="lateFeePercent" className={LABEL}>Recargo por mora (%)</label>
            <input id="lateFeePercent" name="lateFeePercent" type="number" step="0.01" min="0" max="100"
              defaultValue={defaultValues ? String(defaultValues.lateFeePercent) : "0"}
              className={FIELD} placeholder="5" />
          </div>
          <div className="space-y-1">
            <label htmlFor="lateFeeGraceDays" className={LABEL}>Días de gracia antes del recargo</label>
            <input id="lateFeeGraceDays" name="lateFeeGraceDays" type="number" min="0" max="31"
              defaultValue={defaultValues?.lateFeeGraceDays ?? 0} className={FIELD} placeholder="0" />
          </div>
          {isFinancing && (
            <div className="sm:col-span-2 space-y-1">
              <label htmlFor="annualRatePercent" className={LABEL}>
                Tasa anual pactada (%){" "}
                <span className="text-muted-foreground font-normal">(opcional)</span>
              </label>
              <input id="annualRatePercent" name="annualRatePercent" type="number" step="0.01" min="0"
                className={FIELD} placeholder="24" />
              <p className="text-xs text-muted-foreground">
                Solo se muestra en el contrato. No cambia los montos del plan.
              </p>
            </div>
          )}
        </div>
      </details>

      <div className="flex items-center gap-3 pt-2">
        <button type="submit" disabled={pending}
          className="rounded-lg bg-primary text-primary-foreground px-5 py-2.5 text-sm font-semibold hover:opacity-90 transition-opacity disabled:opacity-50">
          {pending ? "Guardando…" : defaultValues ? "Guardar cambios" : `Guardar ${copy.customer}`}
        </button>
      </div>
    </form>
  );
}

/** One year past a YYYY-MM-DD date, for previewing a perpetual cadence. */
function addYear(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  return `${y + 1}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}
