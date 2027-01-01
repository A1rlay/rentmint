import Link from "next/link";
import { signUp } from "@/app/(auth)/actions";
import AuthSide from "@/app/(auth)/_components/auth-side";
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
    <div className="rm-auth">
      <main className="rm-auth__form">
        <div>
          <Link href="/" aria-label="Ir al inicio de RentMind" className="rm-mark">
            <Logo className="h-12 w-auto" />
          </Link>
          <div>
            <h1 className="rm-h1">Crea tu cuenta</h1>
            <p className="rm-muted">
              Aprobamos cada cuenta a mano; normalmente toma unas horas en horario hábil.
            </p>
          </div>
          <form action={signUp}>
            {error && (
              <p role="alert" className="rm-error">
                {error}
              </p>
            )}
            <fieldset className="rm-picks">
              <legend className="rm-legend mb-2">¿Qué tipo de cuenta necesitas?</legend>
              {ACCOUNT_TYPES.map((t, i) => (
                <label key={t.value} className="rm-pick">
                  <input
                    type="radio"
                    name="businessType"
                    value={t.value}
                    required
                    defaultChecked={i === 0}
                  />
                  <span>
                    <span className="rm-row__name block">{t.label}</span>
                    <span className="rm-small rm-muted block">{t.hint}</span>
                  </span>
                </label>
              ))}
            </fieldset>

            <div className="rm-field">
              <label htmlFor="name">Nombre completo</label>
              <input
                id="name"
                name="name"
                type="text"
                required
                autoComplete="name"
                className="rm-input"
                placeholder="Juan Pérez"
              />
            </div>

            <div className="rm-field">
              <label htmlFor="businessName">
                Nombre del negocio <span className="rm-muted">(opcional)</span>
              </label>
              <input
                id="businessName"
                name="businessName"
                type="text"
                autoComplete="organization"
                className="rm-input"
                placeholder="Autos del Norte"
                aria-describedby="businessName-hint"
              />
              <p id="businessName-hint" className="rm-small rm-muted">
                Es el nombre que verán tus clientes en sus recibos, en su portal y en los avisos
                que les publiques. Si lo dejas vacío usamos tu nombre. Escríbelo bien: por ahora no
                se puede cambiar desde la app.
              </p>
            </div>

            <div className="rm-field">
              <label htmlFor="email">Correo electrónico</label>
              <input
                id="email"
                name="email"
                type="email"
                required
                autoComplete="email"
                className="rm-input"
                placeholder="tu@correo.com"
              />
            </div>

            <div className="rm-field">
              <label htmlFor="password">Contraseña</label>
              <input
                id="password"
                name="password"
                type="password"
                required
                autoComplete="new-password"
                minLength={8}
                className="rm-input"
                placeholder="Mínimo 8 caracteres"
              />
            </div>

            <button type="submit" className="rm-btn rm-btn--primary rm-btn--lg rm-btn--block">
              Crear mi cuenta
            </button>
          </form>
          <p className="rm-muted">
            ¿Ya tienes cuenta? <Link href="/login" className="rm-link">Iniciar sesión</Link>
          </p>
        </div>
      </main>
      <AuthSide />
    </div>
  );
}
