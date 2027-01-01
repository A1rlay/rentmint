# T-018 — Account, sign-in and the first customer
**Depends on:** T-013     **Layer:** frontend     **Size:** M     **Owner:** lead

## Goal
The owner writes once how they get paid, sign-in looks like the product, and a customer with years of history is added without inventing debt.

## Read first
- docs/spec/mock/index.html lines 756 to 763 (sign-in). Never read line 5.
- app/(app)/settings/page.tsx, app/(auth)/login/page.tsx, app/(auth)/signup/page.tsx
- app/(app)/tenants/_components/tenant-form.tsx
- app/(app)/dashboard/_components/month-panel.tsx, lib/month.ts

## Files
| Path | Action | Must export |
|---|---|---|
| app/(app)/settings/page.tsx | EDIT | default page |
| app/(auth)/_components/auth-side.tsx | CREATE | default `AuthSide` |
| app/(auth)/login/page.tsx | EDIT: markup | default page |
| app/(auth)/signup/page.tsx | EDIT: markup | default page |
| app/(app)/tenants/_components/tenant-form.tsx | EDIT: one field | |

## Spec
### Cuenta
1. Head `Cuenta` with the email under it. Remove the link to Inicio, the identity block, the section `Tus registros` and the sentence `También puedes cambiarla con el botón de la barra superior.` Every section is a `rm-panel rm-panel--pad` with a `rm-h2`; fields use `rm-field`, `rm-input`; buttons `rm-btn`. The container is `max-w-3xl` and not centred. Keep every action, name, hint and message that is not named here.
2. First section, `id="cobro"`, `Cómo te pagan`: `Tus {customerPlural} lo ven en su página y va en los recordatorios de WhatsApp.` Form to `updatePayInfo`, starting with the values of `session.org`: `Banco` (`payBank`, max 80, placeholder `BBVA`), `A nombre de` (`payHolder`, max 120), `CLABE` (`payClabe`, `inputMode="numeric"`, max 22, placeholder `18 dígitos`), `Nota para quien paga` (`payNote`, max 300, placeholder `Pon tu nombre en el concepto.`); button `Guardar`. Below the button, in `rm-small rm-muted`: `RentMind no mueve dinero: te pagan directo a ti.`
3. `success=pay`: `Datos de cobro guardados.` in the same status box as the others.
### Sign-in
4. Both pages use `rm-auth` with `main.rm-auth__form` and `AuthSide`. `AuthSide` is `aria-hidden` and `inert`, with the title `Así se ve tu mes` and `MonthPanel` fed with fixed example data through `monthStrip`: 8 example customers of the mock's line 770 with `today` fixed at `2027-01-01`. Look at the props `MonthPanel` has and pass what it needs; do not change it.
5. Login: title `Inicia sesión`, under it `Entra para ver a quién le toca hoy.`; labels `Correo` and `Contraseña`; button `Entrar`; under it `¿Aún no tienes cuenta?` and the link `Crear cuenta`. Keep the action, names, `data-testid`, autocomplete and the error box (`rm-error` with `role="alert"`). No link for a forgotten password: that function does not exist.
6. Signup: title `Crea tu cuenta`, under it `Aprobamos cada cuenta a mano; normalmente toma unas horas en horario hábil.`; the account types as `rm-pick` rows; then the same fields, hints and messages as today; button `Crear mi cuenta`; `¿Ya tienes cuenta?` and `Inicia sesión`. Remove the closing paragraph that repeats the approval.
### New customer
7. In the form, only when it creates (never when it edits): when the date of the first payment is before today, show a checkbox `name="openingSettled"`, checked at the start: `Los pagos anteriores a hoy ya están pagados`, hint `Empiezas sin deudas viejas. Quítalo si te debe alguno.` It hides, and sends nothing, when the date is today or later.

## Done when
- `yarn -s tsc --noEmit` passes
- `yarn -s eslint "app/(app)/settings" "app/(auth)" "app/(app)/tenants/_components/tenant-form.tsx"` passes
- `yarn -s vitest run --testTimeout=60000` passes
- `curl -s -o /dev/null -w "%{http_code}" http://localhost:3100/login` prints 200

## If blocked
Append to docs/spec/BLOCKED.md and stop.
