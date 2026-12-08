import Link from "next/link";
import { IconArrowLeft } from "@/app/_components/icons";
import { ThemePicker } from "@/app/_components/theme-toggle";
import { requireApprovedSession } from "@/lib/session";
import { copyFor } from "@/lib/verticals";
import { signOut } from "@/app/(auth)/actions";
import { updateName, changePassword } from "./actions";

type Props = {
  searchParams: Promise<{ error?: string; success?: string }>;
};

const INPUT =
  "w-full rounded-lg border border-card-border bg-background px-3 py-2 text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary";

const SECTION = "app-card p-6 space-y-4";

export default async function SettingsPage({ searchParams }: Props) {
  const session = await requireApprovedSession();
  const copy = copyFor(session.org.businessType);
  const { user } = session;
  const { error, success } = await searchParams;

  return (
    <div className="max-w-lg mx-auto space-y-6">
      <Link
          href="/dashboard"
          className="inline-flex items-center gap-1.5 -ml-2 px-2 min-h-11 rounded-lg text-sm text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
        >
          <IconArrowLeft className="h-4 w-4" />
          Inicio
        </Link>

      {/* Identity */}
      <div className="flex items-center gap-4 py-2">
        <div className="w-16 h-16 rounded-full bg-primary text-primary-foreground flex items-center justify-center text-2xl font-bold flex-shrink-0 select-none">
          {user.name.charAt(0).toUpperCase()}
        </div>
        <div>
          <p className="text-lg font-bold text-foreground">{user.name}</p>
          <p className="text-sm text-muted-foreground">{user.email}</p>
        </div>
      </div>

      {/* Feedback */}
      {error && (
        <div role="alert" className="rounded-lg border alert-error px-4 py-3 text-sm">
          {error}
        </div>
      )}
      {success === "name" && (
        <div role="status" className="rounded-lg border badge-paid px-4 py-3 text-sm">
          Nombre actualizado.
        </div>
      )}
      {success === "password" && (
        <div role="status" className="rounded-lg border badge-paid px-4 py-3 text-sm">
          Contraseña cambiada. Se cerró la sesión en tus otros dispositivos.
        </div>
      )}

      {/* Update name */}
      <div className={SECTION}>
        <h2 className="app-title text-base text-foreground">Tu nombre</h2>
        <form action={updateName} className="space-y-3">
          <div className="space-y-1">
            <label htmlFor="settings-name" className="text-sm font-medium text-foreground">
              Nombre completo
            </label>
            <input
              id="settings-name"
              name="name"
              type="text"
              required
              autoComplete="name"
              defaultValue={user.name}
              aria-describedby="settings-name-hint"
              className={INPUT}
            />
            <p id="settings-name-hint" className="text-xs text-muted-foreground">
              Es tu nombre personal y aparece en los recibos que imprimes. En su portal, tus{" "}
              {copy.customerPlural} ven el nombre de tu negocio: «{session.org.name}».
            </p>
          </div>
          <button
            type="submit"
            className="rounded-lg bg-primary text-primary-foreground px-5 py-2 text-sm font-semibold hover:opacity-90 transition-opacity"
          >
            Guardar nombre
          </button>
        </form>
      </div>

      {/* Change password */}
      <div className={SECTION}>
        <h2 className="app-title text-base text-foreground">Cambiar contraseña</h2>
        <form action={changePassword} className="space-y-3">
          <div className="space-y-1">
            <label htmlFor="settings-current-password" className="text-sm font-medium text-foreground">
              Contraseña actual
            </label>
            <input
              id="settings-current-password"
              name="currentPassword"
              type="password"
              required
              autoComplete="current-password"
              className={INPUT}
            />
          </div>
          <div className="space-y-1">
            <label htmlFor="settings-new-password" className="text-sm font-medium text-foreground">
              Nueva contraseña
            </label>
            <input
              id="settings-new-password"
              name="newPassword"
              type="password"
              required
              minLength={8}
              autoComplete="new-password"
              placeholder="Mínimo 8 caracteres"
              className={INPUT}
            />
          </div>
          <div className="space-y-1">
            <label htmlFor="settings-confirm-password" className="text-sm font-medium text-foreground">
              Repite la nueva contraseña
            </label>
            <input
              id="settings-confirm-password"
              name="confirmPassword"
              type="password"
              required
              minLength={8}
              autoComplete="new-password"
              className={INPUT}
            />
          </div>
          <p className="text-xs text-muted-foreground">
            Al cambiarla se cierra la sesión en tus otros dispositivos.
          </p>
          <button
            type="submit"
            className="rounded-lg bg-primary text-primary-foreground px-5 py-2 text-sm font-semibold hover:opacity-90 transition-opacity"
          >
            Cambiar contraseña
          </button>
        </form>
      </div>

      {/* Appearance — a device setting, not an account one: it is stored in
          this browser, so it needs no form and no server action. */}
      <div className={SECTION}>
        <h2 className="app-title text-base text-foreground">Apariencia</h2>
        <ThemePicker />
        <p className="text-sm text-muted-foreground">
          Automático usa el modo claro u oscuro que tenga tu teléfono o computadora. Tu elección
          se guarda solo en este navegador: en otro dispositivo tendrás que elegirla de nuevo.
          También puedes cambiarla con el botón de la barra superior. Los recibos siempre se
          imprimen en claro.
        </p>
      </div>

      {/* Quick links */}
      <div className={SECTION}>
        <h2 className="app-title text-base text-foreground">Tus registros</h2>
        <Link
          href="/tenants/archived"
          className="flex items-center justify-between text-sm text-foreground hover:text-primary transition-colors py-0.5"
        >
          <span>{copy.customerPlural[0].toUpperCase() + copy.customerPlural.slice(1)} archivados</span>
          <span className="text-muted-foreground">→</span>
        </Link>
      </div>

      {/* Sign out */}
      <div className={SECTION}>
        <h2 className="app-title text-base text-foreground">Sesión</h2>
        <p className="text-sm text-muted-foreground">
          Entraste como {user.email}. Cerrar sesión no borra nada.
        </p>
        <form action={signOut}>
          <button
            type="submit"
            className="rounded-lg border border-destructive text-destructive px-5 py-2 text-sm font-semibold hover:bg-destructive hover:text-white transition-colors"
          >
            Cerrar sesión
          </button>
        </form>
      </div>
    </div>
  );
}
