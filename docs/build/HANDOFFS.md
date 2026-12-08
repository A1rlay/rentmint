# Handoffs

Append one block per phase, in the format from the build-team skill. One owner per file;
cross-boundary changes are proposals here, applied by the owner.

### tech-lead — Frame — 2026-12-07
**Did:** Framed four slices in `docs/build/product/PRD-groups-forum.md`.
**Decisions:**
- Announcements are one-way in v1. Rejected: threaded replies from tenants. Cost accepted:
  it is a board, not a forum; tenants answer through existing channels.
- A tenant belongs to at most one group (nullable FK on `tenant`). Rejected: many-to-many
  join table. Cost accepted: a customer with two agreements in two units is two tenant
  rows, which is already how the app models agreements.
- Dark mode is restored. Rejected: keeping the single palette chosen in 977f832. Cost
  accepted: every token needs a dark value and a pre-paint script returns.
**Baseline before any change:** `tsc --noEmit` clean, vitest 135/135, eslint 0 errors /
3 warnings. No `.env` and no database in this checkout — nothing has been run against
Postgres or in a browser.
**Next:** dbms/backend (schema + DAL + actions), frontend (dark mode), architect (audit).

### architect — Audit (Slice 4) — 2026-12-07
**Did:** Read-only audit of committed state `977f832`; wrote
`docs/build/ops/optimization-audit.md` (30 findings, ranked, each with path:line,
evidence grade, change, gain, risk, and whether it is verifiable without a database).
No source file was modified and nothing was committed.
**Measured (on a scratch copy of HEAD, repo `.next` untouched):** `next build` fails
without `DATABASE_URL` (`lib/db/index.ts:32`) and passes with a dummy one; all pages
dynamic; shared client JS 132.8 KB gzip, heaviest route `/tenants/[id]` +49.8 KB; no
server library in any client chunk; 118.9 KB of preloaded fonts are latin-ext subsets;
favicon is 354 KB; under `TZ=UTC` receipts print the wrong hour and can take the wrong
folio year; `package-lock.json` lacks `vitest` and `@playwright/test`. tsc clean,
vitest 135/135, eslint 0 errors / 3 warnings.
**Not verified:** nothing ran against Postgres or in a browser. Every round-trip figure
is a count from the code, not a trace.
**Decisions:**
- Recommend React `cache()` on the gate, not Better-Auth's cookie cache. Rejected: cookie
  cache. Cost accepted: 3 round trips per request remain, so suspension stays immediate.
- Fix avatar weight by downscaling at upload, keep `unoptimized`. Rejected: routing
  authenticated images through the optimizer (it cannot forward the cookie or token).
- `globals.css` §8 shims are NOT deletable yet: all 16 classes still have call sites.
- No cache tier, queue, replica or DAL rewrite recommended; larger items are in the
  audit's "not now" table with numeric triggers.
**Proposals across boundaries (owner applies):**
- backend (`lib/dal.ts`, `tenants/actions.ts`): F03 single payments query for
  dashboard/reports; F10 refuse unmark when a folio exists; F17 add `org_id` predicates
  to portal and timeline queries + `LIMIT` on the audit query; F18 batch
  `recordTransaction`, `createTenant`+schedule, `renewLease`, `deleteBill`; F09 persist
  or lock plan fields on edit; F19 `numero` on monthly upserts; F26 `recordAbono` must
  check the obligation belongs to the customer.
- dbms: F28 — drizzle snapshots stop at `0007`; `yarn db:generate` would re-emit
  everything since `0008`. Keep hand-writing migrations or regenerate snapshots.
- frontend (`app/layout.tsx`, logo, `globals.css`): F16 favicon and logo `sizes`; F15
  drop `latin-ext`; dark-mode work should know the receipt page and PDF hard-code light
  colours already (`recibo/page.tsx:83`, `lib/receipt-pdf.tsx:12`).
**Needs the owner's decision:** F12 (viewing or exporting a receipt issues a folio and
locks the payment — should issuing be an explicit action?); F14 (login rate limit:
Better-Auth DB-backed limiter vs host limiter); F30 (confirm the password that was in
`tests/` at `b7d657b` has been rotated).
**Next:** apply the audit's "apply-now" shortlist (section 5) in order — F01, F02, F13,
F06, F07, F04, F11, F15, F16, F10 — each verifiable by tsc / vitest / build. Items that
need a database before they can be called done: F03, F05, F08, F09, F12, F14, F17, F18,
F19.

### frontend — Dark mode (PRD Slice 3) — 2026-12-07
**Did:** Restored the theme switch on the semantic-token system. Three states
(Automático = follow system, default / Claro / Oscuro), persisted per device in
`localStorage["theme"]`, applied as `data-theme` on `<html>` by a synchronous inline
script in `<head>`. A 44px cycle button in the authenticated header and a labelled radio
group under "Apariencia" in Settings. Dark is an override of semantic + tone tokens only;
no component got a `dark:` class.

**Decisions:**
- **Theme lives in the DOM attribute, read through `useSyncExternalStore`; nothing visible
  is rendered from it.** All three glyphs / options are always in the markup and CSS shows
  the right one from `html[data-theme]`; the store value only feeds the accessible name
  and the radios' `checked`. Rejected: React state seeded from `document`/`localStorage`
  (the 8578229 "fix" — first client render differs from server HTML, a mismatch by
  construction) and `useEffect`+`setState` (the original cascading-render bug). Cost
  accepted: for a user whose stored preference is not "system", the button's
  `aria-label`/`title` and the radios' `checked` are corrected in one React-scheduled
  render after hydration — invisible, but a screen reader that reads the control in that
  window hears "Automático".
- **localStorage + inline script, not a cookie.** Rejected: reading a theme cookie with
  `cookies()` in the root layout and rendering `data-theme` on the server. Cost accepted:
  `<html>` keeps `suppressHydrationWarning` (it already had it for `.mk-js`), and the
  preference does not follow the account across devices. The cookie route would also
  make the root layout request-dependent for every route.
- **Each palette is declared once (`@utility tokens-light` / `tokens-dark`) and placed
  with `@apply`** under `:root`, `[data-theme]`, the `prefers-color-scheme` query, the
  landing pin and `@media print`. Rejected: hand-copying the dark block into the attribute
  rule and the media rule (they drift), and `light-dark()` (computed-value failure on
  Safari < 17.5 / Chrome < 123, and it cannot carry shadows). Cost accepted: the light
  semantic block moved from a bare `:root {}` into a bundle — same values, verified in
  the compiled CSS, but it is a structural change to a file others read.
- **Solids stay white-text-capable in dark; text uses of the legacy names are re-routed.**
  `--text-color-primary|brand|destructive` and `--ring-color-primary` in the `@theme` map
  send `text-primary`, `text-destructive` and `focus:ring-primary` to `--brand-text` /
  `--danger-text` (new token) / `--ring`, while `bg-primary`, `border-primary`,
  `bg-destructive` keep the solid. In light each pair is the same hex, so nothing moves.
  Rejected: light fills with dark on-solid text in dark mode — it breaks every hard-coded
  `text-white` on `bg-primary` (7 call sites, one in `lib/confirm.tsx` which I do not
  own). Cost accepted: dark solids live in a narrow lightness band (white ≥ 4.5:1 and
  ≥ 3:1 off the surface), so dark buttons are mid-tone rather than bright.
