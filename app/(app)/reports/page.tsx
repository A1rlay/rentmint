import Link from "next/link";
import { fromZonedTime } from "date-fns-tz";
import { RmIcon } from "@/app/_components/icons";
import { requireApprovedSession } from "@/lib/session";
import { copyFor } from "@/lib/verticals";
import { dalFor } from "@/lib/dal";
import { TIMEZONE, formatES, todayMX } from "@/lib/dates";
import { formatPesos } from "@/lib/money";
import { accountFor } from "@/lib/ledger";
import type { Account } from "@/lib/ledger";
import { aging, monthly } from "@/lib/report-data";
import type { Aging } from "@/lib/report-data";

export const metadata = { title: "Reportes · RentMind" };

const AGING_LABELS: Record<Aging["bucket"], string> = {
  "1-30": "1 a 30 días",
  "31-60": "31 a 60 días",
  "61-90": "61 a 90 días",
  "90+": "Más de 90 días",
};

function capitalize(text: string): string {
  return `${text.charAt(0).toUpperCase()}${text.slice(1)}`;
}

export default async function ReportsPage() {
  const session = await requireApprovedSession();
  const copy = copyFor(session.org.businessType);
  const scoped = dalFor(session);

  const today = todayMX();
  const [todayYear, todayMonth] = today.split("-").map(Number);

  // The first of the twelve months: eleven months back from the current one.
  const startIndex = todayYear * 12 + (todayMonth - 1) - 11;
  const startYear = Math.floor(startIndex / 12);
  const startMonth = (startIndex % 12) + 1;
  const from = fromZonedTime(
    `${startYear}-${String(startMonth).padStart(2, "0")}-01T00:00:00`,
    TIMEZONE
  );

  const [tenants, paymentsByTenant, movements] = await Promise.all([
    scoped.tenants.list(),
    scoped.payments.forActiveTenants(),
    scoped.payments.movements(from),
  ]);

  const rangeStart = formatES(new Date(startYear, startMonth - 1, 1), "MMM yyyy");
  const rangeEnd = formatES(new Date(todayYear, todayMonth - 1, 1), "MMM yyyy");
  const range = capitalize(`${rangeStart} a ${rangeEnd}`);

  if (tenants.length === 0) {
    return (
      <div className="space-y-8">
        <header className="rm-head">
          <div>
            <h1 className="rm-h1">Reportes</h1>
            <p className="rm-muted">{range}</p>
          </div>
        </header>
        <section className="rm-panel rm-empty">
          <h2 className="rm-h2">Aún no hay nada que reportar</h2>
          <p className="rm-muted">
            Aquí verás cuánto entra cada mes y quién paga a tiempo.
          </p>
          <Link className="rm-btn rm-btn--primary" href="/tenants/new">
            {copy.addCustomer}
          </Link>
        </section>
      </div>
    );
  }

  const accounted = tenants.map((tenant) => ({
    tenant,
    account: accountFor(tenant, paymentsByTenant.get(tenant.id) ?? [], today),
  }));
  const accounts: Account[] = accounted.map((a) => a.account);

  const rows = monthly(movements, accounts, today);
  const buckets = aging(accounts, today);

  const totalCollected = rows.reduce((s, r) => s + r.collectedCentavos, 0);
  const totalExpected = rows.reduce((s, r) => s + r.expectedCentavos, 0);
  const max = Math.max(
    1,
    ...rows.flatMap((r) => [r.collectedCentavos, r.expectedCentavos])
  );

  const overdueTotal = buckets.reduce((s, b) => s + b.centavos, 0);

  const punctual = accounted
    .flatMap(({ tenant, account }) =>
      account.punctuality === null
        ? []
        : [{ id: tenant.id, name: tenant.name, percent: account.punctuality }]
    )
    .sort(
      (a, b) => b.percent - a.percent || a.name.localeCompare(b.name, "es")
    );

  return (
    <div className="space-y-8">
      <header className="rm-head">
        <div>
          <h1 className="rm-h1">Reportes</h1>
          <p className="rm-muted">{range}</p>
        </div>
        <div className="rm-head__actions">
          <a className="rm-btn rm-btn--line" href="/reports/csv" download>
            <RmIcon name="bajar" />
            Descargar CSV
          </a>
        </div>
      </header>

      <div className="rm-rep">
        <section className="rm-panel rm-panel--pad">
          <div className="rm-panel__head flex-wrap">
            <div>
              <h2 className="rm-muted">Cobrado en 12 meses</h2>
              <strong className="rm-fig">{formatPesos(totalCollected)}</strong>
              <p className="rm-small rm-muted">
                de <span className="rm-money">{formatPesos(totalExpected)}</span> esperados
              </p>
            </div>
            <ul className="rm-key m-0">
              <li>
                <i className="rm-bar" data-s="paid" />
                Cobrado
              </li>
              <li>
                <i className="rm-bar" />
                Esperado
              </li>
            </ul>
          </div>

          <div aria-hidden="true">
            <div className="rm-bars">
              {rows.map((r, index) => {
                const top = Math.max(r.collectedCentavos, r.expectedCentavos);
                const outerPct = (top / max) * 100;
                const innerPct = top === 0 ? 0 : (r.collectedCentavos / top) * 100;
                const monthName = formatES(new Date(r.year, r.month - 1, 1), "MMMM yyyy");
                const tip =
                  `${monthName}: ${formatPesos(r.collectedCentavos)} de ${formatPesos(r.expectedCentavos)}` +
                  (r.collectedCentavos < r.expectedCentavos
                    ? `\nFaltan ${formatPesos(r.expectedCentavos - r.collectedCentavos)}`
                    : "");
                const side = index < 4 ? "left" : index >= rows.length - 4 ? "right" : undefined;
                return (
                  <div key={`${r.year}-${r.month}`} data-tip={tip} data-tip-side={side}>
                    <u style={{ height: `${outerPct}%` }}>
                      <i style={{ height: `${innerPct}%` }} />
                    </u>
                  </div>
                );
              })}
            </div>
            <div className="rm-bars__x">
              {rows.map((r) => (
                <span key={`${r.year}-${r.month}`}>
                  {formatES(new Date(r.year, r.month - 1, 1), "MMM")}
                  <b className="rm-money">{formatPesos(r.collectedCentavos)}</b>
                </span>
              ))}
            </div>
          </div>

          <div className="sr-only">
            <table>
              <caption>Cobrado y esperado por mes</caption>
              <thead>
                <tr>
                  <th scope="col">Mes</th>
                  <th scope="col">Cobrado</th>
                  <th scope="col">Esperado</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={`${r.year}-${r.month}`}>
                    <th scope="row">
                      {formatES(new Date(r.year, r.month - 1, 1), "MMMM yyyy")}
                    </th>
                    <td>{formatPesos(r.collectedCentavos)}</td>
                    <td>{formatPesos(r.expectedCentavos)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="rm-panel rm-panel--pad">
          <div className="rm-panel__head">
            <h2 className="rm-h2">Vencido por antigüedad</h2>
            <b className="rm-money rm-ink-danger">{formatPesos(overdueTotal)}</b>
          </div>
          <div className="rm-age">
            {overdueTotal === 0 ? (
              <p className="rm-muted">Nadie está atrasado.</p>
            ) : (
              buckets.map((b) => (
                <div className="rm-age__row" key={b.bucket}>
                  <span>
                    <b className="font-semibold">{AGING_LABELS[b.bucket]}</b>
                    {b.people > 0 && (
                      <>
                        {" "}
                        <span className="rm-muted">
                          {b.people} {b.people === 1 ? copy.customer : copy.customerPlural}
                        </span>
                      </>
                    )}
                  </span>
                  <b className={`rm-money ${b.centavos > 0 ? "" : "rm-muted"}`}>
                    {formatPesos(b.centavos)}
                  </b>
                  <div className="rm-age__bar">
                    <i style={{ width: `${(b.centavos / overdueTotal) * 100}%` }} />
                  </div>
                </div>
              ))
            )}
          </div>
        </section>

        <section className="rm-panel rm-panel--pad">
          <div className="rm-panel__head">
            <h2 className="rm-h2">Quién paga a tiempo</h2>
            <span className="rm-small rm-muted">Pagos a tiempo</span>
          </div>
          {punctual.length === 0 ? (
            <p className="rm-muted">Se llena cuando registres los primeros pagos.</p>
          ) : (
            <ul className="rm-punct">
              {punctual.map((p) => (
                <li key={p.id}>
                  <Link className="rm-row__name truncate" href={`/tenants/${p.id}`}>
                    {p.name}
                  </Link>
                  <span className="rm-meter">
                    <i style={{ width: `${p.percent}%` }} />
                  </span>
                  <span className="rm-num rm-muted text-right">{p.percent}%</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
