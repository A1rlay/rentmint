import { notFound } from "next/navigation";
import type { Metadata } from "next";
import Logo from "@/app/_components/logo";
import { getPortalByToken } from "@/lib/dal";
import type { PortalData } from "@/lib/dal";
import {
  formatES,
  formatInAppTZ,
  parseISO,
  todayMX,
} from "@/lib/dates";
import { accountFor, obligationName } from "@/lib/ledger";
import { rentNow } from "@/lib/rent-change";
import { formatPesos, methodLabel } from "@/lib/money";
import DocumentViewButton from "./_components/document-view-button";
import ReportPayment from "./_components/report-payment";
import CopyButton from "./_components/copy-button";
import PaymentHistory from "./_components/payment-history";
import type { PaymentHistoryItem } from "./_components/payment-history";
import AnnouncementContent from "@/app/(app)/groups/_components/announcement-content";
import { RECENT_DAYS, isRecent } from "@/app/(app)/groups/_components/board-format";

export const metadata: Metadata = {
  title: "Tu cuenta · RentMind",
  robots: { index: false, follow: false },
};

const LEASE_CATEGORY_LABELS: Record<string, string> = {
  lease: "Contrato firmado",
  amendment: "Enmienda",
  inventory: "Inventario",
  move_in_inspection: "Inspección de entrada",
  move_out_inspection: "Inspección de salida",
};

const LEASE_CATEGORIES = new Set([
  "lease", "amendment", "inventory", "move_in_inspection", "move_out_inspection",
]);

/** Due list folds into "y n más" once it passes this many rows. */
const DUE_FOLD_AFTER = 4;
/** Rows kept in front of the fold. */
const DUE_FOLD_KEEP = 3;
/** Paid services shown next to the unpaid ones. */
const PAID_BILLS_SHOWN = 3;
/** Announcements shown before the customer has to ask for the rest. */
const PORTAL_AVISOS_VISIBLE = 3;
/** Ceiling on what stays open when recent avisos are pulled out of the fold. */
const PORTAL_AVISOS_OPEN_MAX = 6;

type Props = { params: Promise<{ token: string }> };

function firstName(name: string): string {
  return name.trim().split(/\s+/)[0];
}

function monthYear(year: number, month: number): string {
  const label = formatES(new Date(year, month - 1, 1), "LLLL yyyy");
  return `${label.charAt(0).toUpperCase()}${label.slice(1)}`;
}

function paymentRhythm(
  amount: string,
  frequency: string,
  rentSince: string
): string {
  switch (frequency) {
    case "MENSUAL":
      return `${amount} cada día ${parseISO(rentSince).getDate()}`;
    case "SEMANAL":
      return `${amount} cada semana`;
    case "QUINCENAL":
      return `${amount} cada quincena`;
    case "CATORCENAL":
      return `${amount} cada 14 días`;
    default:
      return amount;
  }
}

/** Groups a CLABE as the bank prints it: 3 3 11 1. */
function groupClabe(digits: string): string {
  return [
    digits.slice(0, 3),
    digits.slice(3, 6),
    digits.slice(6, 17),
    digits.slice(17),
  ]
    .filter((part) => part !== "")
    .join(" ");
}

