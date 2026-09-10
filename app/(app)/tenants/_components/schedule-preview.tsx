import { formatMXN, formatES, parseISO } from "@/lib/dates";
import type { Frequency, Installment } from "@/lib/schedule";
import {
  FREQUENCY_ADJECTIVE,
  FREQUENCY_ADJECTIVE_ONE,
  installmentLabel,
} from "./plan-view";

/**
 * The schedule preview: what the operator is about to create, in real dates.
 *
 * This component is deliberately dumb. It takes `Installment[]` and renders
 * them; it never calls `buildSchedule`. The generator lives in one place
 * (`lib/schedule.ts`) and the server recomputes on submit as the authority —
 * what is on screen here is a preview and is never stored.
 *
 * The four states are a discriminated union rather than "empty array means
 * nothing yet", because "we could not build your plan" and "you have not
 * finished typing" instruct opposite actions and must never render the same.
 */
export type SchedulePreviewState =
  /** Not enough fields filled in yet. `falta` names the next one. */
  | { status: "incompleto"; falta: string }
  /** The generator refused the inputs. `mensaje` is already in es-MX. */
  | { status: "error"; mensaje: string }
  /** A real schedule. `count: null` means perpetual — no end, no total. */
  | {
      status: "listo";
      installments: Installment[];
      frequency: Frequency;
      count: number | null;
      downPaymentCentavos: number;
      /** Price of the vehicle/lot. 0 when not supplied. */
      assetValueCentavos: number;
    };

/** Rows always shown: the first three and the last one (§1.6). */
const HEAD_ROWS = 3;

/**
 * One typo guard, not a validation suite. `360` typed for `36` is the
 * realistic error; it warns and never blocks, because a 240-payment plan is
 * unusual, not impossible.
 */
function typoWarning(count: number | null, lastDueDate: string | null): string | null {
  if (count !== null && count > 120) {
    return `${count} pagos es un plazo muy largo. Verifica que no sobre un dígito.`;
  }
  if (lastDueDate !== null) {
    const yearsOut = parseISO(lastDueDate).getFullYear() - new Date().getFullYear();
    if (yearsOut > 30) {
      return `El último pago cae en ${parseISO(lastDueDate).getFullYear()}. Verifica la fecha del primer pago.`;
    }
  }
  return null;
}

