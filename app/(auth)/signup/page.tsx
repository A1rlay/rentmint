import Link from "next/link";
import { signUp } from "@/app/(auth)/actions";
import Logo from "@/app/_components/logo";

type Props = { searchParams: Promise<{ error?: string }> };

/**
 * The account type picked here seeds the organization's enabled modules and
 * the copy used throughout the app. It is a native radio fieldset rather
 * than a JS widget so the form still submits with scripting unavailable.
 */
const ACCOUNT_TYPES = [
  {
    value: "LANDLORD",
    label: "Rento mi propiedad",
    hint: "Casas o departamentos en renta, con cobro mensual.",
  },
  {
    value: "PROPERTY_MANAGER",
    label: "Administro propiedades de terceros",
    hint: "Varias propiedades y varios propietarios.",
  },
  {
    value: "CAR_DEALER",
    label: "Vendo autos a crédito",
    hint: "Financiamiento propio, pagos semanales o quincenales.",
  },
  {
    value: "REAL_ESTATE",
    label: "Inmobiliaria",
    hint: "Venta o renta de inmuebles, con o sin financiamiento.",
  },
  {
    value: "OTHER",
    label: "Otro",
    hint: "Cualquier cobro recurrente a clientes.",
  },
] as const;

export default async function SignupPage({ searchParams }: Props) {
  const { error } = await searchParams;

  return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-muted px-4 py-10">

      <div className="w-full max-w-lg bg-card border border-card-border rounded-2xl shadow-sm p-8 space-y-6">
        <div className="text-center space-y-2">
          <div className="flex justify-center">
            <Link
              href="/"
              aria-label="Ir al inicio de RentMind"
              className="rounded-lg transition-opacity hover:opacity-70 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--ring)]"
            >
              <Logo className="h-12 w-auto" />
            </Link>
          </div>
          <p className="text-sm text-muted-foreground">
            Crea tu cuenta para empezar a dar seguimiento a tus clientes y sus pagos.
          </p>
        </div>

        {error && (
          <div className="rounded-lg border alert-error px-4 py-3 text-sm" role="alert">
            {error}
          </div>
        )}

        <form action={signUp} className="space-y-5">
          <fieldset className="space-y-2">
            <legend className="text-sm font-medium text-foreground mb-2">
              ¿Qué tipo de cuenta necesitas?
            </legend>
            <div className="space-y-2">
              {ACCOUNT_TYPES.map((t, i) => (
                <label
                  key={t.value}
                  className="flex gap-3 items-start rounded-lg border border-card-border bg-background px-3 py-3 cursor-pointer hover:border-primary transition-colors has-[:checked]:border-primary has-[:checked]:bg-muted"
                >
                  <input
                    type="radio"
                    name="businessType"
                    value={t.value}
                    required
                    defaultChecked={i === 0}
                    className="mt-1 accent-[var(--primary)]"
                  />
                  <span className="space-y-0.5">
                    <span className="block text-sm font-medium text-foreground">
                      {t.label}
                    </span>
                    <span className="block text-xs text-muted-foreground">{t.hint}</span>
                  </span>
                </label>
              ))}
            </div>
          </fieldset>

          <div className="space-y-1">
            <label htmlFor="name" className="text-sm font-medium text-foreground">
              Nombre completo
            </label>
            <input
              id="name"
              name="name"
              type="text"
              required
              autoComplete="name"
              className="w-full rounded-lg border border-card-border bg-background px-3 py-2 text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary"
              placeholder="Juan Pérez"
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="businessName" className="text-sm font-medium text-foreground">
              Nombre del negocio{" "}
              <span className="font-normal text-muted-foreground">(opcional)</span>
            </label>
            <input
              id="businessName"
              name="businessName"
              type="text"
              autoComplete="organization"
              className="w-full rounded-lg border border-card-border bg-background px-3 py-2 text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary"
              placeholder="Autos del Norte"
            />
            <p className="text-xs text-muted-foreground">
              Es el nombre que verán tus clientes en sus recibos, en su portal y en los avisos
              que les publiques. Si lo dejas vacío usamos tu nombre. Escríbelo bien: por ahora no
              se puede cambiar desde la app.
            </p>
          </div>

          <div className="space-y-1">
            <label htmlFor="email" className="text-sm font-medium text-foreground">
              Correo electrónico
            </label>
            <input
              id="email"
              name="email"
              type="email"
              required
              autoComplete="email"
              className="w-full rounded-lg border border-card-border bg-background px-3 py-2 text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary"
              placeholder="tu@correo.com"
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="password" className="text-sm font-medium text-foreground">
              Contraseña
            </label>
            <input
              id="password"
              name="password"
              type="password"
              required
              autoComplete="new-password"
              minLength={8}
              className="w-full rounded-lg border border-card-border bg-background px-3 py-2 text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary"
              placeholder="Mínimo 8 caracteres"
            />
          </div>

          <button
            type="submit"
            className="w-full rounded-lg bg-primary text-primary-foreground py-3 text-sm font-semibold hover:opacity-90 transition-opacity"
          >
            Crear cuenta
          </button>

          <p className="text-xs text-center text-muted-foreground">
            Revisamos cada cuenta a mano antes de activarla; normalmente toma unas horas en
            horario hábil. Mientras tanto podrás entrar y ver en qué va.
          </p>
        </form>

        <div className="border-t border-card-border pt-5 text-center">
          <p className="text-sm text-muted-foreground">¿Ya tienes cuenta?</p>
          <Link href="/login" className="mt-2 inline-flex w-full items-center justify-center rounded-lg border border-card-border px-4 py-3 text-sm font-semibold text-primary hover:bg-muted transition-colors">
            Iniciar sesión
          </Link>
        </div>
      </div>
    </div>
  );
}
