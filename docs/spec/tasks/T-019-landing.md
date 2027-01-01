# T-019 — The public page
**Depends on:** T-013, T-016     **Layer:** frontend     **Size:** M     **Owner:** lead

## Goal
A visitor understands in one screen what RentMind does, tries it on example data, and creates an account.

## Read first
- docs/spec/mock/index.html lines 734 to 754 (markup), 767 to 790 (`P`, `LATE`, `ANA`, `row`, `group`, `demo`) and 800 to 808 (`portalMain`, `uses`). Never read line 5.
- app/(app)/dashboard/_components/month-panel.tsx, lib/month.ts, lib/money.ts

## Files
| Path | Action | Must export |
|---|---|---|
| app/_components/landing-page.tsx | REPLACE the content | default `LandingPage` |
| app/_components/landing/demo.tsx | CREATE | default `LandingDemo` |
| app/_components/landing/example-data.ts | CREATE | `exampleItems`, `EXAMPLE_TODAY` |
| app/page.tsx | EDIT: add `metadata` | |
| app/fonts.ts | CREATE | `reddit` |
| app/layout.tsx, app/global-error.tsx | EDIT: use `reddit.variable` from `@/app/fonts` instead of `marketingFontVars`; description of rule 7 | |
| app/globals.css | EDIT: delete the rule `:root:has(.mk)` with its comment, and `.landing-fade-in*` | |
| app/landing.css, app/_components/marketing/ | DELETE, after moving `reddit-sans-latin.woff2` to `app/font-files/` | |
| public/marketing/ | DELETE | |

## Spec
1. The page has the sections of the mock, in its order and with its exact texts: header, hero, `De la fecha de pago al recibo`, `Un mismo calendario para tres negocios`, the dark band, the closing and the footer. `href` of `Crear cuenta` and `Crear mi cuenta` is `/signup`, of `Iniciar sesión` `/login`, of the logo `/`. The header logo link has `aria-label` `RentMind, inicio`.
2. Inline `style` in the mock becomes an inline `style` with the same token, or a Tailwind utility of the same value: a pixel value is its number divided by 4 on the Tailwind scale (16px is `4`, 40px is `10`, 6px is `1.5`). When a value has no step, take the nearest one and list it in CHOICES; do not stop for it.
3. Everything except `LandingDemo` is a server component. The phone in the dark band is the mock's `portalMain` (the two panels, without the form), `aria-hidden` and `inert`.
4. `example-data.ts`: the nine people of the mock's `P` as `MonthItem[]` with accounts built by `accountFor`, `EXAMPLE_TODAY = "2027-01-01"`, so that `monthStrip(exampleItems(paid), EXAMPLE_TODAY)` gives the bars of the mock: before January the four late ones, and days 1, 3, 5 (claimed), 7, 10 (paid), 20 (two), 28 and 29. `exampleItems(paid: readonly string[])` settles everything those people owe up to that day, for the demo.
5. `LandingDemo` (client): region `Ejemplo de Cobranza`; the line `Datos de ejemplo. Prueba “Registrar pago” y mira el mes.` with `aria-live="polite"`; `MonthPanel`; the groups `Vencidos` (Jorge Ramírez, Roberto Cantú) and `Hoy` (Ana Sofía Morales) as the mock's `demo`. `Registrar pago` settles that person here only: the row says `Pagado hoy` and `Recibo listo para enviar`, with the button `Deshacer`; the line becomes `Registrado. {first} ya no aparece como pendiente.`, and after undoing `Listo, lo deshicimos.` `Recordar` changes to `Así se ve` disabled, and the line becomes `Abre WhatsApp con el mensaje escrito. Tú decides si lo envías.` Nothing is sent and nothing is saved. The sum beside `Vencidos` follows the month figure, also counting Héctor Salinas.
6. Mark and markup: one `h1`; `main` has `id="inicio-main"`; the skip link of the mock.
7. `metadata` of the page and the description of the root layout: title `RentMind · Quién te debe, cuánto y desde cuándo`, description `Para quien cobra rentas, autos a crédito o terrenos: a quién cobrarle hoy, recordatorios por WhatsApp y recibos en PDF.` The root layout keeps its title `RentMind`.
8. `app/fonts.ts` holds the same `reddit` definition that `marketing/fonts.ts` has today, with the new path.

## Done when
- `yarn -s tsc --noEmit` passes
- `yarn -s eslint app/_components app/page.tsx app/layout.tsx app/global-error.tsx app/fonts.ts` passes
- `grep -rln "components/marketing\|landing.css\|fraunces\|font-inter" app lib` prints nothing
- `curl -s http://localhost:3100/ | grep -c "Quién te debe, cuánto y desde cuándo"` prints 1 or more

## If blocked
Append to docs/spec/BLOCKED.md and stop.
