import { ThemePicker } from "@/app/_components/theme-toggle";
import { requireApprovedSession } from "@/lib/session";
import { copyFor } from "@/lib/verticals";
import { signOut } from "@/app/(auth)/actions";
import { updateName, changePassword, updatePayInfo } from "./actions";

type Props = {
  searchParams: Promise<{ error?: string; success?: string }>;
};

export default async function SettingsPage({ searchParams }: Props) {
  const session = await requireApprovedSession();
  const copy = copyFor(session.org.businessType);
  const { user, org } = session;
  const { error, success } = await searchParams;

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <h1 className="rm-h1">Cuenta</h1>
        <p className="rm-muted">{user.email}</p>
      </div>

      {/* Feedback */}
      {error && (
        <div role="alert" className="rm-error">
          {error}
        </div>
      )}
      {success === "pay" && (
        <div role="status" className="rm-sent">
          Datos de cobro guardados.
        </div>
      )}
      {success === "name" && (
        <div role="status" className="rm-sent">
          Nombre actualizado.
        </div>
      )}
      {success === "password" && (
        <div role="status" className="rm-sent">
          Contraseña cambiada. Se cerró la sesión en tus otros dispositivos.
        </div>
      )}

      {/* How they get paid */}
      <section id="cobro" className="rm-panel rm-panel--pad grid gap-4">
        <div>
          <h2 className="rm-h2">Cómo te pagan</h2>
          <p className="rm-muted">
            Tus {copy.customerPlural} lo ven en su página y va en los recordatorios de WhatsApp.
          </p>
        </div>
        <form action={updatePayInfo} className="grid gap-4">
          <div className="rm-field">
            <label htmlFor="payBank">Banco</label>
            <input
              id="payBank"
              name="payBank"
              type="text"
              maxLength={80}
              placeholder="BBVA"
              defaultValue={org.payBank ?? ""}
              className="rm-input"
            />
          </div>
          <div className="rm-field">
            <label htmlFor="payHolder">A nombre de</label>
            <input
              id="payHolder"
              name="payHolder"
              type="text"
              maxLength={120}
              defaultValue={org.payHolder ?? ""}
              className="rm-input"
            />
          </div>
          <div className="rm-field">
            <label htmlFor="payClabe">CLABE</label>
            <input
              id="payClabe"
              name="payClabe"
              type="text"
              inputMode="numeric"
              maxLength={22}
              placeholder="18 dígitos"
              defaultValue={org.payClabe ?? ""}
              className="rm-input"
            />
          </div>
          <div className="rm-field">
            <label htmlFor="payNote">Nota para quien paga</label>
            <input
              id="payNote"
              name="payNote"
              type="text"
              maxLength={300}
              placeholder="Pon tu nombre en el concepto."
              defaultValue={org.payNote ?? ""}
              className="rm-input"
            />
          </div>
          <button type="submit" className="rm-btn rm-btn--primary justify-self-start">
            Guardar
          </button>
        </form>
        <p className="rm-small rm-muted">RentMind no mueve dinero: te pagan directo a ti.</p>
      </section>

      {/* Update name */}
      <section className="rm-panel rm-panel--pad grid gap-4">
        <h2 className="rm-h2">Tu nombre</h2>
        <form action={updateName} className="grid gap-4">
          <div className="rm-field">
            <label htmlFor="settings-name">Nombre completo</label>
            <input
              id="settings-name"
              name="name"
              type="text"
              required
              autoComplete="name"
              defaultValue={user.name}
              aria-describedby="settings-name-hint"
              className="rm-input"
            />
            <p id="settings-name-hint" className="rm-small rm-muted">
              Es tu nombre personal y aparece en los recibos que imprimes. En su portal, tus{" "}
              {copy.customerPlural} ven el nombre de tu negocio: «{session.org.name}».
            </p>
          </div>
          <button type="submit" className="rm-btn rm-btn--primary justify-self-start">
            Guardar nombre
          </button>
        </form>
      </section>

      {/* Change password */}
      <section className="rm-panel rm-panel--pad grid gap-4">
        <h2 className="rm-h2">Cambiar contraseña</h2>
        <form action={changePassword} className="grid gap-4">
          <div className="rm-field">
            <label htmlFor="settings-current-password">Contraseña actual</label>
            <input
              id="settings-current-password"
              name="currentPassword"
              type="password"
              required
              autoComplete="current-password"
              className="rm-input"
            />
          </div>
          <div className="rm-field">
            <label htmlFor="settings-new-password">Nueva contraseña</label>
            <input
              id="settings-new-password"
              name="newPassword"
              type="password"
              required
              minLength={8}
              autoComplete="new-password"
              placeholder="Mínimo 8 caracteres"
              className="rm-input"
            />
          </div>
          <div className="rm-field">
            <label htmlFor="settings-confirm-password">Repite la nueva contraseña</label>
            <input
              id="settings-confirm-password"
              name="confirmPassword"
              type="password"
              required
              minLength={8}
              autoComplete="new-password"
              className="rm-input"
            />
          </div>
          <p className="rm-small rm-muted">
            Al cambiarla se cierra la sesión en tus otros dispositivos.
          </p>
          <button type="submit" className="rm-btn rm-btn--primary justify-self-start">
            Cambiar contraseña
          </button>
        </form>
      </section>

      {/* Appearance — a device setting, not an account one: it is stored in
          this browser, so it needs no form and no server action. */}
      <section className="rm-panel rm-panel--pad grid gap-4">
        <h2 className="rm-h2">Apariencia</h2>
        <ThemePicker />
        <p className="rm-muted">
          Automático usa el modo claro u oscuro que tenga tu teléfono o computadora. Tu elección
          se guarda solo en este navegador: en otro dispositivo tendrás que elegirla de nuevo.
          Los recibos siempre se imprimen en claro.
        </p>
      </section>

      {/* Sign out */}
      <section className="rm-panel rm-panel--pad grid gap-4">
        <div>
          <h2 className="rm-h2">Sesión</h2>
          <p className="rm-muted">
            Entraste como {user.email}. Cerrar sesión no borra nada.
          </p>
        </div>
        <form action={signOut} className="grid gap-4">
          <button type="submit" className="rm-btn rm-btn--line justify-self-start">
            Cerrar sesión
          </button>
        </form>
      </section>
    </div>
  );
}