export default function SchedulePreview({ state }: { state: SchedulePreviewState }) {
  if (state.status === "incompleto") {
    return (
      <Frame>
        <p className="text-sm text-fg-muted">
          Aquí verás el plan completo con fechas reales.
        </p>
        <p className="text-xs text-fg-muted mt-1">Falta: {state.falta}</p>
      </Frame>
    );
  }

  if (state.status === "error") {
    return (
      <Frame tone="danger">
        <p className="text-sm font-medium tone-text">No pudimos calcular el plan</p>
        <p className="text-xs tone-text mt-1">{state.mensaje}</p>
      </Frame>
    );
  }

  const { installments, frequency, count, downPaymentCentavos, assetValueCentavos } =
    state;

  if (installments.length === 0) {
    return (
      <Frame>
        <p className="text-sm text-fg-muted">
          Aquí verás el plan completo con fechas reales.
        </p>
      </Frame>
    );
  }

  const first = installments[0];
  const last = installments[installments.length - 1];
  const perAmount = first.expectedAmountCentavos;
  const perpetual = count === null;

  // Only a fixed plan has a total. A lease has no end date and therefore no
  // "total a pagar" — showing one would be inventing a number.
  const totalCentavos = perpetual ? null : count * perAmount;
  const planTotal =
    totalCentavos === null ? null : totalCentavos + downPaymentCentavos;

  /**
   * What the buyer is actually being lent, and what the credit costs them.
   *
   * `costo` is stated in PESOS, not as a rate: "te cuesta $54,000 de más" is a
   * number a buyer understands and the operator can defend, where an APR is
   * neither. Both are shown only when a price was supplied — deriving them
   * from a missing price would invent figures.
   */
  const financed =
    assetValueCentavos > 0 ? assetValueCentavos - downPaymentCentavos : null;
  const costOfCredit =
    financed !== null && totalCentavos !== null ? totalCentavos - financed : null;

  const head = installments.slice(0, HEAD_ROWS);
  const showsTail = !perpetual && installments.length > HEAD_ROWS + 1;
  const hiddenCount = installments.length - HEAD_ROWS - 1;

  const headline = perpetual
    ? `Pago ${FREQUENCY_ADJECTIVE_ONE[frequency]} de ${formatMXN(perAmount)}`
    : `${count} ${count === 1 ? "pago" : "pagos"} ${FREQUENCY_ADJECTIVE[frequency]} de ${formatMXN(perAmount)}`;

  const warning = typoWarning(count, perpetual ? null : last.dueDate);

  return (
    <Frame>
      {/* The one live region. The rows below deliberately stay out of it: a
          screen reader re-reading 6 rows on every keystroke is unusable. */}
      <p role="status" className="text-sm font-semibold text-fg">
        {headline}
      </p>

      <p className="text-xs text-fg-muted mt-1">
        {perpetual ? (
          <>Desde el {formatES(parseISO(first.dueDate), "d MMM yyyy")} · sin fecha de término</>
        ) : (
          <>
            Del {formatES(parseISO(first.dueDate), "d MMM yyyy")} al{" "}
            {formatES(parseISO(last.dueDate), "d MMM yyyy")}
          </>
        )}
      </p>

      <dl className="mt-3 space-y-1 text-sm">
        {totalCentavos !== null && (
          <Line label="Total a pagar" value={formatMXN(totalCentavos)} />
        )}
        {downPaymentCentavos > 0 && (
          <Line label="Enganche" value={formatMXN(downPaymentCentavos)} />
        )}
        {planTotal !== null && downPaymentCentavos > 0 && (
          <Line label="Total del plan" value={formatMXN(planTotal)} strong />
        )}
        {assetValueCentavos > 0 && (
          <Line label="Precio" value={formatMXN(assetValueCentavos)} />
        )}
        {financed !== null && financed > 0 && (
          <Line label="Monto financiado" value={formatMXN(financed)} />
        )}
        {costOfCredit !== null && costOfCredit > 0 && (
          <Line
            label="Costo del financiamiento"
            value={formatMXN(costOfCredit)}
            strong
          />
        )}
        {/* A plan that collects less than it lends is almost always a typo in
            the payment amount or the count — and it is far cheaper to catch
            here than after the customer has signed. Warn, never block: an
            operator may genuinely be discounting. */}
        {costOfCredit !== null && costOfCredit < 0 && (
          <p className="text-xs alert-warning border rounded-lg px-3 py-2 mt-1">
            Los {count} pagos suman {formatMXN(totalCentavos ?? 0)}, menos que
            los {formatMXN(financed ?? 0)} que estás financiando. Revisa el
            monto por pago o el número de pagos.
          </p>
        )}
        {costOfCredit === 0 && (
          <Line label="Costo del financiamiento" value="Sin costo" />
        )}
        {perpetual && (
          <p className="text-xs text-fg-muted">
            Un cobro recurrente no tiene total: se cobra mientras el acuerdo siga vigente.
          </p>
        )}
      </dl>

      {warning && (
        <p
          data-tone="warning"
          className="mt-3 rounded-md tone-surface border px-3 py-2 text-xs"
        >
          {warning}
        </p>
      )}

      <ul className="mt-3 border-t border-line divide-y divide-line">
        {head.map((i) => (
          <PreviewRow key={i.numero} installment={i} frequency={frequency} />
        ))}

        {showsTail && (
          <li className="py-2 text-xs text-fg-muted">
            + {hiddenCount} {hiddenCount === 1 ? "pago más" : "pagos más"}
          </li>
        )}
        {/* The last row is where quincenal/catorcenal confusion becomes
            visible, so it is always shown for a fixed plan. */}
        {!perpetual && installments.length > HEAD_ROWS && (
          <PreviewRow installment={last} frequency={frequency} />
        )}
        {perpetual && installments.length > HEAD_ROWS && (
          <li className="py-2 text-xs text-fg-muted">…y así cada periodo</li>
        )}
      </ul>
    </Frame>
  );
}

function PreviewRow({
  installment,
  frequency,
}: {
  installment: Installment;
  frequency: Frequency;
}) {
  const { primary, secondary } = installmentLabel(
    frequency,
    installment.numero,
    installment.dueDate
  );
  return (
    <li className="flex items-baseline justify-between gap-3 py-2">
      <span className="min-w-0">
        <span className="text-sm text-fg truncate">{primary}</span>
        {secondary && (
          <span className="block text-xs text-fg-muted">{secondary}</span>
        )}
      </span>
      <span className="money text-sm font-semibold text-fg whitespace-nowrap">
        {formatMXN(installment.expectedAmountCentavos)}
      </span>
    </li>
  );
}

function Line({
  label,
  value,
  strong,
}: {
  label: string;
  value: string;
  strong?: boolean;
}) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="text-xs text-fg-muted">{label}</dt>
      <dd
        className={`money text-sm ${strong ? "font-bold text-fg" : "font-semibold text-fg"}`}
      >
        {value}
      </dd>
    </div>
  );
}

function Frame({
  children,
  tone,
}: {
  children: React.ReactNode;
  tone?: "danger";
}) {
  return (
    <section
      aria-label="Vista previa del plan de pagos"
      data-tone={tone}
      className={`rounded-xl border p-4 ${
        tone ? "tone-surface" : "border-line bg-surface"
      }`}
    >
      <h3 className="text-xs font-semibold uppercase tracking-wide text-fg-muted mb-2">
        Plan de pagos
      </h3>
      {children}
    </section>
  );
}
