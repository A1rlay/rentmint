import Link from "next/link";
import Image from "next/image";
import Logo from "@/app/_components/logo";

type Feature = {
  eyebrow: string;
  title: string;
  description: string;
  bullets: string[];
  src: string;
  alt: string;
  width: number;
  height: number;
  reverse?: boolean;
};

const features: Feature[] = [
  {
    eyebrow: "Reportes",
    title: "Reportes de ingresos claros, mes a mes",
    description:
      "Visualiza cuánto has cobrado por inquilino a lo largo del año, tu promedio mensual y cuántos meses ya cerraste. Todo en un panel que se actualiza solo, sin fórmulas que mantener.",
    bullets: [
      "Gráfico de ingresos por inquilino, mes a mes",
      "Total anual y promedio mensual siempre a la vista",
      "Porcentaje de pagos a tiempo por inquilino",
    ],
    src: "/marketing/screenshot-reportes.png",
    alt: "Página de reportes de RentMind mostrando un gráfico de ingresos mensuales por inquilino y tarjetas con el total anual, el promedio mensual y el porcentaje de pagos a tiempo",
    width: 1917,
    height: 963,
  },
  {
    eyebrow: "Perfil del inquilino",
    title: "Toda la información de cada inquilino, a la mano",
    description:
      "Dirección, renta mensual, fecha de ingreso, día de pago y política de mora — sin abrir tres pestañas para reunir los datos de un solo inquilino.",
    bullets: [
      "Saldo pendiente siempre visible",
      "Política de mora y día de pago configurables",
      "Historial desde la fecha de ingreso",
    ],
    src: "/marketing/screenshot-detalle-inquilino.png",
    alt: "Encabezado del detalle de un inquilino en RentMind con su nombre, dirección, teléfono, renta mensual, fecha de ingreso, día de pago, política de mora y saldo pendiente",
    width: 917,
    height: 192,
    reverse: true,
  },
  {
    eyebrow: "Historial de pagos",
    title: "Un historial de pagos completo, de un vistazo",
    description:
      "Marca un pago como cobrado con un clic, revierte un error al instante, y consulta años de historial organizados por mes sin perder el orden.",
    bullets: [
      "Botones de un clic para cobrar o revertir un pago",
      "Vista por año y mes de todo el historial",
      "Marcas visuales para pagos a tiempo, tarde o pendientes",
    ],
    src: "/marketing/screenshot-historial-pagos.png",
    alt: "Cuadrícula de historial de pagos en RentMind organizada por año y mes, con botones de Cobrar y Revertir y marcas de meses pagados",
    width: 928,
    height: 850,
  },
  {
    eyebrow: "Recibos de servicios",
    title: "Adjunta y controla los recibos de servicios",
    description:
      "Agua, luz, gas — guarda cada recibo con su monto y estado de pago junto al inquilino correspondiente, con la imagen del comprobante a un clic de distancia.",
    bullets: [
      "Recibos agrupados por inquilino y servicio",
      "Estado de pago visible de inmediato",
      "Imagen del comprobante adjunta a cada recibo",
    ],
    src: "/marketing/screenshot-recibos.png",
    alt: "Sección de recibos de servicios en RentMind mostrando un recibo de agua con su monto, una insignia de pagado y la imagen del comprobante",
    width: 928,
    height: 410,
    reverse: true,
  },
  {
    eyebrow: "Contratos",
    title: "Contratos y documentos, organizados por inquilino",
    description:
      "Crea contratos y guarda cada documento importante en el mismo lugar donde ya gestionas los pagos, sin carpetas sueltas ni archivos perdidos.",
    bullets: [
      "Flujo guiado para crear un contrato",
      "Lista de documentos por inquilino",
      "Todo junto a los pagos y recibos del inquilino",
    ],
    src: "/marketing/screenshot-contrato.png",
    alt: "Pestaña de contrato y documentos en RentMind con la opción de crear contrato y una lista de documentos subidos",
    width: 929,
    height: 480,
  },
];

function BrowserFrame({
  children,
  className = "",
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`rounded-2xl border border-card-border bg-card shadow-lg overflow-hidden ${className}`}
    >
      <div className="flex items-center gap-1.5 px-4 py-3 border-b border-card-border bg-muted">
        <span className="w-2.5 h-2.5 rounded-full bg-destructive/60" aria-hidden="true" />
        <span className="w-2.5 h-2.5 rounded-full bg-warning/60" aria-hidden="true" />
        <span className="w-2.5 h-2.5 rounded-full bg-success/60" aria-hidden="true" />
      </div>
      {children}
    </div>
  );
}

