"use client";

import { useEffect, useId, useRef, useState, type MouseEvent } from "react";
import { registerPayment, registerPayments } from "@/app/(app)/cobranza/actions";
import { RmIcon } from "@/app/_components/icons";
import { differenceInCalendarDays, formatES, parseISO } from "@/lib/dates";
import { lateFeeOn, obligationName, type Obligation } from "@/lib/ledger";
import { formatPesos, initials, methodLabel, parsePesosInput } from "@/lib/money";
import type { PayTarget } from "@/lib/pay-target";
import { joinNames, splitPayment } from "@/lib/pay-split";

export type SheetReport = {
  id: string;
  amountCentavos: number;
  paidOn: string;
  method: string;
  reference: string | null;
};

type Props = {
  target: PayTarget;
  today: string;
  initialDueDate?: string;
  report?: SheetReport;
  onClose: () => void;
};

type Receipt = { paymentId: string; label: string };

type Saved = {
  amountCentavos: number;
  names: string;
  remainingCentavos: number;
  missing: string;
  whatsappUrl: string | null;
  receipts: Receipt[];
};

const PICK_LIMIT = 4;
const METHOD_KEYS = ["transferencia", "efectivo", "deposito", "otro"] as const;
const NOT_A_NUMBER = "Escribe el monto solo con números. Por ejemplo: 5000 o 5000.50.";
const NO_CONNECTION = "No hay conexión. Tu pago no se ha registrado; inténtalo de nuevo.";

/** The obligation the sheet opens on: the given due date when it is an option, else the first. */
function startingDue(options: Obligation[], initialDueDate: string | undefined): string {
  const hit = options.find((o) => o.dueDate === initialDueDate);
  return (hit ?? options[0])?.dueDate ?? "";
}

/** The amount as the field shows it: no `$`, thousands commas. */
function amountInput(centavos: number): string {
  return formatPesos(centavos).replace(/[$\s]/g, "");
}

function dueLine(o: Obligation, today: string): { text: string; tone: string } {
  if (o.dueDate < today) {
    const days = differenceInCalendarDays(parseISO(today), parseISO(o.dueDate));
    return { text: days === 1 ? "Venció ayer" : `Venció hace ${days} días`, tone: "rm-ink-danger" };
  }
  if (o.dueDate === today) return { text: "Vence hoy", tone: "rm-ink-warning" };
  return { text: `Vence el ${formatES(parseISO(o.dueDate), "d 'de' MMMM")}`, tone: "rm-muted" };
}

