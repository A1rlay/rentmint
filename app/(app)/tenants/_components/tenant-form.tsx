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
import { formatMXN, parsePesosToCentavos, todayMX } from "@/lib/dates";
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
  /** Payments a new amount can start from, in order. Empty on create. */
  rentStarts?: { dueDate: string; label: string }[];
  /** The start that is preselected when the form opens. */
  defaultRentStart?: string | null;
};

const FIELD = "rm-input";

/** Anchor presets for quincenal. "Último" is 31, which clamps to month end. */
const ANCHOR_PRESETS = [
  { a: 1, b: 16, label: "Los días 1 y 16" },
  { a: 15, b: 31, label: "Los días 15 y último" },
] as const;

export default function TenantForm({
  action,
  defaultValues,
  copy,
  groups = [],
  rentStarts = [],
  defaultRentStart = null,
}: Props) {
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
  const [rentFrom, setRentFrom] = useState(defaultRentStart ?? "");

  const anchors = ANCHOR_PRESETS[anchorPreset];

  /**
   * The amount typed on an existing customer, when it is a real change. Null
   * on create, on bad text, and when the amount is unchanged: then no payment
   * is repriced and no "desde qué pago" question is asked.
   */
  let newAmount: number | null = null;
  if (defaultValues) {
    try {
      const typed = parsePesosToCentavos(amount);
      if (typed > 0 && typed !== defaultValues.rentAmountCentavos) newAmount = typed;
    } catch {
      newAmount = null;
    }
  }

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
    <form action={formAction} className="grid gap-4">
      {state?.error && (
        <div className="rm-error" role="alert">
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
        <div className="sm:col-span-2 rm-field">
          <label htmlFor="name">Nombre completo</label>
          <input id="name" name="name" type="text" required
            defaultValue={defaultValues?.name} className={FIELD} placeholder="María García" />
        </div>

        <div className="rm-field">
          <label htmlFor="phone">Teléfono / WhatsApp</label>
          <input id="phone" name="phone" type="tel" required
            aria-describedby="phone-hint"
            defaultValue={defaultValues?.phone ?? ""} className={FIELD} placeholder="55 1234 5678" />
          <p id="phone-hint" className="rm-small rm-muted">
            A este número se abren los recordatorios de pago por WhatsApp.
          </p>
        </div>

        {/* What they are paying for: an address, a vehicle, or a lot. */}
        <div className="rm-field">
          <label htmlFor="address">
            {copy.intake.subjectLabel}
            {!copy.intake.subjectRequired && (
              <span className="rm-muted font-normal"> (opcional)</span>
            )}
          </label>
          <input id="address" name="address" type="text"
            required={copy.intake.subjectRequired}
            defaultValue={defaultValues?.address ?? ""} className={FIELD}
            placeholder={copy.intake.subjectPlaceholder} />
        </div>

        {groups.length > 0 && (
          <div className="sm:col-span-2 rm-field">
            <label htmlFor="groupId">
              Grupo <span className="rm-muted font-normal">(opcional)</span>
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
            <select id="groupId" name="groupId" className="rm-input rm-select"
              value={groupId} onChange={(e) => setGroupId(e.target.value)}
              aria-describedby="groupId-hint">
              <option value="">Sin grupo</option>
              {groups.map((g) => (
                <option key={g.id} value={g.id}>{g.name}</option>
              ))}
            </select>
            <p id="groupId-hint" className="rm-small rm-muted">
              Verá en su portal los avisos que publiques para ese grupo. Puede estar en un solo
              grupo a la vez; si eliges otro, deja de ver los del anterior.
            </p>
          </div>
        )}

        {copy.intake.asksTitleStatus && (
          <div className="sm:col-span-2 rm-field">
            <label htmlFor="titleStatus">Estatus de escrituración</label>
            <input id="titleStatus" name="titleStatus" type="text" className={FIELD}
              placeholder="Escriturado, en trámite, contrato privado…" />
          </div>
        )}
      </div>

      {/* ── The plan ───────────────────────────────────────────────────── */}
      <fieldset className="grid gap-4 border-t border-card-border pt-5">
        <legend className="sr-only">Plan de pagos</legend>

        {/* Frequency. Locked to monthly for rentals unless asked for. */}
        {showFrequency ? (
          <div className="rm-field">
            <label htmlFor="frequency">¿Cada cuándo paga?</label>
            <select id="frequency" name="frequency" className="rm-input rm-select"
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
            <p className="text-sm rm-muted">
              Cobro mensual.{" "}
              <button type="button" onClick={() => setShowFrequency(true)}
                className="rm-link">
                Cambiar frecuencia
              </button>
            </p>
          </>
        )}

        {/* Quincenal is 24 payments on two calendar days — never every 14. */}
        {frequency === "QUINCENAL" && (
          <div className="grid gap-2">
            <span className="rm-legend">¿Qué días del mes?</span>
            <div className="grid gap-1.5">
              {ANCHOR_PRESETS.map((p, i) => (
                <label key={p.label} className="flex items-center gap-2 text-sm">
                  <input type="radio" name="anchorPreset" checked={anchorPreset === i}
                    onChange={() => setAnchorPreset(i)} />
                  <span>{p.label}</span>
                </label>
              ))}
            </div>
            <input type="hidden" name="anchorDayA" value={anchors.a} />
            <input type="hidden" name="anchorDayB" value={anchors.b} />
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="rm-field">
            <label htmlFor="amountPesos">
              {copy.intake.paymentAmountLabel} (MXN)
            </label>
            <input id="amountPesos" name="amountPesos" type="text" inputMode="decimal" required
              aria-describedby="amountPesos-hint"
              value={amount} onChange={(e) => setAmount(e.target.value)}
              className={FIELD} placeholder="5000.00" />
            <p id="amountPesos-hint" className="rm-small rm-muted">
              Solo números, sin comas ni signo de pesos.
            </p>
          </div>

          <div className="rm-field">
            <label htmlFor="firstDueDate">
              {copy.intake.firstDueDateLabel}
            </label>
            <input id="firstDueDate" name="firstDueDate" type="date" required
              value={firstDue} onChange={(e) => setFirstDue(e.target.value)} className={FIELD} />
          </div>

          {kind !== "renta" && (
            <div className="rm-field">
              <label htmlFor="paymentCount">
                Número de pagos
                {kind === "libre" && (
                  <span className="rm-muted font-normal"> (opcional)</span>
                )}
              </label>
              <input id="paymentCount" name="paymentCount" type="number" min="1" max="600"
                required={isFinancing}
                value={count} onChange={(e) => setCount(e.target.value)}
                className={FIELD} placeholder="36" />
              {kind === "libre" && (
                <p className="rm-small rm-muted">
                  Déjalo vacío si el cobro no tiene fin.
                </p>
              )}
            </div>
          )}

          {isFinancing && (
            <div className="rm-field">
              <label htmlFor="assetValuePesos">
                Precio total{" "}
                <span className="rm-muted font-normal">(opcional)</span>
              </label>
              <input id="assetValuePesos" name="assetValuePesos" type="text" inputMode="decimal"
                value={assetValue} onChange={(e) => setAssetValue(e.target.value)}
                className={FIELD} placeholder="185000.00" />
            </div>
          )}

          {isFinancing && (
            <div className="rm-field">
              <label htmlFor="downPaymentPesos">
                Enganche <span className="rm-muted font-normal">(opcional)</span>
              </label>
              <input id="downPaymentPesos" name="downPaymentPesos" type="text" inputMode="decimal"
                value={downPayment} onChange={(e) => setDownPayment(e.target.value)}
                className={FIELD} placeholder="20000.00" />
            </div>
          )}
        </div>

        {newAmount !== null && rentStarts.length > 0 && (
          <div className="rm-field">
            <label htmlFor="rentFrom">¿Desde qué pago aplica el nuevo monto?</label>
            <select id="rentFrom" name="rentFrom" className="rm-input rm-select"
              value={rentFrom} onChange={(e) => setRentFrom(e.target.value)}
              aria-describedby="rentFrom-hint">
              {rentStarts.map((s) => (
                <option key={s.dueDate} value={s.dueDate}>{s.label}</option>
              ))}
            </select>
            <p id="rentFrom-hint" className="rm-small rm-muted" role="status">
              Ese pago y los siguientes serán de {formatMXN(newAmount)}. Los anteriores se quedan como están.
            </p>
          </div>
        )}

        {/* Only on create, and only when the first payment is already past: the
            server then writes the past as settled. Not rendered at all otherwise,
            so nothing is sent. */}
        {!defaultValues && firstDue !== "" && firstDue < todayMX() && (
          <div className="grid gap-1">
            <label className="flex items-center gap-2 text-sm text-foreground">
              <input type="checkbox" name="openingSettled" defaultChecked className="h-4 w-4" />
              Los pagos anteriores a hoy ya están pagados
            </label>
            <p className="rm-small rm-muted">
              Empiezas sin deudas viejas. Quítalo si te debe alguno.
            </p>
          </div>
        )}

        {/* The moment of value: the operator watches their real plan appear.
            Not for an existing customer: their plan is on their page, and this
            preview would show past months at the new amount. */}
        {!defaultValues && <SchedulePreview state={preview} />}
      </fieldset>

      {/* ── Collection options, collapsed ──────────────────────────────── */}
      <details className="border-t border-card-border pt-4">
        <summary className="rm-btn rm-btn--line">
          Opciones de cobro
        </summary>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mt-4">
          <div className="rm-field">
            <label htmlFor="lateFeePercent">Recargo por mora (%)</label>
            <input id="lateFeePercent" name="lateFeePercent" type="number" step="0.01" min="0" max="100"
              defaultValue={defaultValues ? String(defaultValues.lateFeePercent) : "0"}
              className={FIELD} placeholder="5" />
          </div>
          <div className="rm-field">
            <label htmlFor="lateFeeGraceDays">Días de gracia antes del recargo</label>
            <input id="lateFeeGraceDays" name="lateFeeGraceDays" type="number" min="0" max="31"
              defaultValue={defaultValues?.lateFeeGraceDays ?? 0} className={FIELD} placeholder="0" />
          </div>
          {isFinancing && (
            <div className="sm:col-span-2 rm-field">
              <label htmlFor="annualRatePercent">
                Tasa anual pactada (%){" "}
                <span className="rm-muted font-normal">(opcional)</span>
              </label>
              <input id="annualRatePercent" name="annualRatePercent" type="number" step="0.01" min="0"
                className={FIELD} placeholder="24" />
              <p className="rm-small rm-muted">
                Solo se muestra en el contrato. No cambia los montos del plan.
              </p>
            </div>
          )}
        </div>
      </details>

      <button type="submit" disabled={pending} className="rm-btn rm-btn--primary justify-self-start">
        {pending ? "Guardando…" : defaultValues ? "Guardar cambios" : `Guardar ${copy.customer}`}
      </button>
    </form>
  );
}

/** One year past a YYYY-MM-DD date, for previewing a perpetual cadence. */
function addYear(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  return `${y + 1}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}