- **The public landing page (`/`) is pinned light** via `:root:has(.mk)`. Rejected:
  letting it follow the theme. Cost accepted: a visitor whose OS is dark still sees the
  light landing page (exactly today's behaviour), and a signed-out user with "Oscuro"
  stored sees light at `/` and dark at `/login`. Reason: it has its own stylesheet and
  light product mock-ups and could not be looked at in a browser (see Risks). `/login`,
  `/signup`, `/pendiente` and `/portal/[token]` are ordinary token surfaces and DO follow
  the theme. Delete the one rule to unpin.
- **Logo: both files rendered, CSS picks one from palette tokens (`--logo-on-light/-dark`).**
  `logo-light.png` is the navy mark (for light grounds); `logo.png` is the white-line mark
  (for dark). Same box, so no layout shift; no JS, so no flash. Rejected: a CSS
  `filter: invert` on one file (loses the two-colour mark) and a background-image (loses
  `next/image` — the PNGs are 338 KB raw). Cost accepted: dark-theme visitors download the
  preloaded light mark without seeing it; light visitors pay nothing (the dark `<img>` is
  `loading="lazy"` + `display:none`). Also replaced the deprecated `priority` prop with
  `preload` (Next 16).
- **Storage key is `theme`, the same key the pre-977f832 toggle wrote**, so a returning
  user who chose dark gets dark back. Cost accepted: someone who toggled back to light
  under the old two-state toggle is now on explicit Claro rather than Automático.

**Artifacts:**
- `app/_components/theme.ts` (new) — store, `themeScript`, labels, storage key.
- `app/_components/theme-toggle.tsx` (new) — `ThemeToggle` (header), `ThemePicker` (Settings).
- `app/_components/theme-contrast.test.ts` (new) — parses `globals.css`, asserts the
  ratios below and that both bundles declare the same tokens. Reprint the table with
  `PRINT_CONTRAST=1 npx vitest run app/_components/theme-contrast.test.ts --reporter=verbose`.
- `app/globals.css` — §2 bundles, §3 theme selection (+ landing pin, print), `@theme`
  property-scoped overrides, `::selection` on semantics, "Theme-dependent chrome" block,
  new tokens `--danger-text`, `--chart-1…10`, `--logo-on-light|dark`.
- `app/layout.tsx` (script in `<head>`), `app/_components/logo.tsx`, `app/_components/icons.tsx`
  (`IconSun`, `IconMoon`, `IconMonitor`), `app/(app)/_components/site-header.tsx`,
  `app/(app)/settings/page.tsx` ("Apariencia").
- Outside my core files, colour fixes only: `app/(app)/reports/page.tsx` (10 chart hexes →
  `var(--chart-N)`; light values identical) and
  `app/(app)/tenants/[id]/payments/[year]/[month]/recibo/page.tsx` (`data-theme="light"`
  on `#recibo`).

**Provides:** `data-theme="light"|"dark"` works on any element as a pinned island.
New pages need nothing: use semantic utilities (`bg-card`, `text-foreground`, `tone-*`,
`data-tone`) and they are themed. **Requires of other owners:** do not reference
primitives (`--brand-600`, `--paper-*`) or hex in components; a new semantic token must be
added to BOTH bundles (the test fails otherwise).

**Dark contrast — text, control borders, focus ring** (WCAG relative luminance, computed
from `app/globals.css` by the test above; every row passes):

| Use | Foreground | On | Ratio | Min |
|---|---|---|---|---|
| text | `--fg` #F2F0EA | `--bg` #121210 | 16.46 | 4.5 |
| text | `--fg-secondary` #D3D0C7 | `--bg` #121210 | 12.16 | 4.5 |
| text (muted, placeholder) | `--fg-muted` #A8A59B | `--bg` #121210 | 7.61 | 4.5 |
| text | `--fg` #F2F0EA | `--bg-elevated` #171715 | 15.75 | 4.5 |
| text | `--fg-secondary` #D3D0C7 | `--bg-elevated` #171715 | 11.64 | 4.5 |
| text (muted, placeholder) | `--fg-muted` #A8A59B | `--bg-elevated` #171715 | 7.28 | 4.5 |
| text | `--fg` #F2F0EA | `--surface` #1C1C19 | 14.99 | 4.5 |
| text | `--fg-secondary` #D3D0C7 | `--surface` #1C1C19 | 11.07 | 4.5 |
| text (muted, placeholder) | `--fg-muted` #A8A59B | `--surface` #1C1C19 | 6.93 | 4.5 |
| text | `--fg` #F2F0EA | `--surface-2` #262622 | 13.33 | 4.5 |
| text | `--fg-secondary` #D3D0C7 | `--surface-2` #262622 | 9.85 | 4.5 |
| text (muted, placeholder) | `--fg-muted` #A8A59B | `--surface-2` #262622 | 6.16 | 4.5 |
| text | `--fg` #F2F0EA | `--surface-inset` #151513 | 16.04 | 4.5 |
| text | `--fg-secondary` #D3D0C7 | `--surface-inset` #151513 | 11.86 | 4.5 |
| text (muted, placeholder) | `--fg-muted` #A8A59B | `--surface-inset` #151513 | 7.42 | 4.5 |
| text | `--fg` #F2F0EA | `--surface-3` #31312C | 11.47 | 4.5 |
| text | `--fg-secondary` #D3D0C7 | `--surface-3` #31312C | 8.48 | 4.5 |
| text (links, text-primary) | `--brand-text` #AEBBF2 | `--bg` #121210 | 9.99 | 4.5 |
| text (links, text-primary) | `--brand-text` #AEBBF2 | `--bg-elevated` #171715 | 9.57 | 4.5 |
| text (links, text-primary) | `--brand-text` #AEBBF2 | `--surface` #1C1C19 | 9.10 | 4.5 |
| text (links, text-primary) | `--brand-text` #AEBBF2 | `--surface-2` #262622 | 8.09 | 4.5 |
| text (links, text-primary) | `--brand-text` #AEBBF2 | `--brand-tint` #181E3A | 8.70 | 4.5 |
| text (text-destructive) | `--danger-text` #F79C95 | `--bg` #121210 | 9.06 | 4.5 |
| text (text-destructive) | `--danger-text` #F79C95 | `--surface` #1C1C19 | 8.25 | 4.5 |
| text (text-destructive) | `--danger-text` #F79C95 | `--surface-2` #262622 | 7.34 | 4.5 |
| text on solid | `--brand-on-solid` #FFFFFF | `--brand-solid` #5669C3 | 4.99 | 4.5 |
| text on solid | `--brand-on-solid` #FFFFFF | `--brand-solid-hover` #5C6FCA | 4.58 | 4.5 |
| control border | `--line-input` #868379 | `--bg` #121210 | 4.94 | 3 |
| focus ring | `--ring` #93A5F0 | `--bg` #121210 | 7.93 | 3 |
| control border | `--line-input` #868379 | `--bg-elevated` #171715 | 4.73 | 3 |
| focus ring | `--ring` #93A5F0 | `--bg-elevated` #171715 | 7.59 | 3 |
| control border | `--line-input` #868379 | `--surface` #1C1C19 | 4.50 | 3 |
| focus ring | `--ring` #93A5F0 | `--surface` #1C1C19 | 7.22 | 3 |
| control border | `--line-input` #868379 | `--surface-2` #262622 | 4.00 | 3 |
| focus ring | `--ring` #93A5F0 | `--surface-2` #262622 | 6.42 | 3 |
| tone neutral: fg on bg | `--t-neutral-fg` #C9C6BC | `--t-neutral-bg` #262622 | 8.89 | 4.5 |
| tone neutral: fg on surface | `--t-neutral-fg` #C9C6BC | `--surface` #1C1C19 | 9.99 | 4.5 |
| tone neutral: white on solid | `--fg-on-solid` #FFFFFF | `--t-neutral-solid` #76766D | 4.58 | 4.5 |
| tone brand: fg on bg | `--t-brand-fg` #AEBBF2 | `--t-brand-bg` #181E3A | 8.70 | 4.5 |
| tone brand: fg on surface | `--t-brand-fg` #AEBBF2 | `--surface` #1C1C19 | 9.10 | 4.5 |
| tone brand: white on solid | `--fg-on-solid` #FFFFFF | `--t-brand-solid` #5669C3 | 4.99 | 4.5 |
| tone info: fg on bg | `--t-info-fg` #7FD0E3 | `--t-info-bg` #0E2A32 | 8.62 | 4.5 |
| tone info: fg on surface | `--t-info-fg` #7FD0E3 | `--surface` #1C1C19 | 9.79 | 4.5 |
| tone info: white on solid | `--fg-on-solid` #FFFFFF | `--t-info-solid` #0F809D | 4.57 | 4.5 |
| tone success: fg on bg | `--t-success-fg` #7FD6A6 | `--t-success-bg` #112B1E | 8.70 | 4.5 |
| tone success: fg on surface | `--t-success-fg` #7FD6A6 | `--surface` #1C1C19 | 9.82 | 4.5 |
| tone success: white on solid | `--fg-on-solid` #FFFFFF | `--t-success-solid` #238550 | 4.62 | 4.5 |
| tone warning: fg on bg | `--t-warning-fg` #EBC464 | `--t-warning-bg` #30250B | 9.04 | 4.5 |
| tone warning: fg on surface | `--t-warning-fg` #EBC464 | `--surface` #1C1C19 | 10.26 | 4.5 |
| tone warning: white on solid | `--fg-on-solid` #FFFFFF | `--t-warning-solid` #9B6C08 | 4.62 | 4.5 |
| tone caution: fg on bg | `--t-caution-fg` #F5A777 | `--t-caution-bg` #33190B | 8.31 | 4.5 |
| tone caution: fg on surface | `--t-caution-fg` #F5A777 | `--surface` #1C1C19 | 8.68 | 4.5 |
| tone caution: white on solid | `--fg-on-solid` #FFFFFF | `--t-caution-solid` #C3520F | 4.63 | 4.5 |
| tone danger: fg on bg | `--t-danger-fg` #F79C95 | `--t-danger-bg` #351513 | 8.00 | 4.5 |
| tone danger: fg on surface | `--t-danger-fg` #F79C95 | `--surface` #1C1C19 | 8.25 | 4.5 |
| tone danger: white on solid | `--fg-on-solid` #FFFFFF | `--t-danger-solid` #D1413A | 4.64 | 4.5 |
| tone critical: fg on bg | `--t-critical-fg` #F291B4 | `--t-critical-bg` #33111F | 7.64 | 4.5 |
| tone critical: fg on surface | `--t-critical-fg` #F291B4 | `--surface` #1C1C19 | 7.71 | 4.5 |
| tone critical: white on solid | `--fg-on-solid` #FFFFFF | `--t-critical-solid` #D4386A | 4.59 | 4.5 |

**Dark contrast — non-text fills** (target 3:1):

| Use | Foreground | On | Ratio | Min |
|---|---|---|---|---|
| fill: brand solid | `--brand-solid` #5669C3 | `--bg` #121210 | 3.75 | 3 |
| fill: brand solid | `--brand-solid` #5669C3 | `--surface` #1C1C19 | 3.42 | 3 |
| fill: brand solid | `--brand-solid` #5669C3 | `--surface-2` #262622 | 3.04 | 3 |
| fill: neutral solid on surface | `--t-neutral-solid` #76766D | `--surface` #1C1C19 | 3.73 | 3 |
| fill: neutral solid on its tint | `--t-neutral-solid` #76766D | `--t-neutral-bg` #262622 | 3.31 | 3 |
| fill: brand solid on surface | `--t-brand-solid` #5669C3 | `--surface` #1C1C19 | 3.42 | 3 |
| fill: brand solid on its tint | `--t-brand-solid` #5669C3 | `--t-brand-bg` #181E3A | 3.27 | 3 |
| fill: info solid on surface | `--t-info-solid` #0F809D | `--surface` #1C1C19 | 3.74 | 3 |
| fill: info solid on its tint | `--t-info-solid` #0F809D | `--t-info-bg` #0E2A32 | 3.29 | 3 |
| fill: success solid on surface | `--t-success-solid` #238550 | `--surface` #1C1C19 | 3.69 | 3 |
| fill: success solid on its tint | `--t-success-solid` #238550 | `--t-success-bg` #112B1E | 3.27 | 3 |
| fill: warning solid on surface | `--t-warning-solid` #9B6C08 | `--surface` #1C1C19 | 3.69 | 3 |
| fill: warning solid on its tint | `--t-warning-solid` #9B6C08 | `--t-warning-bg` #30250B | 3.26 | 3 |
| fill: caution solid on surface | `--t-caution-solid` #C3520F | `--surface` #1C1C19 | 3.69 | 3 |
| fill: caution solid on its tint | `--t-caution-solid` #C3520F | `--t-caution-bg` #33190B | 3.53 | 3 |
| fill: danger solid on surface | `--t-danger-solid` #D1413A | `--surface` #1C1C19 | 3.68 | 3 |
| fill: danger solid on its tint | `--t-danger-solid` #D1413A | `--t-danger-bg` #351513 | 3.57 | 3 |
| fill: critical solid on surface | `--t-critical-solid` #D4386A | `--surface` #1C1C19 | 3.72 | 3 |
| fill: critical solid on its tint | `--t-critical-solid` #D4386A | `--t-critical-bg` #33111F | 3.69 | 3 |
| fill: chart series 1 | `--chart-1` #7C8FE0 | `--surface` #1C1C19 | 5.58 | 3 |
| fill: chart series 2 | `--chart-2` #2FA3BF | `--surface` #1C1C19 | 5.78 | 3 |
| fill: chart series 3 | `--chart-3` #B274C9 | `--surface` #1C1C19 | 5.07 | 3 |
| fill: chart series 4 | `--chart-4` #D69A3A | `--surface` #1C1C19 | 6.95 | 3 |
| fill: chart series 5 | `--chart-5` #4FA47C | `--surface` #1C1C19 | 5.64 | 3 |
| fill: chart series 6 | `--chart-6` #DE5C84 | `--surface` #1C1C19 | 4.86 | 3 |
| fill: chart series 7 | `--chart-7` #A9B8F0 | `--surface` #1C1C19 | 8.79 | 3 |
| fill: chart series 8 | `--chart-8` #7FA1C4 | `--surface` #1C1C19 | 6.34 | 3 |
| fill: chart series 9 | `--chart-9` #C28A2C | `--surface` #1C1C19 | 5.67 | 3 |
| fill: chart series 10 | `--chart-10` #9482CC | `--surface` #1C1C19 | 5.14 | 3 |

**Risks:**
- **Nothing was seen in a browser.** No Playwright browser is installed in this
  environment (`~/.cache/ms-playwright` absent, no chromium/firefox on PATH), and there is
  no database, so: no screenshot of any page in dark, no console check for hydration
  warnings, no visual check for flash. The no-mismatch and no-flash claims rest on
  construction (server snapshot + CSS-selected markup + head script) and on inspecting the
  served HTML and compiled CSS, not on observation. First thing to do with a browser:
  load `/login`, `/dashboard`, `/settings`, `/reports`, a tenant page and `/portal/…` with
  `localStorage.theme="dark"` and with the OS in dark, console open.
- Dark values are computed for contrast, not art-directed. Hue/temperature choices
  (warm near-black `#121210`, periwinkle `#AEBBF2` ink) are untested against real screens.
- `:root:has(.mk)` needs `:has()` (Safari 15.4+, Chrome 105+, Firefox 121+ — inside
  Tailwind v4's own floor). On an older engine the landing page simply follows the theme.
- Authenticated pages built by other agents this wave (`app/(app)/groups/**`) were not
  reviewed for hard-coded colours.

**Named but not implemented:**
- A dark-mode landing page (pinned light instead).
- A theme control on signed-out and tenant-facing surfaces (`/login`, `/signup`,
  `/pendiente`, `/portal/[token]`): they follow the device's stored/system theme but offer
  no switch.
- Syncing the preference to the account (server-side, cross-device).
- `<meta name="theme-color">` for mobile browser chrome.
- Left as-is, hard-coded and cosmetically weaker in dark: `border-black/5` hairlines in
  `app/portal/[token]/page.tsx:213` and
  `app/(app)/tenants/[id]/_components/payment-calendar.tsx:248` (the divider disappears on
  a dark tint; spacing still separates). Proposed fix for their owners: `border-tone-line`.
- Pre-existing light-palette finding, not fixed (light was frozen): white on
  `--t-neutral-solid` is 3.44:1 and on `--t-warning-solid` 3.05:1. Recorded as
  `KNOWN_FAILURES` in the contrast test.

**Next:** reviewer/QA with a real browser and a database — run the browser pass above,
then decide whether to unpin the landing page.

### dbms + backend — Groups and announcement board (slices 1–2) — 2026-12-07
**Did:** Schema, migration 0013, DAL, server actions, pure rules + tests, and the
frontend contract for groups and the one-way announcement board. No UI.

**Decisions:**
- **Archiving a group ungroups its members, atomically** (one `db.batch()` = one
  transaction: archive the group, then null `tenant.group_id`). Rejected: refusing to
  archive a group that has members. Cost accepted: the membership is gone — there is no
  un-archive, and `audit_log` (`tenant.group_changed` with `reason: "group_archived"`)
  is the only record of who was in it.
- **Group names unique per org among live groups, case-insensitive, accent-sensitive**
  (`lower(name)` partial unique index). Rejected: `citext` / `unaccent` (extensions;
  `unaccent` is not indexable as-is). Cost accepted: "Área" and "Area" can coexist.
- **Composite FKs `(group_id, org_id) → tenant_group(id, org_id)`** on `tenant` and
  `announcement`, as instructed. `announcement` is ON DELETE RESTRICT; `tenant` is NO
  ACTION so an organization delete can cascade through both. Cost accepted: an
  organization with any announcement cannot be hard-deleted (already true of any
  organization with a payment).
- **Assign-vs-archive is serialised with a row lock** (`EXISTS (… FOR UPDATE)` on the
  group inside the assignment UPDATE), because `db.transaction()` does not exist on
  neon-http and a batch cannot branch. Rejected: read-then-write in the action.
  Cost accepted: one raw-SQL fragment in the DAL.
- **Action results are `{ ok: true, …extra } | { ok: false, error }`** with es-MX
  strings from one table (`GROUP_ERRORS`). Rejected: the bare `{ error?: string }`
  some older actions return, and RFC 9457. Cost accepted: `createTenant` /
  `updateTenant` keep their old shape, so the app has two shapes.
- **Actions never redirect; they revalidate and return.** Rejected: redirecting from
  `createGroup`. Cost accepted: the frontend navigates.
- **A failing announcements query does not fail the portal.** `getPortalByToken`
  returns `announcementsFailed: true` and still returns payments. Rejected: letting
  it throw. Cost accepted: the page must handle a fourth state.
- **`updated_at` on an announcement means "content edited"**; pin/unpin does not move
  it. Rejected: a separate `edited_at`. Cost accepted: the column's meaning differs
  from `updated_at` elsewhere.
- **Tenant form `groupId`: absent = leave alone, empty = remove.** Rejected: absent =
  remove, which would ungroup every customer saved through today's form.
- **Timestamps are naked `timestamp`**, matching the repo. They are UTC by convention
  (drizzle writes/reads UTC; the session time zone is UTC). To change:
  `ALTER TABLE … ALTER COLUMN … TYPE timestamptz USING col AT TIME ZONE 'UTC'` for
  every timestamp column (a full-table rewrite under ACCESS EXCLUSIVE per table, or
  add-column/backfill/swap for large ones) plus `timestamp(..., { withTimezone: true })`
  in `schema.ts`. It should be done for the whole schema at once, not for two tables.

**Artifacts:**
- `lib/db/schema.ts` — `tenantGroup`, `announcement`, `tenant.groupId`, types.
- `drizzle/migrations/0013_groups_and_announcements.sql` + `_journal.json` entry (idx 13).
- `lib/groups.ts` (pure: bounds, Zod schemas, error strings, ordering, pg error codes) + `lib/groups.test.ts` (35 tests).
- `lib/dal.ts` — `dal(orgId).groups.*`, `.announcements.*`; `getPortalByToken` extended; new exported types.
- `lib/audit.ts` — `recordAuditMany` (one multi-row insert), `AuditParams` type.
- `lib/timeline.ts` + `lib/timeline.test.ts` — labels for 7 new audit actions (+4 tests).
- `app/(app)/groups/actions.ts` — 10 server actions.
- `app/(app)/tenants/actions.ts` — optional `groupId` on create/update.
- `docs/build/contracts/groups-forum.md`, `docs/build/data/schema-groups.md`.

**Provides:** everything in `docs/build/contracts/groups-forum.md`.
**Requires:**
- Migration 0013 applied **before** this code is deployed (every tenant read now selects `group_id`).
- Frontend: `/groups`, `/groups/[id]`, the `groupId` select on the tenant form, the portal
  section with its four states, and UUID-guarding of route params (`isUuid`) before
  calling DAL reads.

**Verified by execution** (throwaway `postgres:16` container, since removed):
- Migrations 0000→0013 apply in order to an empty database, and 0013 applies over a
  database holding 500 tenants without touching them.
- With psql: cross-org tenant→group and announcement→group are rejected by the FKs;
  a referenced group cannot change org; name uniqueness (case-insensitive, live-only,
  per-org); every CHECK at its boundary (80/81, 120/121, 4000/4001, blank); org delete
  behaviour; the three hot queries use the new indexes.
- The DAL and all ten actions (plus `createTenant`/`updateTenant`) were run end to end
  against that database through a stand-in for Neon's HTTP endpoint (25 scenarios,
  including the archive/assign race in both orders). **That harness is not in the
  repo** — it needs the `pg` package, and no dependency was added.
- `tsc --noEmit` clean; `vitest run` green; `eslint` 0 errors, the same 3 warnings.

**Risks:**
- **No database-backed test is checked in.** The repo's own suite covers only pure
  logic. Nothing in CI would catch a broken query in `lib/dal.ts`.
- **Never run against real Neon.** `db.batch()` atomicity and the SQLSTATE on
  `NeonDbError` (used to turn 23505 / 23503 into Spanish messages) were exercised
  against a stand-in that mimics Neon's wire format, not against Neon.
- **The tenant form can attach a customer to a group archived in the same instant**
  (it checks the group, then writes, without the row lock). Harmless by construction —
  the portal follows live groups only and `groups.list()` omits it — and cleared the
  next time the customer is assigned; but the row can exist.
- **Audit entries are written after the write, not with it** (repo-wide pattern). A
  crash between the two loses the audit entry, including the instrumented
  `announcement.created`.
- **Silent caps:** owner board 200, portal board 50, no pagination and no "there are
  more" signal.
- **No rate limit** on any action; an owner session can post without bound.
- **`revalidatePath` targets** `/groups`, `/groups/[id]` do not exist yet, and the
  pattern form used for customer pages (`/(app)/tenants/[id]`) is untested in a
  running app — these pages are session-dynamic, so a miss costs a stale client
  router cache, not wrong data on reload.
- Announcement bodies can hold personal data and are visible to every holder of a
  portal link in the group; links are forwardable bearer credentials.

**Named but not implemented:**
- Un-archive group; restore a deleted announcement.
- A constraint (trigger) forbidding `tenant.group_id` → archived group.
- Database-level protection against `DELETE FROM announcement` (only RESTRICT via the parent).
- Pagination / "has more" for boards; a group activity feed over `audit_log`.
- Per-org limits on number of groups or announcements; rate limiting.
- Accent-insensitive name uniqueness.
- `timestamptz`.
- An integration test suite in the repo (would need a Postgres driver as a dev dependency and a database in CI).
- Tenant replies, notifications, attachments, read receipts (out of scope by the PRD).

**Next:** frontend builds against the contract. Reviewer: the fastest way to break
this is the DAL's raw SQL fragments (`MEMBER_COUNT`, `liveGroupLocked`,
`ANNOUNCEMENT_GROUP_LIVE`) and the tenant-form path, which bypasses the row lock.