export default function PaymentSheet({ target, today, initialDueDate, report, onClose }: Props) {
  const uid = useId();
  const titleId = `${uid}-title`;
  const amountId = `${uid}-amount`;
  const amountHintId = `${uid}-amount-hint`;
  const dateId = `${uid}-date`;
  const referenceId = `${uid}-reference`;
  const noteId = `${uid}-note`;
  const dialogRef = useRef<HTMLDialogElement>(null);
  const doneRef = useRef<HTMLDivElement>(null);

  const [selectedDue, setSelectedDue] = useState(() => startingDue(target.options, initialDueDate));
  const [showAll, setShowAll] = useState(
    () => target.options.findIndex((o) => o.dueDate === startingDue(target.options, initialDueDate)) >= PICK_LIMIT
  );
  const [date, setDate] = useState(report?.paidOn ?? today);
  const [method, setMethod] = useState<string>(report?.method ?? "transferencia");
  const [reference, setReference] = useState(report?.reference ?? "");
  const [noteOpen, setNoteOpen] = useState(false);
  const [note, setNote] = useState("");
  const [typed, setTyped] = useState<string | null>(null);
  const [feeOn, setFeeOn] = useState(report === undefined);
  const [settle, setSettle] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [requestIds, setRequestIds] = useState<string[]>(() => [crypto.randomUUID()]);
  const [failedSig, setFailedSig] = useState<string | null>(null);
  const [stuck, setStuck] = useState(false);
  const [saved, setSaved] = useState<Saved | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    const previous = document.activeElement;
    if (dialog !== null && !dialog.open) dialog.showModal();
    return () => {
      if (!(previous instanceof HTMLElement)) return;
      if (previous.isConnected) previous.focus();
      else document.getElementById("contenido")?.focus();
    };
  }, []);

  useEffect(() => {
    if (saved === null) return;
    doneRef.current?.querySelector<HTMLElement>("a, button")?.focus();
  }, [saved]);

  const o = target.options.find((x) => x.dueDate === selectedDue) ?? target.options[0];
  if (o === undefined) return null;

  const fee = lateFeeOn(target.ledger, o, date);
  const storedFee = o.lateFeeCentavos > 0;
  const offerFee = !storedFee && fee > 0;
  const chargeFee = storedFee || (offerFee && feeOn);
  const chargedFee = chargeFee ? fee : 0;
  const due = Math.max(o.expectedCentavos + chargedFee - o.paidCentavos, 0);

  const amountText = typed ?? amountInput(report ? report.amountCentavos : due);
  const amount = parsePesosInput(amountText);
  const short = amount === null ? 0 : due - amount;
  const settleShown = amount !== null && amount > 0 && short > 0;
  const settleOn = settleShown && settle;
  if (!settleShown && settle) setSettle(false);

  const split = splitPayment({
    options: target.options,
    selectedDue: o.dueDate,
    amountCentavos: amount ?? 0,
    firstDueCentavos: due,
    firstChargesFee: chargeFee,
  });
  const { parts, leftCentavos, maxCentavos } = split;
  const several = parts.length >= 2;
  const partNames = parts.map((p) => obligationName(p.obligation, target.paymentCount));
  const settledNames = parts.flatMap((p, i) => (p.settles ? [partNames[i]] : []));
  const namesText =
    settledNames.length > 3 ? `${settledNames.length} pagos` : joinNames(settledNames);
  const lastPart = parts.length > 0 ? parts[parts.length - 1] : undefined;
  const lastName = lastPart === undefined ? "" : partNames[parts.length - 1];

  const canSave = !saving && !stuck && amount !== null && amount > 0 && leftCentavos === 0;
  const sig = JSON.stringify([amountText, date, o.dueDate, chargeFee, settleOn]);
  const feePercent = String(Number(target.ledger.lateFeePercent ?? 0));
  const grace = target.ledger.lateFeeGraceDays;
  const feeNote =
    grace === 0
      ? `${feePercent}% por atraso`
      : `${feePercent}% después de ${grace} ${grace === 1 ? "día" : "días"} de gracia`;

  const shown = showAll ? target.options : target.options.slice(0, PICK_LIMIT);

  function close() {
    if (!saving) onClose();
  }

  function onDialogClick(e: MouseEvent<HTMLDialogElement>) {
    if (e.target !== e.currentTarget) return;
    const box = e.currentTarget.getBoundingClientRect();
    const outside =
      e.clientX < box.left || e.clientX > box.right || e.clientY < box.top || e.clientY > box.bottom;
    if (outside) close();
  }

  async function save() {
    if (!canSave || amount === null) return;
    let ids = requestIds;
    if (failedSig !== null && failedSig !== sig) ids = [];
    while (ids.length < parts.length) ids = [...ids, crypto.randomUUID()];
    setRequestIds(ids);
    setSaving(true);
    setError(null);
    try {
      if (several) {
        const result = await registerPayments({
          tenantId: target.tenantId,
          receivedOn: date,
          method,
          reference,
          note: noteOpen ? note : "",
          reportId: report?.id ?? null,
          parts: parts.map((p, i) => ({
            requestId: ids[i],
            dueDate: p.obligation.dueDate,
            amountPesos: amountInput(p.centavos),
            chargeLateFee: p.chargeLateFee,
          })),
        });
        if (result.ok) {
          const receipts: Receipt[] = [];
          result.payments.forEach((pay, i) => {
            if (pay.settled) {
              receipts.push({ paymentId: pay.paymentId, label: `Recibo de ${partNames[i]}` });
            }
          });
          const lastPay = result.payments[result.payments.length - 1];
          setSaved({
            amountCentavos: amount,
            names: namesText,
            remainingCentavos: lastPay.remainingCentavos,
            missing: lastName,
            whatsappUrl: result.whatsappUrl,
            receipts,
          });
        } else {
          setError(result.error);
          setFailedSig(sig);
          if (result.registered > 0) setStuck(true);
        }
      } else {
        const result = await registerPayment({
          requestId: ids[0],
          tenantId: target.tenantId,
          dueDate: o.dueDate,
          amountPesos: amountText,
          receivedOn: date,
          method,
          reference,
          note: noteOpen ? note : "",
          chargeLateFee: chargeFee,
          settle: settleOn,
          reportId: report?.id ?? null,
        });
        if (result.ok) {
          setSaved({
            amountCentavos: amount,
            names: obligationName(o, target.paymentCount),
            remainingCentavos: result.remainingCentavos,
            missing: "este pago",
            whatsappUrl: result.whatsappUrl,
            receipts: result.settled
              ? [{ paymentId: result.paymentId, label: "Ver recibo" }]
              : [],
          });
        } else {
          setError(result.error);
          setFailedSig(sig);
        }
      }
    } catch {
      setError(NO_CONNECTION);
      setFailedSig(sig);
    } finally {
      setSaving(false);
    }
  }

  let hint: string;
  let hintTone = "rm-muted";
  if (amount === null) {
    hint = NOT_A_NUMBER;
    hintTone = "rm-ink-danger";
  } else if (leftCentavos > 0) {
    hint = `Son ${formatPesos(leftCentavos)} de más. Lo más que puedes registrar aquí es ${formatPesos(maxCentavos)}.`;
    hintTone = "rm-ink-danger";
  } else if (several && lastPart !== undefined) {
    hint = lastPart.settles
      ? `Cubre ${namesText}.`
      : `Cubre ${namesText} y abona ${formatPesos(lastPart.centavos)} a ${lastName}.`;
  } else if (amount < due) {
    hint = `Queda como abono. Faltarán ${formatPesos(due - amount)}.`;
  } else {
    hint = "Cubre el pago completo.";
  }

  const line = dueLine(o, today);
  const paidNote = o.paidCentavos > 0 ? ` · abonado ${formatPesos(o.paidCentavos)}` : "";
  const settledNow = amount !== null && (amount === due || settleOn);

  return (
    <dialog
      ref={dialogRef}
      className="rm-sheet"
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onClick={onDialogClick}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <div className="rm-sheet__head">
          <span className="rm-avatar">{initials(target.name)}</span>
          <div>
            <h2 className="rm-h2" id={titleId}>
              {saved === null ? "Registrar pago" : "Listo"}
            </h2>
            <p className="rm-small rm-muted">{target.name}</p>
          </div>
          <button type="button" className="rm-btn rm-btn--quiet rm-btn--icon" aria-label="Cerrar" onClick={close}>
            <RmIcon name="cerrar" />
          </button>
        </div>

        {saved !== null ? (
          <div className="rm-done" ref={doneRef}>
            <span className="rm-check">
              <RmIcon name="listo" />
            </span>
            <p className="rm-muted">Pago registrado</p>
            <strong className="rm-fig text-4xl">{formatPesos(saved.amountCentavos)}</strong>
            <p>
              {target.name} · {saved.names} · {methodLabel(method)}
            </p>
            {saved.remainingCentavos > 0 && (
              <p className="rm-ink-danger font-medium">
                Faltan {formatPesos(saved.remainingCentavos)} de {saved.missing}.
              </p>
            )}
            <div className="mt-6 grid w-full gap-2">
              {saved.whatsappUrl !== null && (
                <a
                  className="rm-btn rm-btn--primary rm-btn--lg"
                  href={saved.whatsappUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <RmIcon name="chat" />
                  Enviar por WhatsApp
                </a>
              )}
              {saved.receipts.map((receipt) => (
                <a
                  key={receipt.paymentId}
                  className="rm-btn rm-btn--line rm-btn--lg"
                  href={`/recibo/${receipt.paymentId}`}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <RmIcon name="recibo" />
                  {receipt.label}
                </a>
              ))}
              <button type="button" className="rm-btn rm-btn--quiet rm-btn--lg" onClick={onClose}>
                Listo
              </button>
            </div>
          </div>
        ) : (
          <>
            <div className="rm-sheet__body">
              {target.options.length === 1 ? (
                <div>
                  <span className="rm-row__name">{obligationName(o, target.paymentCount)}</span>
                  <span className={`rm-row__sub ${line.tone}`}>
                    {line.text}
                    {paidNote}
                  </span>
                </div>
              ) : (
                <fieldset>
                  <legend className="rm-legend">¿Qué está pagando?</legend>
                  <div className="rm-picks">
                    {shown.map((opt) => {
                      const optLine = dueLine(opt, today);
                      const optPaid = opt.paidCentavos > 0 ? ` · abonado ${formatPesos(opt.paidCentavos)}` : "";
                      return (
                        <label key={opt.dueDate} className="rm-pick">
                          <input
                            type="radio"
                            name={`${uid}-obligation`}
                            value={opt.dueDate}
                            checked={opt.dueDate === o.dueDate}
                            onChange={() => setSelectedDue(opt.dueDate)}
                          />
                          <span>
                            <span className="rm-row__name">{obligationName(opt, target.paymentCount)}</span>
                            <span className={`rm-row__sub ${optLine.tone}`}>
                              {optLine.text}
                              {optPaid}
                            </span>
                          </span>
                          <b className="rm-money">{formatPesos(opt.owedCentavos)}</b>
                        </label>
                      );
                    })}
                  </div>
                  {!showAll && target.options.length > PICK_LIMIT && (
                    <button type="button" className="rm-btn rm-btn--quiet" onClick={() => setShowAll(true)}>
                      Ver los demás
                    </button>
                  )}
                </fieldset>
              )}

              <div className="rm-pair">
                <div className="rm-field">
                  <label htmlFor={amountId}>Monto</label>
                  <div className="rm-moneybox">
                    <input
                      id={amountId}
                      className="rm-input rm-input--money"
                      inputMode="decimal"
                      autoComplete="off"
                      value={amountText}
                      aria-describedby={amountHintId}
                      onChange={(e) => setTyped(e.target.value)}
                    />
                  </div>
                </div>
                <div className="rm-field">
                  <label htmlFor={dateId}>Fecha</label>
                  <input
                    id={dateId}
                    className="rm-input"
                    type="date"
                    max={today}
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                  />
                </div>
              </div>
              <p id={amountHintId} className={`rm-small ${hintTone}`} aria-live="polite">
                {hint}
              </p>

              <fieldset>
                <legend className="rm-legend">¿Cómo te pagó?</legend>
                <div className="rm-seg">
                  {METHOD_KEYS.map((key) => (
                    <label key={key}>
                      <input
                        type="radio"
                        name={`${uid}-method`}
                        value={key}
                        checked={method === key}
                        onChange={() => setMethod(key)}
                      />
                      {methodLabel(key)}
                    </label>
                  ))}
                </div>
              </fieldset>

              <div className="rm-field">
                <label htmlFor={referenceId}>
                  Referencia <span className="rm-muted">(opcional)</span>
                </label>
                <input
                  id={referenceId}
                  className="rm-input"
                  placeholder="Folio o clave de rastreo"
                  value={reference}
                  onChange={(e) => setReference(e.target.value)}
                />
              </div>

              {noteOpen ? (
                <div className="rm-field">
                  <label htmlFor={noteId}>Nota</label>
                  <input
                    id={noteId}
                    className="rm-input"
                    maxLength={1000}
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                  />
                </div>
              ) : (
                <button
                  type="button"
                  className="rm-btn rm-btn--quiet justify-self-start"
                  onClick={() => setNoteOpen(true)}
                >
                  Agregar una nota
                </button>
              )}

              {offerFee && (
                <label className="rm-switch">
                  <span>
                    <span className="rm-row__name">
                      Cobrar recargo de <span className="rm-money">{formatPesos(fee)}</span>
                    </span>
                    <span className="rm-row__sub">{feeNote}</span>
                  </span>
                  <input
                    type="checkbox"
                    role="switch"
                    checked={feeOn}
                    onChange={(e) => setFeeOn(e.target.checked)}
                  />
                </label>
              )}

              {settleShown && (
                <label className="rm-switch">
                  <span>
                    <span className="rm-row__name">Dar por pagado con este monto</span>
                    <span className="rm-row__sub">
                      Acordaste cobrarle menos. No quedará debiendo los {formatPesos(short)}.
                    </span>
                  </span>
                  <input
                    type="checkbox"
                    role="switch"
                    checked={settle}
                    onChange={(e) => setSettle(e.target.checked)}
                  />
                </label>
              )}
            </div>

            <div className="rm-sheet__foot">
              {amount !== null && leftCentavos === 0 && (
                <div className="rm-total">
                  <span className="rm-muted">Después de este pago</span>
                  {several && lastPart !== undefined ? (
                    lastPart.settles ? (
                      <strong className="rm-fig rm-ink-success">{parts.length} pagos liquidados</strong>
                    ) : (
                      <strong className="rm-fig">
                        Faltan {formatPesos(lastPart.obligation.owedCentavos - lastPart.centavos)} de {lastName}
                      </strong>
                    )
                  ) : settledNow ? (
                    <strong className="rm-fig rm-ink-success">Liquidado</strong>
                  ) : (
                    <strong className="rm-fig">Faltan {formatPesos(due - amount)}</strong>
                  )}
                </div>
              )}
              {error !== null && (
                <p className="rm-error" role="alert">
                  {error}
                </p>
              )}
              <button
                type="submit"
                className="rm-btn rm-btn--primary rm-btn--lg rm-btn--block"
                disabled={!canSave}
                data-busy={saving}
              >
                {saving
                  ? "Registrando…"
                  : amount === null
                    ? "Registrar pago"
                    : `Registrar ${formatPesos(amount)}`}
              </button>
            </div>
          </>
        )}
      </form>
    </dialog>
  );
}
