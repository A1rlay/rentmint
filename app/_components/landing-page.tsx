import Link from "next/link";

import "@/app/landing.css";

import { marketingFontVars } from "@/app/_components/marketing/fonts";
import PublicScripts from "@/app/_components/marketing/public-scripts";
import { MarketingFooter, MarketingHeader } from "@/app/_components/marketing/chrome";
import { CarteraCard, PortalPeek, ScheduleStrip, RENT_CELLS, Bullet } from "@/app/_components/marketing/ledger";
import { PortalPhone } from "@/app/_components/marketing/portal-phone";
import Tabs from "@/app/_components/marketing/tabs";
import {
  PANELS,
  VERTICAL_TABS,
  VerticalPanel,
} from "@/app/_components/marketing/vertical-panels";
import {
  IconArrow,
  IconBell,
  IconChart,
  IconDoc,
  IconDownload,
  IconReceipt,
  IconShield,
  enter,
  reveal,
} from "@/app/_components/marketing/ui";

/**
 * The public face.
 *
 * Rendering strategy: a static server component. Nothing on this page is
 * personalised or fresh — app/page.tsx redirects an authenticated visitor to
 * the dashboard before this ever renders — so the whole thing prerenders and
 * the only JavaScript that reaches the browser is the ~1KB inline enhancement
 * script plus the tab shell. Every figure, schedule and device below is
 * markup, not a screenshot.
 *
 * Art direction is documented at the top of app/landing.css.
 */

const STEPS = [
  {
    title: "Carga tu cartera",
    body: "Nombre del cliente, cuánto paga y cada cuándo. RentMind arma el calendario completo, desde el primer pago hasta el último.",
  },
  {
    title: "Marca lo que ya cobraste",
    body: "Un toque cuando te pagan. Si te equivocas, lo reviertes en el mismo lugar — y el movimiento queda asentado con su fecha.",
  },
  {
    title: "Comparte la liga",
    body: "Tu cliente abre su estado de cuenta sin instalar nada ni crear contraseña. Dejas de contestar la misma pregunta cada mes.",
  },
] as const;

const CAPABILITIES = [
  {
    icon: <IconBell className="h-5 w-5" />,
    title: "Recordatorios listos",
    body: "Un mensaje ya redactado con el monto y la fecha. Tú decides a quién y cuándo mandarlo.",
  },
  {
    icon: <IconReceipt className="h-5 w-5" />,
    title: "Recibos y comprobantes",
    body: "Genera el recibo de un pago con el nombre de tu negocio, y guarda los recibos de agua, luz y gas junto al cliente que corresponde.",
  },
  {
    icon: <IconDoc className="h-5 w-5" />,
    title: "Contratos y documentos",
    body: "El contrato y los papeles de cada cliente viven donde ya están sus pagos, no en una carpeta suelta.",
  },
  {
    icon: <IconChart className="h-5 w-5" />,
    title: "Reportes del año",
    body: "Cuánto cobraste por cliente, mes a mes, y qué tan puntual es cada quien.",
  },
] as const;

const TRUST = [
  {
    icon: <IconShield className="h-5 w-5" />,
    title: "Aprobamos cada cuenta a mano",
    body: "No entra cualquiera. Revisamos cada solicitud una por una y te escribimos el mismo día hábil.",
  },
  {
    icon: <IconDownload className="h-5 w-5" />,
    title: "Tus registros son tuyos",
    body: "Exporta tu cartera y el historial de cualquier cliente en CSV o PDF cuando se te dé la gana.",
  },
  {
    icon: <IconDoc className="h-5 w-5" />,
    title: "Todo movimiento queda asentado",
    body: "Cada cobro, cada reverso y cada cambio de contrato queda con fecha y autor. Nada se borra en silencio.",
  },
] as const;