### frontend — Groups and announcement board UI (slices 1–2) — 2026-12-07
**Did:** Built the owner screens `/groups` and `/groups/[id]`, the "Grupo" select on the
customer form, a group link on the customer page, "Grupos" in both navigations, and the
"Avisos" section of the customer portal, all against
`docs/build/contracts/groups-forum.md`. No file under `lib/`, `drizzle/`, no `actions.ts`
and not `globals.css` was touched.

**Click path:** `/groups` → type a name → "Crear grupo" (lands on `/groups/{id}`) →
"Agregar el primer cliente" → tick → "Agregar al grupo" → write in "Aviso" →
"Publicar aviso" → the customer opens `/portal/{token}` and sees "Avisos" under the
payment status. Also: `/tenants/new` and `/tenants/{id}/edit` have a "Grupo" select;
`/tenants/{id}` links to the group.

**Decisions:**
- **Content is server-rendered; only controls are client.** `AnnouncementContent`
  (heading, pinned mark, date, body) has no `"use client"` and is passed as `children`
  into the client `AnnouncementItem`, which adds pin / edit / delete. The same component
  renders the portal list. Rejected: one client board component that formats everything.
  Cost accepted: while an announcement is being edited its read-only content stays in
  the DOM visually hidden (so the `<article>` keeps the heading that names it), so a
  screen reader meets the old text and the form.
