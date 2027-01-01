import Link from "next/link";
import { signIn } from "@/app/(auth)/actions";
import AuthSide from "@/app/(auth)/_components/auth-side";
import Logo from "@/app/_components/logo";

type Props = { searchParams: Promise<{ error?: string }> };

export default async function LoginPage({ searchParams }: Props) {
  const { error } = await searchParams;

  return (
    <div className="rm-auth">
      <main className="rm-auth__form">
        <div>
          <Link href="/" aria-label="Ir al inicio de RentMind" className="rm-mark">
            <Logo className="h-12 w-auto" />
          </Link>
          <div>
            <h1 className="rm-h1">Inicia sesión</h1>
            <p className="rm-muted">Entra para ver a quién le toca hoy.</p>
          </div>
          <form action={signIn}>
            {error && (
              <p role="alert" className="rm-error">
                {error}
              </p>
            )}
            <div className="rm-field">
              <label htmlFor="email">Correo</label>
              <input
                id="email"
                name="email"
                type="email"
                required
                autoComplete="email"
                className="rm-input"
                placeholder="tu@correo.com"
                data-testid="email-input"
              />
            </div>
            <div className="rm-field">
              <label htmlFor="password">Contraseña</label>
              <input
                id="password"
                name="password"
                type="password"
                required
                autoComplete="current-password"
                className="rm-input"
                data-testid="password-input"
              />
            </div>
            <button type="submit" className="rm-btn rm-btn--primary rm-btn--lg rm-btn--block">
              Entrar
            </button>
          </form>
          <p className="rm-muted">
            ¿Aún no tienes cuenta? <Link href="/signup" className="rm-link">Crear cuenta</Link>
          </p>
        </div>
      </main>
      <AuthSide />
    </div>
  );
}
