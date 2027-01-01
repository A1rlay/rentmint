import Link from "next/link";
import { RmIcon } from "@/app/_components/icons";
import LandingDemo from "@/app/_components/landing/demo";
import { formatPesos } from "@/lib/money";

const OVERDUE_NOTE = "rm-small rm-ink-danger";

const USES = [
  {
    title: "Rentas",
    body: "Casas, departamentos y locales. El pago se repite cada mes y el contrato te avisa antes de terminar.",
    label: `Depto 3 · ${formatPesos(920000)} al mes`,
    total: 12,
    paid: 7,
    late: 0,
  },
  {
    title: "Autos a crédito",
    body: "Pagos por semana o quincena, con abonos cuando el cliente no completa.",
    label: `Versa 2020 · ${formatPesos(145000)} a la semana`,
    total: 78,
    paid: 46,
    late: 1,
  },
  {
    title: "Terrenos",
    body: "Mensualidades largas. Sabes cuántas van y cuántas faltan.",
    label: `Lote 18 · ${formatPesos(320000)} al mes`,
    total: 48,
    paid: 21,
    late: 0,
  },
];

function trackState(index: number, paid: number, late: number): string {
  if (index < paid) return "paid";
  if (index < paid + late) return "late";
  if (index === paid + late) return "next";
  return "";
}

/** The mark of app/_components/logo.tsx, drawn inline so a link can carry the class. */
function MarkGlyph() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <rect className="rm-mark__stem" x="3.5" y="2.5" width="7" height="19" rx="3.5" />
      <circle className="rm-mark__coin" cx="17" cy="7.25" r="4.75" />
    </svg>
  );
}