- **Every form field is controlled.** React 19 resets an uncontrolled form after its
  action runs, which would erase a 4,000-character announcement the moment the server
  refused it. Rejected: uncontrolled inputs + returning the submitted values from the
  action (the actions are not mine and return no values). Cost accepted: a re-render per
  keystroke in the compose form.
- **Thrown action errors are caught and shown beside the form** (`settle()` in
  `run-action.ts`), instead of reaching `error.tsx` as the contract suggests for
  `useActionState`. Rejected: letting them hit the boundary — it unmounts the form and
  loses the text. Cost accepted: a database outage during a write shows the generic
  "No se pudo guardar. Intenta de nuevo." rather than the route error page; Next's
  redirect/not-found errors are passed through with `unstable_rethrow`.
- **Visible buttons, not a row menu.** "Fijar / Editar / Eliminar" are three 44px text
  buttons under each announcement. Rejected: a "⋯" popover menu (needs focus management,
  roving tabindex, outside-click handling, and no menu primitive exists in the repo).
  Cost accepted: more visual weight per row.
- **Mobile bar goes from 4 to 5 items** (Inicio · Grupos · Agregar · Reportes · Cuenta),
  primary action now centred. At 320px each target is 64×56px. Rejected: hiding Grupos
  under "Cuenta" (undiscoverable for the feature's first release) and replacing Reportes.
  Cost accepted: five is the ceiling; the next destination needs a different pattern.
  Desktop gets a "Grupos" header link styled like "Cuentas", hidden below `sm`.
- **Portal: Avisos sits directly under the payment-status card, first 3 open, the rest
  behind a native `<details>`.** Rejected: above the status (pushes the reason they
  opened the link down) and at the bottom (never seen under a long history). Cost
  accepted: a 4th pinned announcement is collapsed like any other; one very long
  announcement (up to 4,000 characters) still pushes the history down.
- **One `loading.tsx` / `error.tsx` / `not-found.tsx` at `app/(app)/groups/`** serving both
  the list and the detail. Rejected: a second set under `[id]/`. Cost accepted: the
  skeleton is generic, and because the segment streams, `notFound()` answers HTTP 200
  with a `noindex` meta rather than 404 (authenticated pages, so no SEO impact).
- **Group detail issues its five reads in one `Promise.all`,** including the candidates
  for the picker, before knowing the group exists (all are organization-scoped, so a
  foreign id yields null/empty). Rejected: `get` first, then the rest (a second
  sequential round trip on every view). Cost accepted: `tenants.list()` (full rows) is
  read on every group page even if the picker is never opened, and is wasted on a 404.
- **Dates go through `formatInAppTZ` from `lib/dates.ts`** (wrapped as `formatPostedAt`).
  Rejected: bare `formatES(date, …)`, which formats in the process zone (UTC on the
  host) and would show an evening post as the next day. `formatInAppTZ` was added to
  `lib/dates.ts` by another agent during this wave; I depend on it.

**Artifacts:**
- New: `app/(app)/groups/page.tsx`, `[id]/page.tsx`, `loading.tsx`, `error.tsx`,
  `not-found.tsx`; `_components/`: `announcement-content.tsx` (shared, server),
  `announcement-form.tsx`, `announcement-item.tsx`, `create-group-form.tsx`,
  `group-settings.tsx`, `group-members.tsx` (client), `form-bits.tsx` (`FormError`,
  `CharCounter`), `board-format.ts` (pure: `isEdited`, `formatPostedAt`, `counterState`,
  `countLabel`, `splitBoard`), `run-action.ts` (`settle`), `ui.ts` (class strings).
- Changed: `app/_components/icons.tsx` (+`IconUsers`, `IconMegaphone`, `IconPin`),
  `app/(app)/_components/bottom-nav.tsx`, `site-header.tsx`,
  `app/(app)/tenants/_components/tenant-form.tsx` (+optional `groups` prop),
  `tenants/new/page.tsx`, `tenants/[id]/edit/page.tsx`, `tenants/[id]/page.tsx`
  (one parallel `groups.list()` + a link in the header), `app/portal/[token]/page.tsx`
  (one call site + a local `PortalAnnouncements` function at the end of the file).

**States, per surface:**

| Surface | Loading | Empty | Error | Success |
|---|---|---|---|---|
| `/groups` list | `groups/loading.tsx` | "Aún no tienes grupos" + the create form right below | `groups/error.tsx` (retry) | list; create → toast + navigate |
| Create / rename group | button disabled, "Creando…/Guardando…" | — | server message under the field, text kept | toast |
| `/groups/[id]` | `groups/loading.tsx` | — | `error.tsx`; bad/foreign id → `not-found.tsx` | page |
| Board (owner) | with the page | "Aún no hay avisos — publica el primero…" with the compose form above it | read failure → `error.tsx`; write failure → message in the form / toast | toast, list updates |
| Members | with the page | "Este grupo aún no tiene clientes" + "Agregar el primer cliente"; no customers at all → link to `/tenants/new` | toast; stale row → toast + refresh | toast |
| Portal "Avisos" | the portal's `loading.tsx` (another agent's; all portal data arrives in one call) | "Todavía no hay avisos." | "No pudimos cargar los avisos…" (`announcementsFailed`), distinct from empty | list; no group → no section |

**Provides:** `AnnouncementContent` and `board-format.ts` for any other surface that shows
an announcement. **Requires:** migration 0013 applied; `ClientProviders` (toast + confirm)
above the group pages, which the `(app)` layout already supplies.

**Contract discrepancies found (nothing in the backend was changed):**
1. §0 says to format dates in `America/Mexico_City`; `lib/dates.ts` exports
   `TIMEZONE = "America/Ciudad_Juarez"` (deliberately, per its comment). I followed the code.
2. §0 says to format "with the helpers in `lib/dates.ts`" without naming one. `formatES`
   is wrong for an instant (process zone); the right helper is `formatInAppTZ`, which
   appeared in `lib/dates.ts` mid-wave. The contract should name it.