export default async function PortalPage({ params }: Props) {
  const { token } = await params;
  const data = await getPortalByToken(token);
  if (!data) notFound();

  const { tenant, payments, bills, leases, documents, pay } = data;
  const today = todayMX();
  const account = accountFor(tenant, payments, today);
  const rent = rentNow(tenant, payments, today);

  const unsettled = account.obligations.filter((o) => o.paidAt === null);
  const dueByToday = unsettled.filter((o) => o.dueDate <= today);
  const dueCentavos = account.overdueCentavos + account.dueTodayCentavos;
  const nextLater =
    account.obligations.find((o) => o.paidAt === null && o.dueDate > today) ??
    null;
  const next = account.next;
  const first = firstName(tenant.name);

  const folded = dueByToday.length > DUE_FOLD_AFTER;
  const listedDue = folded ? dueByToday.slice(0, DUE_FOLD_KEEP) : dueByToday;
  const foldedDue = folded ? dueByToday.slice(DUE_FOLD_KEEP) : [];
  const foldedCentavos = foldedDue.reduce((sum, o) => sum + o.owedCentavos, 0);

  const progressPct =
    account.progress !== null && account.progress.total > 0
      ? Math.round((account.progress.paid / account.progress.total) * 100)
      : 0;

  const hasPay =
    Boolean(pay.bank) || Boolean(pay.holder) || Boolean(pay.clabe) || Boolean(pay.note);
  const clabeDigits = pay.clabe ? pay.clabe.replace(/\D/g, "") : "";
  const hasUnsettled = unsettled.length > 0;

  const suggestedCentavos = dueCentavos > 0 ? dueCentavos : (next?.owedCentavos ?? 0);

  const history: PaymentHistoryItem[] = account.obligations
    .filter((o) => o.state === "settled" || o.state === "settled-late")
    .reverse()
    .flatMap((o) =>
      o.paymentId === null || o.paidAt === null
        ? []
        : [
            {
              id: o.paymentId,
              name: obligationName(o, tenant.paymentCount),
              paidOn: formatInAppTZ(o.paidAt, "d MMM"),
              method: methodLabel(o.method),
              late: o.state === "settled-late",
              amount: formatPesos(o.paidCentavos > 0 ? o.paidCentavos : o.expectedCentavos),
            },
          ]
    );

  const paidBillsShown = new Set(bills.filter((b) => b.paid).slice(0, PAID_BILLS_SHOWN));
  const billsShown = bills.filter((b) => !b.paid || paidBillsShown.has(b));

  const currentLease = leases[0] ?? null;
  const leaseDocuments = documents.filter((d) => LEASE_CATEGORIES.has(d.category));
  const documentsById = new Map(documents.map((d) => [d.id, d]));

  const payPanel =
    hasPay || hasUnsettled ? (
      <section className="rm-panel rm-panel--pad">
        <div className="rm-panel__head">
          <h2 className="rm-h2">{hasPay ? "Cómo pagar" : "¿Ya pagaste?"}</h2>
        </div>
        <div className="rm-stack">
          {hasPay && (
            <>
              {(pay.bank || pay.holder) && (
                <dl className="rm-kv">
                  {pay.bank && (
                    <div>
                      <dt>Banco</dt>
                      <dd>{pay.bank}</dd>
                    </div>
                  )}
                  {pay.holder && (
                    <div>
                      <dt>A nombre de</dt>
                      <dd>{pay.holder}</dd>
                    </div>
                  )}
                </dl>
              )}
              {clabeDigits !== "" && (
                <div className="rm-clabe">
                  <div>
                    <span className="rm-small rm-muted">CLABE</span>
                    <b className="rm-num">{groupClabe(clabeDigits)}</b>
                  </div>
                  <CopyButton value={clabeDigits} />
                </div>
              )}
              {pay.note && <p className="rm-small rm-muted">{pay.note}</p>}
            </>
          )}
          {hasUnsettled && (
            <ReportPayment
              token={token}
              ownerName={tenant.ownerName}
              today={today}
              suggestedCentavos={suggestedCentavos}
              pendingAmountCentavos={
                data.pendingReport ? data.pendingReport.amountCentavos : null
              }
              rejected={
                data.rejectedReport
                  ? {
                      amountCentavos: data.rejectedReport.amountCentavos,
                      paidOn: data.rejectedReport.paidOn,
                    }
                  : null
              }
            />
          )}
        </div>
      </section>
    ) : null;

  return (
    <div className="rm-portal">
      <div className="rm-portal__in">
        <header className="rm-between" style={{ alignItems: "center" }}>
          <Logo />
          <span className="rm-small rm-muted">Tu cuenta con {tenant.ownerName}</span>
        </header>

        <main className="rm-portal__cols">
          <div>
            <section className="rm-panel rm-due">
              {dueByToday.length > 0 ? (
                <>
                  <p className="rm-muted">Hola, {first}. Debes</p>
                  <strong className="rm-fig">{formatPesos(dueCentavos)}</strong>
                  <ul className="rm-due__list">
                    {listedDue.map((o, index) => (
                      <li key={o.paymentId ?? `due-${index}`}>
                        <span>{obligationName(o, tenant.paymentCount)}</span>
                        <span>
                          <b className="rm-money">{formatPesos(o.owedCentavos)}</b>
                          <br />
                          {o.dueDate < today ? (
                            <span className="rm-small rm-ink-danger">
                              Venció el {formatES(parseISO(o.dueDate), "d MMM")}
                            </span>
                          ) : (
                            <span className="rm-small rm-ink-warning">Vence hoy</span>
                          )}
                          {o.paidCentavos > 0 && (
                            <>
                              <br />
                              <span className="rm-small rm-muted">
                                Ya abonaste {formatPesos(o.paidCentavos)}
                              </span>
                            </>
                          )}
                        </span>
                      </li>
                    ))}
                    {folded && (
                      <li>
                        <span>y {foldedDue.length} más</span>
                        <span>
                          <b className="rm-money">{formatPesos(foldedCentavos)}</b>
                        </span>
                      </li>
                    )}
                  </ul>
                  {nextLater && (
                    <p className="rm-muted">
                      El siguiente vence el{" "}
                      {formatES(parseISO(nextLater.dueDate), "d 'de' MMMM")}:{" "}
                      <span className="rm-money">{formatPesos(nextLater.owedCentavos)}</span>
                    </p>
                  )}
                </>
              ) : next !== null ? (
                <>
                  <p className="rm-muted">Hola, {first}. Tu próximo pago</p>
                  <strong className="rm-fig">{formatPesos(next.owedCentavos)}</strong>
                  <p className="rm-muted">
                    {obligationName(next, tenant.paymentCount)}, vence el{" "}
                    {formatES(parseISO(next.dueDate), "d 'de' MMMM")}
                  </p>
                </>
              ) : (
                <>
                  <p className="rm-muted">Hola, {first}</p>
                  <strong className="rm-fig">Estás al corriente</strong>
                  <p className="rm-muted">No tienes pagos pendientes.</p>
                </>
              )}
              {account.progress !== null && (
                <>
                  <div className="rm-progress">
                    <i style={{ width: `${progressPct}%` }} />
                  </div>
                  <p className="rm-muted">
                    {account.progress.paid} de {account.progress.total} pagos hechos
                  </p>
                </>
              )}
            </section>
            {payPanel}
          </div>

          <div>
            <PortalAnnouncements
              ownerName={tenant.ownerName}
              group={data.group}
              announcements={data.announcements}
              hasMore={data.announcementsHasMore}
              failed={data.announcementsFailed}
            />

            {history.length > 0 && (
              <section className="rm-panel rm-panel--pad">
                <div className="rm-panel__head">
                  <h2 className="rm-h2">Tus pagos</h2>
                </div>
                <PaymentHistory token={token} items={history} />
              </section>
            )}

            {bills.length > 0 && (
              <section className="rm-panel rm-panel--pad">
                <div className="rm-panel__head">
                  <h2 className="rm-h2">Servicios</h2>
                </div>
                {billsShown.map((b) => {
                  const period =
                    b.periodYear !== null && b.periodMonth !== null
                      ? monthYear(b.periodYear, b.periodMonth)
                      : null;
                  const detail = [
                    period,
                    b.paidAt ? `Pagado el ${formatInAppTZ(b.paidAt, "d MMM")}` : null,
                  ]
                    .filter((part) => part !== null)
                    .join(" · ");
                  const image = b.imageDocumentId;
                  return (
                    <div key={b.id} className="rm-note">
                      <div>
                        <b className="rm-row__name">{b.typeName}</b>
                        {detail !== "" && <span className="rm-small rm-muted">{detail}</span>}
                        <span className={`rm-small ${b.paid ? "rm-ink-success" : "rm-muted"}`}>
                          {b.paid ? "Pagado" : "Pendiente"}
                        </span>
                      </div>
                      {b.amountCentavos !== null && (
                        <b className="rm-money">{formatPesos(b.amountCentavos)}</b>
                      )}
                      {image && (
                        <DocumentViewButton
                          url={`/api/documents/${image}?token=${token}`}
                          mimeType={documentsById.get(image)?.mimeType ?? "application/pdf"}
                          filename="Recibo"
                          label="Ver recibo"
                          className="rm-link"
                        />
                      )}
                    </div>
                  );
                })}
              </section>
            )}

            <section className="rm-panel rm-panel--pad">
              <div className="rm-panel__head">
                <h2 className="rm-h2">Tu contrato</h2>
              </div>
              <div className="rm-stack">
                <dl className="rm-kv">
                  {tenant.address && (
                    <div>
                      <dt>Concepto</dt>
                      <dd>{tenant.address}</dd>
                    </div>
                  )}
                  <div>
                    <dt>Pago</dt>
                    <dd>
                      {paymentRhythm(
                        formatPesos(rent.centavos),
                        tenant.frequency,
                        String(tenant.rentSince)
                      )}
                      {rent.next
                        ? ` · ${formatPesos(rent.next.centavos)} desde el ${formatES(parseISO(rent.next.from), "d 'de' MMMM")}`
                        : ""}
                    </dd>
                  </div>
                  {currentLease !== null && currentLease.endDate !== null && (
                    <div>
                      <dt>Vigencia</dt>
                      <dd>
                        {formatES(parseISO(currentLease.startDate), "d MMM yyyy")} a{" "}
                        {formatES(parseISO(currentLease.endDate), "d MMM yyyy")}
                      </dd>
                    </div>
                  )}
                </dl>
                {leaseDocuments.length > 0 && (
                  <div className="rm-stack">
                    {leaseDocuments.map((d) => (
                      <DocumentViewButton
                        key={d.id}
                        url={`/api/documents/${d.id}?token=${token}`}
                        mimeType={d.mimeType}
                        filename={d.filename}
                        label={LEASE_CATEGORY_LABELS[d.category] ?? d.category}
                        className="rm-link"
                      />
                    ))}
                  </div>
                )}
              </div>
            </section>
          </div>
        </main>

        <footer className="rm-small rm-muted">
          Este enlace es personal. Quien lo tenga puede ver esta página, así que no lo reenvíes.
        </footer>
      </div>
    </div>
  );
}