export default function LandingPage() {
  const year = new Date().getFullYear();

  return (
    <div className={`mk relative flex min-h-screen flex-col bg-bg ${marketingFontVars}`}>
      <PublicScripts />
      <MarketingHeader />

      <main className="flex-1">
        {/* ── Hero ─────────────────────────────────────────────────────── */}
        <section className="mk-rules relative overflow-hidden">
          <div className="mk-container pt-14 pb-20 sm:pt-20 sm:pb-28">
            <div className="grid items-center gap-14 lg:grid-cols-[minmax(0,1fr)_minmax(0,30rem)] lg:gap-16">
              <div className="max-w-2xl">
                <p className="mk-pill mk-enter" {...enter(0)}>
                  <span
                    aria-hidden="true"
                    className="h-1.5 w-1.5 rounded-full"
                    style={{ background: "var(--brand-solid)" }}
                  />
                  Para arrendadores, agencias automotrices e inmobiliarias
                </p>

                {/* Two lines, two beats. The H1 uses opacity + translate rather
                    than a clip wipe so the LCP text paints on the animation's
                    first frame instead of being clipped out of measurement. */}
                <h1 className="mk-display mt-6">
                  <span className="block mk-enter" {...enter(60)}>
                    Tus clientes y sus pagos,
                  </span>
                  <span className="block mk-enter" {...enter(160)}>
                    bajo control.
                  </span>
                </h1>

                <p className="mk-lead mt-6 max-w-xl mk-enter" {...enter(260)}>
                  RentMind lleva la cuenta de quién te debe, cuánto falta y cuándo toca
                  — ya sea una renta mensual o un crédito a 48 meses. Tú cobras;
                  nosotros llevamos el registro.
                </p>

                <div className="mk-cta-row mt-8 mk-enter" {...enter(340)}>
                  <Link href="/signup" className="mk-btn mk-btn--primary mk-btn--lg">
                    Crear mi cuenta
                    <IconArrow className="h-4 w-4" />
                  </Link>
                  <Link href="/login" className="mk-btn mk-btn--quiet mk-btn--lg">
                    Iniciar sesión
                  </Link>
                </div>

                <p className="mk-fine mt-5 flex items-start gap-2 mk-enter" {...enter(420)}>
                  <IconShield className="h-4 w-4 mt-px shrink-0 text-brand-text" />
                  Aprobamos cada cuenta a mano. Te escribimos el mismo día hábil.
                </p>
              </div>

              <div className="mk-bloom-wrap relative mk-enter-card" {...enter(240)}>
                <CarteraCard />
                <div className="hidden sm:block absolute -bottom-12 -left-8 lg:-left-14">
                  <PortalPeek />
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* ── Verticals ────────────────────────────────────────────────── */}
        <section id="verticales" className="mk-section border-t border-line bg-bg-elevated">
          <div className="mk-container">
            <div className="max-w-3xl">
              <p className="mk-eyebrow" {...reveal(0)}>Para quién es</p>
              <h2 className="mk-h2 mk-write mt-4" {...reveal(80)}>
                Un arrendador, una agencia y una inmobiliaria hacen lo mismo.
              </h2>
              <p className="mk-lead mt-5" {...reveal(200)}>
                Cobran a plazos y necesitan saber quién va al corriente. Lo que
                cambia es la forma del plan — no la herramienta. Míralos lado a
                lado.
              </p>
            </div>

            <div className="mt-10" {...reveal(120)}>
              <Tabs
                label="Tipo de negocio"
                tabs={VERTICAL_TABS}
                panels={PANELS.map((panel) => (
                  <VerticalPanel key={panel.id} panel={panel} />
                ))}
              />
            </div>
          </div>
        </section>

        {/* ── How it works ─────────────────────────────────────────────── */}
        <section id="como-funciona" className="mk-section mk-rules border-t border-line">
          <div className="mk-container">
            <div className="max-w-3xl">
              <p className="mk-eyebrow" {...reveal(0)}>En tres pasos</p>
              <h2 className="mk-h2 mk-write mt-4" {...reveal(80)}>
                Cárgalo una vez. Después solo marcas quién ya pagó.
              </h2>
            </div>

            <ol className="mt-12 grid gap-6 md:grid-cols-3 list-none">
              {STEPS.map((step, i) => (
                <li
                  key={step.title}
                  className="mk-card mk-lift relative p-6 pt-9"
                  {...reveal(i * 110)}
                >
                  {/* The number sits proud of the card — the page's only badge
                      that breaks its own container. */}
                  <span className="mk-step__num absolute -top-5 left-6" aria-hidden="true">
                    {i + 1}
                  </span>
                  <h3 className="mk-h3">{step.title}</h3>
                  <p className="mk-body mt-2.5 text-[0.9375rem]">{step.body}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* ── Capabilities ─────────────────────────────────────────────── */}
        <section className="mk-section border-t border-line bg-bg-elevated">
          <div className="mk-container">
            <div className="max-w-3xl">
              <p className="mk-eyebrow" {...reveal(0)}>Lo que hace por ti</p>
              <h2 className="mk-h2 mk-write mt-4" {...reveal(80)}>
                El trabajo aburrido, hecho.
              </h2>
            </div>

            <div className="mt-10 grid gap-5 lg:grid-cols-3">
              {/* Deliberately unequal weight: one tile carries the argument,
                  the rest support it. Uniform cards were the old page's
                  problem. */}
              <article className="mk-card mk-lift lg:col-span-2 lg:row-span-2 p-6 sm:p-8 flex flex-col" {...reveal(0)}>
                <h3 className="mk-h3">El calendario se arma solo</h3>
                <p className="mk-body mt-3 max-w-lg">
                  Dinos el monto y cada cuándo se paga. RentMind genera cada
                  vencimiento del plan, aplica tu política de mora y te dice quién
                  sigue. Una renta mensual, quincenas o 120 mensualidades: mismo
                  calendario, distinta cadencia.
                </p>

                <div className="mt-7 rounded-[var(--radius-lg)] border border-line bg-surface-inset p-4">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <p className="text-[0.75rem] font-semibold">Renta mensual · 2026</p>
                    <p className="mk-num mk-fine">$47,700.00 de $63,600.00</p>
                  </div>
                  <div className="mt-3">
                    <ScheduleStrip
                      cells={RENT_CELLS}
                      columns={12}
                      label="Calendario de 12 meses: 9 pagados, uno con atraso, octubre es el siguiente y quedan 2 pendientes."
                      reveal
                    />
                  </div>
                </div>

                <ul className="mt-7 space-y-2.5 list-none">
                  <Bullet>Cada vencimiento con su fecha, hasta el último pago</Bullet>
                  <Bullet>Mora calculada con la política que tú definas</Bullet>
                  <Bullet>Saldo y pagos restantes siempre a la vista</Bullet>
                </ul>
              </article>

              {CAPABILITIES.map((cap, i) => (
                <article
                  key={cap.title}
                  className="mk-card mk-lift p-6"
                  {...reveal(60 + i * 70)}
                >
                  <span
                    className="grid place-items-center h-10 w-10 rounded-[var(--radius-lg)] border border-brand-tint-line bg-brand-tint text-brand-text"
                    style={{ borderColor: "var(--brand-tint-line)" }}
                    aria-hidden="true"
                  >
                    {cap.icon}
                  </span>
                  <h3 className="mk-h3 mt-4">{cap.title}</h3>
                  <p className="mk-body mt-2 text-[0.9375rem]">{cap.body}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* ── Customer portal (the page turns over) ────────────────────── */}
        <section className="mk-ink mk-on-ink mk-section">
          <div className="mk-container">
            <div className="grid items-center gap-12 lg:grid-cols-[minmax(0,1fr)_auto] lg:gap-20">
              <div className="max-w-xl">
                <p className="mk-eyebrow" {...reveal(0)}>Portal del cliente</p>
                <h2 className="mk-h2 mk-write mt-4" {...reveal(80)}>
                  Tus clientes dejan de preguntarte cuánto deben.
                </h2>
                <p className="mk-lead mt-5" {...reveal(180)}>
                  Cada cliente recibe una liga privada. Ahí ve su saldo, su próximo
                  pago y todo lo que ya pagó — sin app, sin contraseña, desde el
                  teléfono que ya trae en la mano.
                </p>
                <ul className="mt-7 space-y-3 list-none" {...reveal(240)}>
                  {[
                    "Saldo y próximo pago siempre al día",
                    "Historial completo, pago por pago",
                    "Comprobantes que puede guardar o imprimir",
                  ].map((item) => (
                    <li key={item} className="flex items-start gap-3">
                      <span
                        aria-hidden="true"
                        className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full"
                        style={{ background: "var(--mk-ink-accent)" }}
                      />
                      <span className="text-[0.9375rem]" style={{ color: "var(--mk-ink-fg)" }}>
                        {item}
                      </span>
                    </li>
                  ))}
                </ul>
                <p className="mk-fine mt-7 max-w-md">
                  La liga es la credencial: nadie más ve la cuenta de tu cliente, y
                  tú puedes revocarla cuando quieras.
                </p>
              </div>

              <div className="justify-self-center" {...reveal(160)}>
                <PortalPhone />
              </div>
            </div>
          </div>
        </section>

        {/* ── Trust ────────────────────────────────────────────────────── */}
        <section className="mk-section border-t border-line">
          <div className="mk-container">
            <div className="max-w-3xl">
              <p className="mk-eyebrow" {...reveal(0)}>Antes de confiarnos tus cuentas</p>
              <h2 className="mk-h2 mk-write mt-4" {...reveal(80)}>
                Llevar el registro de dinero ajeno se toma en serio.
              </h2>
            </div>

            <dl className="mt-12 grid gap-x-10 gap-y-8 md:grid-cols-3">
              {TRUST.map((item, i) => (
                <div key={item.title} {...reveal(i * 90)}>
                  <span className="text-brand-text" aria-hidden="true">{item.icon}</span>
                  <dt className="mk-h3 mt-3">{item.title}</dt>
                  <dd className="mk-body mt-2 text-[0.9375rem]">{item.body}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>

        {/* ── Closing ──────────────────────────────────────────────────── */}
        <section className="mk-rules border-t border-line">
          <div className="mk-container py-[var(--mk-section)]">
            <div className="mx-auto max-w-2xl text-center">
              <h2 className="mk-display" {...reveal(0)}>
                Empieza a llevar tu cartera hoy.
              </h2>
              <p className="mk-lead mt-6" {...reveal(120)}>
                Rentas, financiamiento de autos o venta de inmuebles a plazos: tus
                clientes, sus contratos y cada pago en un solo lugar desde el primer
                día.
              </p>
              <div
                className="mk-cta-row mt-9 justify-center"
                {...reveal(200)}
              >
                <Link href="/signup" className="mk-btn mk-btn--primary mk-btn--lg">
                  Crear mi cuenta
                  <IconArrow className="h-4 w-4" />
                </Link>
                <Link href="/login" className="mk-btn mk-btn--quiet mk-btn--lg">
                  Iniciar sesión
                </Link>
              </div>
              <p className="mk-fine mt-6">
                Aprobamos cada cuenta a mano. Te escribimos el mismo día hábil.
              </p>
            </div>
          </div>
        </section>
      </main>

      <MarketingFooter year={year} />
    </div>
  );
}