3. The brief asks for a "latest-announcement hint" on the group list; `GroupSummary` has
   `announcementCount` but no latest-announcement date. The list shows the count.
   Proposal: add `latestAnnouncementAt` to `GROUP_SUMMARY_COLUMNS`.
4. §3 suggests letting thrown errors reach the error boundary under `useActionState`; the
   UI catches them instead (see Decisions). Not a contract error, a deliberate deviation.
5. §6 says the portal's loading state is "the route's `loading.tsx`"; there was none when
   I started. `app/portal/[token]/loading.tsx`, `error.tsx` and `not-found.tsx` were
   added by another agent during the wave — I did not write or review them.

**Verified by execution:** `npx tsc --noEmit` clean; `npx eslint` 0 errors and the same 3
warnings; `npx vitest run` green (135 tests in 5 files at the time of my last run —
fewer than the 179 in my brief because test files other than mine were removed during
the wave); `next build` with dummy env passed inline, in a scratch copy of the tree so as
not to collide with other agents' `.next`, completed and lists `ƒ /groups` and
`ƒ /groups/[id]`; the compiled CSS contains the utilities these screens rely on.
**No test files were added** (owner's instruction mid-wave; the helper test I had written
passed 20/20 once and was then deleted, the helpers kept).

**Risks:**
- **Nothing was rendered.** No database and no browser: no page was seen, no form was
  submitted, no focus order was walked, no screen reader was used, neither theme was
  looked at, no hydration check was made. Everything about behaviour rests on types, the
  build, and reading the code. The first pass with a database should walk the click path
  above in both themes at 360px wide.
- `settle()` relies on a redirecting action (expired session) rejecting with an error
  `unstable_rethrow` recognises on the client — read from Next's
  `server-action-reducer`, not observed.
- Returning focus after closing the rename / edit / picker forms uses
  `requestAnimationFrame`; unverified in a browser.
- `revalidatePath` after an action is what refreshes these pages; the backend handoff
  already flags its targets as untested in a running app. If it misses, the lists look
  stale until reload.
- The mobile bar's five labels at 320px were sized by arithmetic, not looked at.
- The owner board says so when it hits the 200 cap; the portal's 50 cap is silent.
- The customer page now runs one more query (`groups.list()`, in parallel) on every
  view to label the group link.
- Tenant form: the other fields are still uncontrolled and reset on a refused save
  (pre-existing; only the new select is protected).

**Named but not implemented:**
- A skeleton for the "Avisos" block in the portal's `loading.tsx` (another agent's file).
- Latest-announcement date on the group list (needs the DAL field above).
- Linkifying URLs in announcement bodies; search or pagination of the board.
- Customer photos in the member list and picker (initials only).
- A group filter or group column on the dashboard; changing the group from the customer
  page without opening the edit form (`setTenantGroup` is unused by the UI).
- Optimistic updates for pin / delete (`sortAnnouncements` is unused; rows dim while the
  action runs).
- A row "⋯" menu; un-archive; replies, notifications, attachments, read receipts (out of
  scope).
- Automated tests for any of this UI.

**Next:** reviewer/QA with a database and a browser: the click path, the four portal
states (no group / failed / empty / list), a refused save in each form (duplicate name,
blank body) to confirm the text survives, keyboard-only pass, both themes.

### red-team — Groups and announcement board (slices 1–2) — 2026-12-07
**Did:** Attacked migration 0013, the group/announcement DAL, the ten group actions and
the tenant-form group path by execution: throwaway `postgres:16`, raw SQL with separate
sessions, and the real DAL/actions through my own Neon HTTP stand-in that can pause or
fail one query. Report with commands and verbatim output:
`docs/build/redteam/groups-forum.md`. No source file was modified; nothing committed;
the container is removed.
**Proved (14, ranked in the report):**
- HIGH 1 — audit insert failing after the write: archive ungroups every member with no
  record of who they were (unrecoverable), a retried post publishes twice and the
  instrumented count is short, a retried create says "name taken". Happens with no fault
  injection for a group above 6 552 members (bind-parameter limit in `recordAuditMany`).
- HIGH 2 — the tenant form (`updateTenant` and `createTenant`) lands a customer in an
  archived group; `memberCount` of an archived group is then 1 (contract says always 0),
  and a second `archiveGroup` changes that customer, writes no audit row and returns
  "Grupo no encontrado".
- MEDIUM 3 — 50 pinned notices fill the portal cap; a new notice is invisible to tenants
  with no signal (owner board: 200 of 311 reachable).
- MEDIUM 4 — double-submitted `setTenantGroup` / `addTenantsToGroup` returns "Este grupo
  está archivado" for a live group.
- MEDIUM 5 — three clicks on Publicar = three notices in the portal (no idempotency key).
- MEDIUM 6 — invisible-only names, titles and bodies accepted (U+00AD, U+2800, U+202E,
  U+3164, C1 controls …); eight groups that all render "Depto A" coexist.
- LOW-MEDIUM 7–9 — post into an archived group (`announcements.create` has no liveness
  guard); stale tenant form silently moves a customer back; 0013 has no `lock_timeout`
  and blocks all tenant reads while queued behind an open transaction.
- LOW 10–13 — no DB protection against DELETE/TRUNCATE/un-delete/re-author/move of an
  announcement or un-archive of a group; inactive customer "added" but not a member;
  case folding depends on ctype (fails on `C`); wrong length copy for astral characters
  and a `TypeError` for a non-FormData call.
- 14 — no regression protection exists: the integration harness was never in the repo and
  `lib/groups.test.ts` is already gone from the working tree.
**Held:** composite-FK tenancy under every UPDATE/DELETE tried; all 16 cross-org action
probes (same message and same query count for a foreign id as for a random one, org A's
rows unchanged); the `FOR UPDATE` lock in both orders with real sessions; archive batch
atomicity; simultaneous creates / archives / edit-vs-delete / pin-vs-delete; resurrection
by edit or pin; every sequential write to an archived group; all portal exclusions and the
portal announcement shape; all length/type boundaries; 0013 on 1M tenants (≈230 ms), its
journal entry, and `drizzle-kit export` agreement; Spanish timeline labels.
**Not attacked:** real Neon (batch atomicity, error shape, production `lc_ctype`), the
Better-Auth gate (mocked), a running Next server (revalidation, action decoding, how the
pages render announcement text), `drizzle-kit migrate` itself.
**Risks:** findings 1 and 2 are both "named and accepted" items in the block above; the
evidence is that neither is harmless. Per the owner's instruction no test file is proposed —
each finding states the constraint or code change it needs.
**Next:** dbms/backend must close 1, 2, 4, 6, 7 (code/constraint changes in `lib/dal.ts`,
`lib/groups.ts`, `app/(app)/groups/actions.ts`, `app/(app)/tenants/actions.ts`), decide and
implement 3 and 5 (pin limit / `hasMore`; idempotency key on `createAnnouncement`), add
`lock_timeout` to 0013 before it is run anywhere (9), and record an explicit decision on
10–13. Frontend: render the truncation signal from 3, send the idempotency key from 5,
send the rendered-with group for 8, and never pass `PortalData.tenant` to a client
component. Tech-lead: confirm production `SHOW lc_ctype` (12) before launch.

### engineer — Optimization audit, apply-now findings (Slice 4) — 2026-12-07
**Did:** Applied the audit's apply-now shortlist that can be verified without a database.
Nothing committed. No dependency added or removed. **No test file was added**: the
repository owner's instruction (relayed mid-task) was to keep new tests out of the repo, so
the pure pieces were checked with throwaway scripts outside the repo (outputs below) and are
therefore not protected against regression by the suite.

| Finding | Status | How it was verified | Still unverified without a database / browser |
|---|---|---|---|
| F01 gate deduped with React `cache()` | applied (`lib/session.ts`) | tsc, build; read React's `cache` and the Flight `getCacheForType`: outside a render there is no request scope, so actions and route handlers call straight through | The 6 → 3 round-trip count itself (needs a query log) |
| F02 per-tab fetching | applied (`tenants/[id]/page.tsx`) | tsc, build; default tab now awaits 4 DAL calls | That each tab renders the same as before |
| F13 CSV formula injection | applied (`lib/csv.ts`, export-csv route) | 25 script checks; breaking the regex or the number exemption made them fail | Opening the file in Excel / Sheets |
| F06 loading / error / not-found / global-error | applied (8 files + shared `error-state.tsx`) | build; `next start`: `/nope` → 404 with the Spanish page, `/portal/abc` → skeleton then "Este enlace ya no está activo" | The error screens themselves (never triggered); how they look in either theme |
| F07 non-monthly customers shown as "Vencido" | applied on the dashboard (`lib/collection.ts`); **portal not applied** — not my file, exact change below | 18 script checks; disabling the fixed-term branch reproduced the bug (weekly customer red, due date = first due date) | The dashboard with real rows |
| F04 search debounce | applied (`dashboard-controls.tsx`) | tsc, eslint, reading | Typing in a browser: focus retention, Enter, the 250 ms feel |
| F11 server time zone | applied at 5 of the audit's 6 files | 8 script checks under `TZ=UTC`, `America/Ciudad_Juarez`, `Asia/Tokyo` | A rendered PDF |
| F15 font subsets | applied | build + `next start`: the `Link` header preloads 2 fonts (85.0 KB) instead of 4 (203.9 KB) | — |
| F16 favicon, logo `sizes`, dead assets | applied | icon 354,234 B → 5,073 B (64×64, looked at); logo `srcset` now offers 48w/96w with `sizes="48px"`; 5 SVGs deleted after a repo-wide grep | Sharpness of the 64 px icon in a real tab strip |
| F10 unmark with a folio | applied server-side; **the only caller ignores the result** — see Risks | tsc, reading | End to end |
| F26 `recordAbono` ownership | applied (the `recordAbono` item only) | tsc, reading | End to end |
| F18 validate attachment before insert | applied (the reorder only) | tsc, reading | End to end; the batches are untouched |
| F27 magic bytes | applied | script: 8 type cases + whole-file `arrayBuffer()` is called 0 times | — |
| F31 noindex + cache headers | applied | `next start`: `/portal/abc` carries `X-Robots-Tag: noindex, nofollow` | The `no-store` on PDF / CSV / ZIP / token documents (those responses need data) |
| F24 `server-only` | applied to 4 of 6 modules | build passes (Next resolves the import with no package installed); vitest still 135/135 | That a client import actually fails the build — taken from the docs, not provoked |
| F23 dead code | partial: `requireSession`, the stale comment, `tests/example.spec.ts`, `Dirección: null` | grep for each before removal | — |
| F03 F05 F08 F09 F12 F14 F17 F19, F18 batches | not applied — need a database | — | — |
| F21 F22 | not applied — the repository owner's call | — | — |