export default function LandingPage() {
  const year = new Date().getFullYear();

  return (
    <div className="min-h-screen flex flex-col bg-background text-foreground">
      {/* Header */}
      <header className="border-b border-card-border px-4 sm:px-6 py-3 flex items-center justify-between sticky top-0 z-30 bg-background/90 backdrop-blur supports-[backdrop-filter]:bg-background/70">
        <Link href="/" className="flex items-center" aria-label="RentMind, inicio">
          <Logo className="h-9 w-auto sm:h-11" />
        </Link>
        <nav className="flex items-center gap-2 sm:gap-3" aria-label="Principal">
          <Link
            href="/login"
            className="rounded-lg px-3 py-2 text-sm font-medium text-muted-foreground hover:text-foreground transition-colors"
          >
            Iniciar sesión
          </Link>
          <Link
            href="/signup"
            className="rounded-lg bg-primary text-primary-foreground px-4 py-2 text-sm font-semibold hover:opacity-90 transition-opacity"
          >
            Crear cuenta
          </Link>
        </nav>
      </header>

      <main className="flex-1">
        {/* Hero */}
        <section className="px-4 sm:px-6 pt-14 sm:pt-20 pb-16 sm:pb-24">
          <div className="max-w-6xl mx-auto">
            <div className="max-w-2xl landing-fade-in">
              <span className="inline-flex items-center rounded-full border border-card-border bg-card px-3 py-1 text-xs font-medium text-muted-foreground">
                Para propietarios y administradores de propiedades
              </span>
              <h1 className="mt-5 text-4xl sm:text-5xl font-bold tracking-tight text-balance">
                Gestiona tus inquilinos y cobros sin hojas de cálculo
              </h1>
              <p className="mt-5 text-lg text-muted-foreground text-balance">
                RentMind centraliza inquilinos, pagos de renta, recibos de servicios y
                contratos en un solo lugar, para que sepas exactamente quién pagó, quién
                debe y qué sigue.
              </p>
              <div className="mt-8 flex flex-wrap items-center gap-3">
                <Link
                  href="/signup"
                  className="rounded-lg bg-primary text-primary-foreground px-5 py-3 text-sm font-semibold hover:opacity-90 transition-opacity"
                >
                  Crear cuenta gratis
                </Link>
                <Link
                  href="/login"
                  className="rounded-lg border border-card-border bg-card px-5 py-3 text-sm font-semibold hover:bg-muted transition-colors"
                >
                  Iniciar sesión
                </Link>
              </div>
              <p className="mt-4 text-sm text-muted-foreground">
                Sin tarjeta de crédito. Configúralo en minutos.
              </p>
            </div>

            <div className="mt-14 landing-fade-in landing-fade-in-delay-1">
              <BrowserFrame className="hover:shadow-xl transition-shadow duration-300">
                <Image
                  src="/marketing/screenshot-inquilinos.png"
                  alt="Panel principal de RentMind mostrando el resumen de cobro mensual y una lista de tarjetas de inquilinos con su renta, porcentaje de pagos a tiempo y la fecha del próximo pago"
                  width={1917}
                  height={963}
                  priority
                  sizes="(min-width: 1152px) 1152px, 100vw"
                  className="w-full h-auto"
                />
              </BrowserFrame>
            </div>
          </div>
        </section>

        {/* Feature sections */}
        <section className="px-4 sm:px-6 py-4">
          <div className="max-w-6xl mx-auto flex flex-col gap-20 sm:gap-28">
            {features.map((feature) => (
              <div
                key={feature.src}
                className={`flex flex-col ${
                  feature.reverse ? "lg:flex-row-reverse" : "lg:flex-row"
                } items-center gap-10 lg:gap-16`}
              >
                <div className="w-full lg:w-5/12">
                  <span className="text-sm font-semibold text-primary">
                    {feature.eyebrow}
                  </span>
                  <h2 className="mt-2 text-2xl sm:text-3xl font-bold tracking-tight text-balance">
                    {feature.title}
                  </h2>
                  <p className="mt-4 text-muted-foreground">{feature.description}</p>
                  <ul className="mt-5 space-y-2.5">
                    {feature.bullets.map((bullet) => (
                      <li key={bullet} className="flex items-start gap-2.5 text-sm">
                        <span
                          className="mt-1 h-1.5 w-1.5 rounded-full bg-primary shrink-0"
                          aria-hidden="true"
                        />
                        <span>{bullet}</span>
                      </li>
                    ))}
                  </ul>
                </div>
                <div className="w-full lg:w-7/12">
                  <BrowserFrame className="hover:shadow-xl transition-shadow duration-300">
                    <Image
                      src={feature.src}
                      alt={feature.alt}
                      width={feature.width}
                      height={feature.height}
                      loading="lazy"
                      sizes="(min-width: 1024px) 60vw, 100vw"
                      className="w-full h-auto"
                    />
                  </BrowserFrame>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Closing CTA */}
        <section className="px-4 sm:px-6 py-20 sm:py-28">
          <div className="max-w-4xl mx-auto text-center bg-card border border-card-border rounded-2xl shadow-sm px-6 sm:px-12 py-14">
            <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-balance">
              Empieza a organizar tus alquileres hoy
            </h2>
            <p className="mt-4 text-muted-foreground max-w-xl mx-auto">
              Crea tu cuenta gratis y ten a tus inquilinos, pagos, recibos y contratos
              organizados en un solo lugar desde el primer día.
            </p>
            <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
              <Link
                href="/signup"
                className="rounded-lg bg-primary text-primary-foreground px-5 py-3 text-sm font-semibold hover:opacity-90 transition-opacity"
              >
                Crear cuenta gratis
              </Link>
              <Link
                href="/login"
                className="rounded-lg border border-card-border px-5 py-3 text-sm font-semibold hover:bg-muted transition-colors"
              >
                Iniciar sesión
              </Link>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-card-border px-4 sm:px-6 py-8">
        <div className="max-w-6xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <Logo className="h-6 w-auto" />
            <span>© {year} RentMind</span>
          </div>
          <nav className="flex items-center gap-5 text-sm text-muted-foreground" aria-label="Pie de página">
            <Link href="/login" className="hover:text-foreground transition-colors">
              Iniciar sesión
            </Link>
            <Link href="/signup" className="hover:text-foreground transition-colors">
              Crear cuenta
            </Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}