export default function LandingPage() {
  return (
    <div className="rm-land">
      <a className="rm-skip" href="#inicio-main">
        Saltar al contenido
      </a>

      <header className="rm-wrap rm-lnav">
        <Link className="rm-mark" href="/" aria-label="RentMind, inicio">
          <MarkGlyph />
          RentMind
        </Link>
        <Link className="rm-btn rm-btn--quiet rm-lnav__in" href="/login">
          Iniciar sesión
        </Link>
        <Link className="rm-btn rm-btn--primary" href="/signup">
          Crear cuenta
        </Link>
      </header>

      <main id="inicio-main">
        <section className="rm-wrap rm-hero">
          <div className="rm-arrive">
            <h1 className="rm-display">Quién te debe, cuánto y desde cuándo.</h1>
            <p className="rm-lede">
              Para quien cobra rentas, autos a crédito o terrenos. Abres RentMind, ves a
              quién le toca hoy y le recuerdas por WhatsApp.
            </p>
            <div className="rm-hero__cta">
              <Link className="rm-btn rm-btn--primary rm-btn--lg" href="/signup">
                Crear mi cuenta
              </Link>
              <Link className="rm-btn rm-btn--line rm-btn--lg" href="/login">
                Iniciar sesión
              </Link>
            </div>
            <p className="rm-muted">Aprobamos cada cuenta a mano.</p>
          </div>
          <LandingDemo />
        </section>

        <section className="rm-wrap" style={{ paddingBottom: "var(--section-y)" }}>
          <h2 className="rm-title">De la fecha de pago al recibo</h2>
          <ol className="rm-steps">
            <li className="rm-step">
              <div className="rm-panel rm-panel--pad">
                <dl className="rm-kv">
                  <div>
                    <dt>Cuánto</dt>
                    <dd>{formatPesos(920000)}</dd>
                  </div>
                  <div>
                    <dt>Cada cuándo</dt>
                    <dd>Cada mes, el día 1</dd>
                  </div>
                  <div>
                    <dt>Hasta</dt>
                    <dd>31 dic 2027</dd>
                  </div>
                </dl>
              </div>
              <h3>
                <span className="rm-step__n">1</span>Anotas el acuerdo
              </h3>
              <p>
                Cuánto te pagan y cada cuándo: por semana, quincena o mes. El calendario de
                pagos se arma solo.
              </p>
            </li>
            <li className="rm-step">
              <div className="rm-panel rm-panel--pad">
                <div className="rm-claim__who">
                  <span className="rm-avatar">RC</span>
                  <div className="min-w-0 flex-1">
                    <b className="rm-row__name">Roberto Cantú</b>
                    <span className={OVERDUE_NOTE}>Venció hace 12 días</span>
                  </div>
                  <span className="rm-btn rm-btn--line">
                    <RmIcon name="chat" />
                    Recordar
                  </span>
                </div>
              </div>
              <h3>
                <span className="rm-step__n">2</span>Ves a quién cobrarle hoy
              </h3>
              <p>
                Primero los vencidos, luego los de hoy y los de la semana. El mensaje de
                WhatsApp ya lleva el monto y tus datos para pagar.
              </p>
            </li>
            <li className="rm-step">
              <div className="rm-panel rm-panel--pad">
                <div className="rm-claim__who">
                  <span
                    className="rm-check"
                    style={{ width: "var(--s-10)", height: "var(--s-10)" }}
                  >
                    <RmIcon name="listo" />
                  </span>
                  <div className="flex-1">
                    <b className="rm-row__name rm-money">{formatPesos(920000)}</b>
                    <span className="rm-small rm-muted">Ana Sofía Morales · Enero</span>
                  </div>
                  <span className="rm-link">Recibo PDF</span>
                </div>
              </div>
              <h3>
                <span className="rm-step__n">3</span>Registras el pago
              </h3>
              <p>
                Completo o en abonos. Sale un recibo en PDF que puedes mandar al momento.
              </p>
            </li>
          </ol>
        </section>

        <section className="rm-wrap" style={{ paddingBottom: "var(--section-y)" }}>
          <h2 className="rm-title">Un mismo calendario para tres negocios</h2>
          <ul className="rm-for">
            {USES.map((use) => (
              <li key={use.title}>
                <h3>{use.title}</h3>
                <p>{use.body}</p>
                <div>
                  <p className="rm-between mb-2 max-w-160">
                    <b className="font-semibold text-foreground">{use.label}</b>
                    <span className="rm-small rm-num rm-muted">
                      {use.paid} de {use.total}
                    </span>
                  </p>
                  <div className="rm-track" aria-hidden="true">
                    {Array.from({ length: use.total }, (_, i) => (
                      <i key={i} data-s={trackState(i, use.paid, use.late)} />
                    ))}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </section>

        <section className="rm-band">
          <div className="rm-wrap rm-band__grid">
            <div className="rm-band__copy">
              <h2 className="rm-title">Tu cliente abre un enlace y ya sabe cuánto te debe</h2>
              <p className="rm-lede">
                Sin descargar nada ni crear cuenta. Tú se lo mandas por WhatsApp.
              </p>
              <ul className="rm-band__list">
                <li>
                  <strong>Cómo pagarte</strong>
                  <p>Tu banco, tu nombre y tu CLABE, con un botón para copiarla.</p>
                </li>
                <li>
                  <strong>Ya pagué</strong>
                  <p>Te avisa con monto, fecha y referencia. Tú confirmas si te llegó.</p>
                </li>
                <li>
                  <strong>Sus recibos</strong>
                  <p>Cada pago registrado queda ahí, con su PDF.</p>
                </li>
              </ul>
            </div>
            <div className="rm-phone" aria-hidden="true" inert>
              <div className="rm-phone__screen">
                <div className="rm-portal__in">
                  <div className="rm-between" style={{ alignItems: "center" }}>
                    <span className="rm-mark">
                      <MarkGlyph />
                      RentMind
                    </span>
                  </div>
                  <div className="rm-stack">
                    <section className="rm-panel rm-due">
                      <p className="rm-muted">Hola, Jorge. Debes</p>
                      <strong className="rm-fig">{formatPesos(1700000)}</strong>
                      <ul className="rm-due__list">
                        <li>
                          <span>Renta de noviembre</span>
                          <span>
                            <b className="rm-money">{formatPesos(850000)}</b>
                            <br />
                            <span className={OVERDUE_NOTE}>Venció el 28 nov</span>
                          </span>
                        </li>
                        <li>
                          <span>Renta de diciembre</span>
                          <span>
                            <b className="rm-money">{formatPesos(850000)}</b>
                            <br />
                            <span className={OVERDUE_NOTE}>Venció el 28 dic</span>
                          </span>
                        </li>
                      </ul>
                      <p className="rm-muted">
                        La de enero vence el 28:{" "}
                        <span className="rm-money">{formatPesos(850000)}</span>
                      </p>
                    </section>
                    <section className="rm-panel rm-panel--pad">
                      <h2 className="rm-h2 mb-4">Cómo pagar</h2>
                      <dl className="rm-kv">
                        <div>
                          <dt>Banco</dt>
                          <dd>BBVA</dd>
                        </div>
                        <div>
                          <dt>A nombre de</dt>
                          <dd>Mariana Treviño Garza</dd>
                        </div>
                      </dl>
                      <div className="rm-clabe">
                        <div>
                          <span className="rm-small rm-muted">CLABE</span>
                          <b className="rm-num">012 180 01234567891 1</b>
                        </div>
                        <button type="button" className="rm-btn rm-btn--primary">
                          Copiar
                        </button>
                      </div>
                      <p
                        className="rm-small rm-muted"
                        style={{ margin: "var(--s-3) 0 var(--s-4)" }}
                      >
                        Pon “Depto 2” en el concepto.
                      </p>
                      <button
                        type="button"
                        className="rm-btn rm-btn--line rm-btn--lg rm-btn--block"
                      >
                        Ya pagué
                      </button>
                    </section>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section className="rm-wrap rm-close">
          <h2 className="rm-display">Empieza con tu próximo cobro.</h2>
          <div>
            <p className="rm-lede" style={{ margin: "0 0 var(--s-6)" }}>
              Aprobamos cada cuenta a mano. Crea la tuya y empieza cuando esté lista.
            </p>
            <Link className="rm-btn rm-btn--primary rm-btn--lg" href="/signup">
              Crear mi cuenta
            </Link>
          </div>
        </section>
      </main>

      <footer className="rm-wrap">
        <div className="rm-foot">
          <Link className="rm-mark" href="/">
            <MarkGlyph />
            RentMind
          </Link>
          <Link href="/login">Iniciar sesión</Link>
          <Link href="/signup">Crear cuenta</Link>
          <span>© 2027 RentMind</span>
        </div>
      </footer>
    </div>
  );
}