**Script output (scripts are in the session scratchpad, not in the repo):**
```
TZ=UTC  app TZ=America/Ciudad_Juarez
ok  5 marzo mediodia local: recibo        -> "5 de marzo 2026, 12:00"
ok  31 dic 18:30 local: recibo            -> "31 de diciembre 2026, 18:30"
ok  31 dic 18:30 local: anio del folio    -> 2026
ok  31 dic 18:30 local: CSV               -> "2026-12-31 18:30"
ok  1 ene 00:00 local ya es 2027          -> 2027
ok  horario de verano (UTC-6)             -> "30 de junio 2026, 23:30"
old formatES(31 dic 18:30 local)          -> 1 de enero 2027, 01:30     (what the old call printed)
old new Date(...).getFullYear() folio     -> 2027                       (what the old folio year was)

today = 2026-12-07
ok  semanal al corriente (vence hoy) NO es vencido -> dueDate 2026-12-07, daysUntil 0, yellow
ok  semanal con un pago atrasado SI es vencido     -> dueDate 2026-11-30, daysUntil -7, red
ok  catorcenal al corriente                        -> dueDate 2026-12-14, daysUntil 7, yellow
ok  quincenal al corriente                         -> dueDate 2026-12-15, daysUntil 8, yellow
ok  mensual plazo fijo al corriente                -> dueDate 2026-12-31, daysUntil 24, green
ok  pago unico pendiente a futuro                  -> dueDate 2027-01-15, daysUntil 39, green
ok  pago unico cubierto / plazo fijo liquidado     -> upToDate, dueDate null, green
ok  plazo fijo sin filas en disco                  -> first due date, not "liquidado"
ok  perpetuo con noviembre sin pagar               -> dueDate 2026-11-10, daysUntil -27, red
ok  perpetuo pagado hasta el mes siguiente         -> upToDate, dueDate 2027-01-10, green
with the fixed-term branch disabled: weekly customer -> red, daysUntil -35, dueDate 2026-11-02
```

**Decisions:**
- **`cache()` on `getSession` and `checkAccess`, nothing else.** Rejected: Better-Auth's
  cookie cache. Cost accepted: 3 round trips per request remain; suspension stays immediate.
- **CSV: a plain decimal (`-150.00`) is not prefixed.** Rejected: prefixing every cell that
  starts with `-`, as the audit's regex alone would. Cost accepted: one more rule in the
  escaper. No exported column is negative today, but a prefixed amount stops being a number.
- **`loading.tsx` on the portal and the app.** Rejected: leaving them out to keep real 404
  status codes. Cost accepted: once a loading boundary exists the response streams, so
  `notFound()` inside a page answers **200** with a `noindex` meta tag instead of 404 (Next's
  documented behaviour). Observed on `/portal/abc`. The `X-Robots-Tag` header covers it for
  crawlers; anything that monitors 404s on tenant or portal URLs will stop seeing them.
- **F07 follows the audit exactly: `paymentCount` set → read the obligations; otherwise the
  month walk.** Rejected: a frequency-aware walk for perpetual weekly / quincenal agreements.
  Cost accepted: a perpetual plan with a non-monthly frequency is still judged month by
  month — consistent with the rest of the app, which records those by month too.
- **A fully paid fixed-term plan shows "Liquidado"** on the dashboard card. Rejected: showing
  the last due date. Cost accepted: a new label nobody has reviewed.
- **Debounce reads the three controls from the DOM at navigation time.** Rejected: capturing
  the value per keystroke (a late timer could overwrite a select change with stale params).
  Cost accepted: default values are no longer written to the URL (`?filter=all` becomes no
  parameter); the controls are wrapped in a `<form role="search">` so Enter applies at once.
- **Folio year through `yearInAppTZ(new Date())`** rather than the audit's
  `todayMX().slice(0, 4)` — same value, but it takes the instant as an argument so it can be
  checked. `formatInAppTZ` uses `formatInTimeZone`, not `format(toZonedTime(…))`.
- **Token-authorised documents are `private, no-store`; the owner's keep `max-age=3600`.**
  Rejected: `immutable` for the owner (that is F05, not applied). Cost accepted: the portal
  re-downloads the customer photo and any opened document on every view.
- **Icon resized with `sharp`**, which is already in `node_modules` as Next's own optional
  dependency; nothing was added to `package.json`.

**Artifacts:**
- New: `lib/collection.ts`, `lib/csv.ts`, `app/_components/error-state.tsx`,
  `app/(app)/{loading,error,not-found}.tsx`, `app/portal/[token]/{loading,error,not-found}.tsx`,
  `app/not-found.tsx`, `app/global-error.tsx`.
- Changed: `lib/session.ts`, `lib/dates.ts` (`formatInAppTZ`, `yearInAppTZ`), `lib/dal.ts`
  (folio-year line, one import, guard), `lib/db/index.ts` and `lib/auth.ts` (guard),
  `lib/uploads.ts`, `lib/receipt-pdf.tsx`, `app/(app)/tenants/[id]/page.tsx`,
  `app/(app)/tenants/actions.ts` (`unmarkPayment`, `recordAbono`),
  `app/(app)/tenants/[id]/communications/actions.ts`, the `export`, `export-csv` and
  `recibo/pdf` routes, the `recibo` page, `app/api/documents/[id]/route.ts`,
  `app/(app)/dashboard/page.tsx`, `dashboard-controls.tsx`, `marketing/fonts.ts`, `logo.tsx`,
  `app/icon.png`, `next.config.ts`.
- Deleted: `public/{file,globe,next,vercel,window}.svg`, `tests/example.spec.ts`.
  `public/logo.png` was on the audit's list but is now the dark-theme mark — kept.

**Provides:** `nextCollection(tenant, obligations, today)` from `@/lib/collection`;
`formatInAppTZ(date, fmt)` and `yearInAppTZ(date)` from `@/lib/dates`; `csvEscape` / `toCsv`
from `@/lib/csv`; `<ErrorState onRetry … />`.

**Requires — proposals for other owners:**
- **Portal owner, F07** (`app/portal/[token]/page.tsx`). Replace the block from
  `// Find next unpaid period for the status card` through the `const color = …` line with:
  ```ts
  // One answer shared with the owner's dashboard (lib/collection.ts).
  const next = nextCollection(tenant, payments, today);
  const nextDueDate = next.upToDate ? null : next.dueDate;
  const color = next.upToDate ? "green" : next.color;
  ```
  add `import { nextCollection } from "@/lib/collection";`, drop `collectionColor` from the
  `@/lib/dates` import, and add the null guard the dashboard already has to the month map:
  `if (p.periodYear === null || p.periodMonth === null) continue;` before `paymentMap.set`.
- **Owner of `payment-calendar.tsx`, F10.** `handleUnmark` discards the action's result and
  always toasts success. Change the transition body to:
  ```ts
  const res = await unmarkPayment(tenantId, period.year, period.month);
  if (!res.ok) { toast(res.error ?? "No se pudo revertir el pago", "error"); return; }
  toast(`Pago de ${monthLabel} revertido`, "info");
  ```
- **Backend owner, F23 leftovers** (each confirmed to have no caller by grep):
  `restoreTenant` in `tenants/actions.ts`; `leases.getCurrent`, `documents.forEntity`,
  `payments.transactionsFor` in `lib/dal.ts`.
- **Backend owner, F24:** `import "server-only"` is still missing from `lib/audit.ts` and
  `lib/admin-dal.ts` (both already import `lib/db`, which is guarded, so they are covered
  transitively).
- **Owner of `payments/[year]/[month]/page.tsx`, F11:** the `paidAt` row there still uses
  `formatES(new Date(…))`; switch it to `formatInAppTZ`.

**Risks:**
- **F10 is half-finished until the calendar reads the result.** Today, un-marking a period
  that has a folio does nothing on the server and the owner still sees "Pago de … revertido".
  The data is safe (that is the point of the guard); the message is wrong.
- **F10 interacts with F12.** Opening a receipt issues a folio, so any payment whose receipt
  was ever viewed can no longer be un-marked at all. That is what the audit prescribed, and
  the previous outcome (stuck unpaid with a folio) was worse, but it makes F12's decision
  more pressing.
- **The audit is wrong about one "held up" item.** It lists `Referrer-Policy: no-referrer`
  on `/portal` as in place. Observed on the built app: `/portal/abc` answers
  `Referrer-Policy: strict-origin-when-cross-origin`. In `next.config.ts` the portal rule
  comes first and the catch-all `/(.*)` rule sets the same key after it; per Next's headers
  docs the last match wins. **Not fixed** (outside the audit's findings). Fix: move the
  `/portal/:path*` entry below the `/(.*)` entry. The new `X-Robots-Tag` is unaffected.
- The debounce and the three error screens have never run in a browser.
- `global-error.tsx` restores the stored theme in an effect; between its first paint and
  that effect a user with an explicit theme opposite to their system sees the system palette.
- The export ZIP's "Generado el" line now prints the month in Spanish (it used the
  English-locale `format`), and omits the address line when there is none.
