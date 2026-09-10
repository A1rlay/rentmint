import Link from "next/link";
import { signIn } from "@/app/(auth)/actions";
import Logo from "@/app/_components/logo";

type Props = { searchParams: Promise<{ error?: string }> };

export default async function LoginPage({ searchParams }: Props) {
  const { error } = await searchParams;

  return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-muted px-4 py-10">

      <div className="w-full max-w-sm bg-card border border-card-border rounded-2xl shadow-sm p-8 space-y-6">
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
          <p className="text-sm text-muted-foreground">Inicia sesión en tu cuenta</p>
        </div>

        {error && (
          <div className="rounded-lg border alert-error px-4 py-3 text-sm">
            {error}
          </div>
        )}

        <form action={signIn} className="space-y-4">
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
              data-testid="email-input"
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
              autoComplete="current-password"
              className="w-full rounded-lg border border-card-border bg-background px-3 py-2 text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary"
              placeholder="••••••••"
              data-testid="password-input"
            />
          </div>

          <button
            type="submit"
            className="w-full rounded-lg bg-primary text-primary-foreground py-3 text-sm font-semibold hover:opacity-90 transition-opacity"
          >
            Iniciar sesión
          </button>
        </form>

        {/* Was a 19px inline link inside a sentence — the smallest target on
            the screen doing the second-most-important job on it. The sentence
            stays as context; the control is its own full-width button. */}
        <div className="border-t border-card-border pt-5 text-center">
          <p className="text-sm text-muted-foreground">¿Todavía no tienes cuenta?</p>
          <Link href="/signup" className="mt-2 inline-flex w-full items-center justify-center rounded-lg border border-card-border px-4 py-3 text-sm font-semibold text-primary hover:bg-muted transition-colors">
            Crear cuenta
          </Link>
        </div>
      </div >
    </div >
  );
}