/**
 * The customer's view of their group's avisos. Decided by the three portal
 * fields and nothing else (contract §6):
 *
 *   no group                → nothing at all
 *   group, load failed      → a message that it failed, never "no hay avisos"
 *   group, loaded, none     → nothing at all (the panel is absent)
 *   group, loaded, some     → the list, in the order given (pinned first)
 *
 * Only the first few are open; the rest sit behind a native <details>. A
 * recent aviso is never left behind that fold.
 */
function PortalAnnouncements({
  group,
  announcements,
  hasMore,
  failed,
  ownerName,
}: {
  group: PortalData["group"];
  announcements: PortalData["announcements"];
  hasMore: boolean;
  failed: boolean;
  ownerName: string;
}) {
  if (!group) return null;
  if (!failed && announcements.length === 0) return null;

  const items = announcements.map((a) => ({ ...a, fresh: isRecent(a.createdAt) }));
  const open = (a: (typeof items)[number], i: number) =>
    i < PORTAL_AVISOS_VISIBLE || (a.fresh && i < PORTAL_AVISOS_OPEN_MAX);
  const shown = items.filter(open);
  const rest = items.filter((a, i) => !open(a, i));
  const freshCount = items.filter((a) => a.fresh).length;

  const renderItem = (a: (typeof items)[number]) => {
    const headingId = `aviso-${a.id}`;
    return (
      <article key={a.id} aria-labelledby={headingId} className="rm-note">
        <div className="grid gap-2">
          <AnnouncementContent
            headingId={headingId}
            title={a.title}
            body={a.body}
            pinned={a.pinned}
            createdAt={a.createdAt}
            updatedAt={a.updatedAt}
            fresh={a.fresh}
          />
        </div>
      </article>
    );
  };

  return (
    <section aria-labelledby="avisos" className="rm-panel rm-panel--pad">
      <div className="rm-panel__head">
        <div>
          <h2 id="avisos" className="rm-h2 break-words">
            Avisos de {ownerName}
          </h2>
          <p className="rm-small rm-muted">
            Para todos en {group.name}
            {!failed && freshCount > 0 && (
              <>
                {" · "}
                {freshCount === 1
                  ? `1 nuevo en los últimos ${RECENT_DAYS} días`
                  : `${freshCount} nuevos en los últimos ${RECENT_DAYS} días`}
              </>
            )}
          </p>
        </div>
      </div>

      {failed ? (
        <p role="alert" className="rm-small rm-ink-warning">
          No pudimos cargar los avisos en este momento. Tus pagos y el resto de esta página sí
          están completos. Vuelve a abrir tu enlace en unos minutos para verlos.
        </p>
      ) : (
        <>
          {shown.map(renderItem)}
          {rest.length > 0 && (
            <details>
              <summary className="rm-link inline-flex min-h-11 cursor-pointer items-center">
                {rest.length === 1
                  ? "Ver 1 aviso anterior"
                  : `Ver ${rest.length} avisos anteriores`}
              </summary>
              {rest.map(renderItem)}
            </details>
          )}
          {hasMore && (
            <p className="rm-small rm-muted">
              Aquí se muestran los avisos más recientes. Si buscas uno más antiguo, pídeselo a{" "}
              {ownerName}.
            </p>
          )}
        </>
      )}
    </section>
  );
}