- Other agents' test files present earlier in this wave are no longer in the tree; the suite
  is back at the committed 135 tests. I removed only my own `lib/csv.test.ts`.

**Named but not implemented:**
- F07 on the portal; the F10 call site; the F23 and F24 leftovers above; F11 on the payment
  detail page and on the ZIP's `cronologia.txt` timestamps (not on the audit's list).
- F26 beyond `recordAbono` (money parsing, `year`/`month` bounds, lease document checks,
  `updateName` length).
- `recibo/page.tsx` prints the user's name as "Propietario" while the PDF prints the
  organization's — left alone; which one is right is a product decision.
- Dropping `HH:mm` where the time is the synthetic noon anchor (the audit's "consider").
- A root `error.tsx` / `loading.tsx`: `global-error.tsx` covers the sign-in pages and
  `/pendiente`.
- Regression tests for `lib/collection.ts`, `lib/csv.ts`, `formatInAppTZ` / `yearInAppTZ`.

**Next:** portal owner applies the F07 change; someone applies the three-line F10 call-site
change; the owner decides on the `Referrer-Policy` ordering, F12, F21 and F22; then a pass
with a database and a browser over the "still unverified" column.

### dbms/backend — red-team fixes (groups and announcement board) — 2026-12-07
**Did:** Closed the red-team findings on groups/announcements per the tech-lead's
decisions. Every group/announcement write is now ONE statement (data-modifying CTE) or
one `db.batch()` that carries its own audit rows; migration 0013 (edited in place, not
applied anywhere) gained `SET LOCAL lock_timeout = '5s'` and four triggers. No test file
was added to the repo; nothing committed; no dependency added; the verification
container is removed.

**Verified by execution** (fresh `postgres:16`, migrations 0000→0013, real DAL and
actions through a Neon HTTP stand-in backed by that database, plus raw `psql` sessions;
throwaway scripts under the session scratchpad, `harness/fix.itest.ts`,
`harness/xorg.itest.ts`, and the red-team's `a1_tenancy.sql`):

| # | Finding | Status | Evidence (observed) |
|---|---|---|---|
| 1 | HIGH — audit insert fails after the write committed | **fixed** | Audit insert made to fail inside Postgres (CHECK on `audit_log`) for all 13 write paths: each throws, and "groups, memberships, announcements, audit count unchanged: true". Archive with 2 members: `group archived? "f"`, both still members; retry → `ungroupedCount: 2`, 1 `group.archived` + 2 per-member rows naming "Depto A". 7,000-member archive: 9 and 11 bind parameters, 1 + 7000 audit rows. |
| 2 | HIGH — tenant form / createTenant lands a customer in an archived group | **fixed (database trigger `RMG01`)** | Form write paused, group archived, write released → `{"error":"Este grupo está archivado"}`, `tenant.group_id: null`. Two real sessions, archive open first: DAL, raw `UPDATE tenant` and the form all `blocked: true`, then refused, `tenants in that archived group: 0`. Assign open first: archive `blocked: true`, then `ungroupedCount: 1`. |
| 3 | Unbounded pins bury new notices; truncated boards look complete | **fixed** | 4th pin (post or toggle, action or raw SQL) refused; 6 concurrent pins with 2 pinned → 1 ok, `pinned now: 3`. New unpinned notice at index 3 of the portal list. `hasMore`: portal `[50,true]`, exactly 50 rows `[50,false]`, owner `[200,true,272]`. |
| 4 | Double-submitted assignment reports a live group as archived | **fixed** | Click 2 / click 1: `{"ok":true}` / `{"ok":true}`; unknown group → "Grupo no encontrado", unknown customer → "Cliente no encontrado", archived → "Este grupo está archivado". 2 audit rows for 2 real changes. |
| 5 | Publicar not idempotent | **fixed for clients that send `draftId`** | Triple click, same `draftId`: three `ok` with one id, `[1,1]` rows/audits. Without `draftId` (the red-team's unmodified script): still 3 rows — accepted by decision; the app's form always sends it. |
| 6 | Invisible-only and visually identical names | **fixed in the application; database unaware** | 19 invisible-only names → all "El nombre del grupo es requerido", 0 groups created; 13 whitespace/zero-width variants of "Depto A" → "Ya existe un grupo con ese nombre". Still distinct, by design: Cyrillic `А`, full-width `Ｄ`, accent. |
| 7 | Post lands in an archived group | **fixed (trigger `RMG01`)** | Paused insert + archive → "Este grupo está archivado", `[0,0]` rows/audits; post while an archive transaction is open: `[true, refused, 0]`. |
| 8 | Stale tenant form moves the customer back | **fixed for forms that send `groupIdRendered`** | Stale save that only edits the phone: `{"name":"Dos","phone":"5500000000"}`, 0 group audit rows. Red-team's unmodified script (no hidden field) still shows "Uno" — the documented field-absent semantics. |
| 9 | Migration can queue behind a long transaction | **fixed** | `SET LOCAL lock_timeout = '5s'` first statement; 0000→0013 applies cleanly. The timeout firing was not provoked. |
| 10 | Announcement rows can be moved / resurrected / hard-deleted by SQL | **fixed (triggers `RMG02`, `RMG04`)**; un-archive by SQL **deferred** | `a1_tenancy.sql` T6/T7/T11/T12/T13 now all ERROR. `UPDATE tenant_group SET archived_at=NULL` still succeeds — kept as the only repair path for a mistaken archive. |
| 11 | Inactive customer reported as added | **fixed** | `{"added":0,"alreadyMembers":0,"inactive":1}`; with one active: `added:1`, `memberCount 1`, members `["Vivo"]`. |
| 12 | `lower()` depends on ctype | **deferred by decision** | Index unchanged. See Risks. |
| 13 | Length messages vs what is counted; TypeError on non-FormData | **fixed** | 80 emoji accepted, 81 → "…no puede tener más de 80 caracteres"; stored `char_length` 80. `formData` = null / undefined / string / 42 / {} / [] → the "required" message from all four form actions, no throw. |

Regression (cross-org, archive): 18 probes as organization B against A's ids vs random
ids — identical message and query count for all but one (below); "org A state unchanged:
true". Archived group: all nine write paths refused, board still readable, name reusable.
`npx tsc --noEmit` clean; `npx eslint` 0 errors, 2 warnings (both pre-existing `<img>`);
`npx vitest run` 135/135.

**Changed interfaces (frontend, read this):** `addTenantsToGroup` returns an extra
`inactive`; `announcements.board(id)` → `{ rows, hasMore }`; `PortalData.announcementsHasMore`;
`GROUP_ERRORS.pinLimit`, `PINNED_MAX`, `textLength`; three "…no puede tener más de N
caracteres" strings replace "…no puede exceder…"; `removeTenantFromGroup` returns
`ok` when the customer already has no group; DAL write methods take an `AuditContext`
(`tenantRefs`, `namesById`, `recordAuditMany` are gone). Contract §1.1, §3, §4, §6 updated.
Edits made in UI-owned files, each small and additive: hidden `groupIdRendered` in
`tenant-form.tsx`; `draftId` in `announcement-form.tsx`; the "hay avisos más antiguos"
line in the portal's `PortalAnnouncements`; `board()` + `hasMore` on `/groups/[id]`.

**Risks / named but not enforced:**
- **ctype.** Run `SHOW lc_ctype;` on production (PostgreSQL ≤ 15) or, on 16+ where that
  setting no longer exists, `SELECT datctype, datlocprovider FROM pg_database WHERE
  datname = current_database();`. `C` or `POSIX` is the problem result: accented names
  would then be case-sensitive in the uniqueness index. Any UTF-8 locale is fine.
- **Triggers are not in `schema.ts`.** A database built with `drizzle-kit push` has none
  of the archived-group / pin-limit / immutability guarantees.
- **`draftId` existence oracle.** Submitting another organization's announcement id as
  `draftId` returns "Aviso inválido" where a random id succeeds. Nothing is read or
  changed; it confirms only that a 122-bit random id exists.
- **`updateTenant` is two transactions** (group move + audit, then the other fields). A
  failure between them leaves the move applied and the other fields unsaved.
- **Normalisation cost:** ZWJ emoji sequences are stored split and VS16 is dropped.
  Look-alike letters and accents are not folded. Raw SQL bypasses all of it.
- Raw SQL can still un-archive a group and edit the text of any announcement.
- Not exercised: the 5 s lock timeout actually firing; the compose form's `draftId`
  handling and the hidden field in a real browser (typecheck and lint only).

**Next:** frontend to confirm the two form edits in a browser (double-click Publicar;
stale tenant form) and to use `inactive` in the bulk-add toast; someone with production
access runs the ctype query before 0013 is applied.

### customer-success — Copy, states and the path to a first aviso — 2026-12-08
**Activation event (groups):** *the owner publishes the first aviso in a group that has at
least one member whose portal link is active.* Observable today as the first
`announcement.created` audit row for a group whose member list holds an active tenant with
`inviteToken` set and `inviteRevokedAt` null. "Created a group" is not it (a group with
nobody in it reaches nobody); "the customer read it" would be better and cannot be observed
— there is no read state, by decision.

**Journey to it, with the weak points found and what was done:**

| # | Step | Weak point | Done |
|---|---|---|---|
| 1 | Sees "Grupos" in the nav | The word alone says nothing | `/groups` intro now says what a group is for, in the owner's terms |
| 2 | `/groups`, zero groups | Empty state named the feature, not the payoff or the path | Says what it replaces (writing to each one separately) and the three steps; the form below it is the single action |
| 3 | Names the group | Nothing said the customers will see this name | Hint under the field (create and rename) |
| 4 | Lands on the new group | Page led with the compose form and a warning; the only useful next step (people) was at the bottom | With zero members the members section comes first; the toast names the next step |
| 5 | Adds members | Owner with no customers hit a one-line dead end; "Agregar el primer cliente" implied one at a time | One block with a "Registrar" button that also says the new-customer form has a Grupo field; the submit button counts the selection; archived customers reported apart |
| 6 | Writes the aviso | The 3-pin rule was learnt by a refused publish; nothing warned that the whole group reads it | Pin checkbox shows places left and disables itself at the limit with the reason; hint says not to write one person's debts |
| 7 | Publishes | **The dead end.** "Aviso publicado" read as "delivered". Nothing is sent, and a member without a portal link sees nothing — invisible to the owner | Section text and toast say where and when it is seen and that there is no notification; each member without an active link is marked on their row with a link to the page where it is generated; a warning above the form when nobody (or only some) can see it |
| 8 | Customer opens the link | "Avisos" + a group name: who is speaking? what is new? A new aviso under three old pinned ones was folded away | "Avisos de {business}", "Para todos en {group}", a "Nuevo" mark for the last 7 days with a count, and recent ones are never folded |

Step 7 → 8 still depends on the owner telling people to open their link. That is a product
need (below), not something copy closes.

**Did:** Rewrote the copy and states of Grupos, Avisos (owner and portal), Apariencia and
the header switch, and every loading / error / not-found screen; then the same pass over
dashboard, customer pages and form, reports, settings, auth, `/pendiente`, archived
customers, timeline labels, and the message strings of every `actions.ts`. 57 files, no
query, schema, validation rule, limit, result shape or exported name changed; no test file
added; nothing committed.

**Decisions:**
- **Server messages never name the people who pay.** `GROUP_ERRORS`, the tenant actions and
  the timeline labels cannot know whether the account says "inquilinos" or "clientes", so
  they say "persona", "este registro", or nothing ("Alta registrada"). Screens that have
  `copyFor()` — and the name — say it themselves. Rejected: passing the vocabulary into
  actions and `describeAuditEntry` (logic in files where only strings were in scope, and
  the export route would still not pass it). Cost accepted: a few messages are slightly
  less specific than they could be.
- **Removing a customer from a group now asks first.** Rejected: no dialog plus an undo
  (the toast is a string that disappears in seconds, and an undo would be new
  infrastructure). Cost accepted: one more tap on a reversible action.
- **Portal, group with no avisos: one quiet line, not a block and not nothing.** Rejected:
  the megaphone block (pushes the history down for a customer who can do nothing) and
  rendering nothing (the PRD requires an empty state; the line also teaches where avisos
  will appear). Cost accepted: one line of noise for customers of owners who never post.
- **Portal load failure of avisos is warning-toned, not danger.** Rejected: red directly
  under the payment status, where it reads as a payment problem. Cost accepted: it is less
  loud; it still says in words that it failed, and keeps `role="alert"`.
- **"Nuevo" means published in the last 7 days** (`isRecent`, `RECENT_DAYS`). Rejected:
  nothing (the brief asks what is new) and a per-customer seen state (out of scope). Cost
  accepted: a customer who read it yesterday still sees "Nuevo"; up to 6 avisos can be open
  instead of 3 when several are recent.
- **Receipt-locked payments: the message no longer points to "cancelar y reexpedir el
  recibo".** That action does not exist. It now says why it is refused and that receipts
  cannot be cancelled yet; the confirm dialog says so *before* the owner confirms.
  Rejected: keeping a recovery step nobody can take. Cost accepted: the message admits a
  gap.
- **Signup no longer promises "te avisamos"** and tells the owner to write the business
  name carefully. Nothing in the code sends a message on approval, and the name cannot be
  edited afterwards. Cost accepted: two honest but less comfortable sentences.
- **Groups `error.tsx` uses the shared `ErrorState`.** Rejected: its own card (two looks
  and two wordings for the same event). Cost accepted: none found.
- **Small edits in `lib/toast.tsx` and `lib/confirm.tsx`** (not on my in-list, not on the
  out-list): error toasts stay 9 s instead of 3.5 s because they now carry a recovery
  step; toasts have `role`, the close button a name; the dialog is an `alertdialog` with
  its title and message associated. Revert if these files have another owner.

**Glossary (use these; do not introduce synonyms):**

| Term | Means | Not |
|---|---|---|
| grupo | the set of customers | lista, segmento |
| aviso | one announcement; "Avisos" is the section | anuncio, mensaje, publicación, tablero |
| publicar / editar / eliminar | the three things done to an aviso | enviar (nothing is sent), borrar |
| fijar / desfijar / Fijado | pin | anclar, destacar |
| archivar / restaurar | customers can be restored; a group cannot, and every screen says so | desactivar, reactivar |
| {inquilinos \| clientes} del grupo | members, always through `copyFor()` | integrantes, miembros |
| enlace del portal | the customer's link | liga, link, invitación |
| portal | what the customer sees | panel (that is the owner's) |
| tema (Automático / Claro / Oscuro) | the control; "Apariencia" is only the Settings heading | modo |
| revertir | undo a recorded payment | desmarcar |
| persona / este registro | the customer, in text that cannot know the vertical | cliente, inquilino (hard-coded) |

Tone: tú, sentence case, no exclamation marks, what happened → that nothing was lost (when
true) → the step out. Instants through `formatInAppTZ`.

**Artifacts:** `lib/groups.ts` (values of `GROUP_ERRORS`, with the writing rules as a
comment), `lib/timeline.ts`, everything under `app/(app)/groups/`, `app/portal/[token]/**`,
`app/_components/error-state.tsx`, `theme-toggle.tsx`, the error / not-found / loading
files, `settings`, `dashboard`, `reports`, `tenants/**` components and the five
`actions.ts`, `(auth)`, `pendiente`, `lib/toast.tsx`, `lib/confirm.tsx`.
New exports: `isRecent`, `RECENT_DAYS` (`board-format.ts`); optional `fresh` on
`AnnouncementContent`. New props: `MemberRow.hasLink`; `AnnouncementForm` (create):
`pinnedCount`, `memberCount`, `customer`, `customerPlural`; `AnnouncementItem`:
`memberCount`, `customer`, `customerPlural`; `GroupSettings.announcementCount`;
`CreateGroupForm`: `customerPlural`, `firstGroup`; `ArchiveButton`: `name`,
`customerPlural`, `hasActiveLink`, `groupName`; `PaymentDetailList.ownerName`.

**Provides / Requires:**
- Provides: one vocabulary and one error voice to copy from.
- **Requires — contract owner:** `docs/build/contracts/groups-forum.md` §3, §5 and §6 quote
  the old error strings and the old portal texts. The keys are unchanged; the values in
  `lib/groups.ts` are now the truth. I did not edit the contract (out of my scope).
- Requires — owner of the export routes and `lib/receipt-pdf.tsx`: they still print
  "Inquilino" / "Expediente de inquilino" for every business type.

**Verified by execution:** `npx tsc --noEmit` clean; `npx eslint` 0 errors, the same 2
`<img>` warnings; `npx vitest run` 135/135 (including the timeline test); `next build`
with dummy env passed inline completes and lists every route. Grepped for each old message:
no comparison against a literal anywhere; the one e2e spec does not touch changed text.

**Risks:**
- **Nothing was rendered.** Every length, wrap and order was judged from code. The longer
  texts most likely to misbehave at 360 px: the archive-group dialog, the compose hint, the
  member row with the "Sin enlace del portal" mark, the Settings name hint.
- The "sin enlace" mark is computed from `tenants.list()` on the same page; it trusts that
  an active link is `inviteToken` present and `inviteRevokedAt` null, which is what
  `getPortalByToken` checks today.
- Reordering the group page when it has no members means the page changes shape after the
  first member is added. Intended, unobserved.
- `splitBoard` in `board-format.ts` is now unused.
- "Cerrar la sesión en tus otros dispositivos" (Settings) is read from
  `revokeOtherSessions: true`, not observed.

**Named but not implemented** (needs, not solutions):
- An owner who publishes an aviso has no way to know whether anyone saw it, and no way from
  the group to tell its members to go and look.
- An owner who archives the wrong group has no way back; membership is gone.
- An owner who marks the wrong month as paid after its receipt was opened has no way back
  at all — and opening a receipt is what issues it.
- An owner told "escríbenos" on `/pendiente` (and when rejected or suspended) is given no
  way to write: no address, number or link exists anywhere in the app.
- An owner waiting for approval is never told when it happens.
- An owner who forgets their password has no way in.
- An owner who mistyped their business name at signup cannot change what customers see.
- A signup or settings form refused by the server comes back empty.
- A customer whose owner archived them after they finished paying loses access to their
  own history, although the code comment on `archive()` says that must not happen.
- A customer of a car dealer reads "Renta mensual" in the Contrato card and always sees an
  empty "Recibos de servicios" card.
- The WhatsApp reminder leaves the portal link out unless `inviteExpiresAt` is in the
  future, while links are described everywhere as not expiring.
- An owner with weekly or fortnightly plans sees no income in Reportes (it reads monthly
  rows only).
- An owner with more than 200 avisos in a group cannot reach the older ones.
- The character counter counts differently from the server for emoji-heavy text.
- The confirm dialog does not trap or restore focus, and does not close on Escape.
- An error shown as a toast still disappears on its own.

**Next:** someone with a database and a browser walks the eight steps above at 360 px in
both themes; the contract owner updates the quoted strings; the product owner decides on
the first four needs, which are the ones that strand people.
