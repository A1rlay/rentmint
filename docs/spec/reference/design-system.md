# RentMind design system (2027-01)

Contract order: `docs/spec/mock/index.html` (look and markup), `tokens.css` (values), this file (rules). Mock URL: add `?limpio` to hide the
screen picker, `?dark` for dark. Hashes: cobranza, cobranza-vacia, pago, pago-listo, clientes, detalle, detalle-semanal, portal, reportes, inicio, acceso.

## Direction
Product-led and calm. The buyer and the owner must believe "this tells me who to collect from today". White panels on a pale petrol wash, one rich
object per screen, plain words, the day as a sequence. **The rich object is the month strip**: one bar per payment on its due day, height by amount.
Everything around it stays quiet. Runner-up: quiet luxury; it lost because its proof is a photograph and ours is a working list.
Not cream, navy, serif, pill badges, equal cards, count-up numbers, or a tint panel per status.
**Brand:** petrol, hue 220, at least 55 degrees of hue from settled green (155). Info moved to hue 255 so it no longer matches the brand.
**Mark:** a bar and a coin that read as "r": a period and the payment that closes it. Two SVG shapes, `--mark-stem` and `--mark-coin`, 24px, minimum 20px.
**Type:** Reddit Sans (OFL, variable 200 to 900, 42 KB, true `tnum`). Compared with 13 families on the real headline. Hanken Grotesk and Figtree lost:
plainer at 15px. Albert Sans, Gantari and Wix Madefor failed the tabular test. No second family. Inter and Fraunces stop being loaded.

## Type use (weights 400, 500, 600; 700 only in the wordmark)
| Token | Use |
|---|---|
| 2xs 12 | axis labels, bottom bar |
| xs 13 | second line, hints, legend |
| sm 15 | body, buttons, nav |
| base 16 | names, inputs (stops iOS zoom) |
| lg 18 | panel and group headings |
| xl 21 | row amounts |
| 2xl 26 | second figure, totals |
| 3xl 32 | page title |
| 4xl 42 | lead figure of a screen |
| portal 48 | `.rm-due .rm-fig` only |
| display 42 to 76 | landing h1 and closing |

Type fit: "Quién te debe, cuánto y desde cuándo." 37 chars, 76px in 553px = 3 lines; 64px in 467px = 3 lines; 42px in 358px = 3 lines (screenshots).
Every amount uses `.rm-money`. Amounts show no decimals when cents are 00. Format with `Intl` es-MX.

## Spacing and layout
Inside a group 4 to 12, between parts 16 to 24, between groups 32, page edge `--page-x`. Side nav 232px from 1024; below that a 5-item bottom bar.
Content is fluid to 1760. Layout changes by **container** (`main`), not by window: 620 rows gain columns, 900 one-line rows plus the thread and the
two-part month, 1080 customer page aside, 1320 Cobranza aside. Radii: controls 10, segments and choices 14, panels 20, sheet on phone and demo 28.
Panels have a shadow and no border; dark adds `--inner-hi`. Controls 40px with a mouse, 44px on touch or under 768; main action 48px.

## Classes
| Class | What | Where |
|---|---|---|
| `rm-app` `rm-side` `rm-nav` `rm-topbar` `rm-main` `rm-bottom` | shell | every signed-in route |
| `rm-head` `rm-h1` `rm-h2` `rm-fig` `rm-money` `rm-muted` `rm-small` `rm-ink-*` | heading and text | all |
| `rm-btn` `--primary` `--tonal` `--line` `--quiet` `--lg` `--icon` `--block` | buttons. One primary per view or sheet; repeated row action is tonal | all |
| `rm-panel` `--pad` `rm-panel__head` `rm-note` `rm-kv` `rm-facts` | the only surface, and its contents | all |
| `rm-month` `rm-strip` `rm-day` `rm-bar[data-s]` `rm-key` `rm-progress` | the month. `data-s`: paid, claim, today, late, empty | Cobranza, landing, login |
| `rm-seq` `rm-group[data-tone]` `rm-row` `rm-claim` `rm-more` `rm-empty` | the sequence. `data-size="sm"` quiets not-yet-due groups | Cobranza, landing |
| `rm-work` `rm-aside` | Cobranza columns and side notes | Cobranza, customer |
| `rm-scrim` `rm-sheet` `rm-pick` `rm-seg` `rm-switch` `rm-total` `rm-done` `rm-check` | payment sheet: right panel from 768, bottom sheet below | anywhere |
| `rm-field` `rm-input` `rm-moneybox` `rm-select` `rm-error` `rm-search` | forms | all |
| `rm-dir` `rm-dir__row` `rm-status` `rm-meter` | directory; status is a dot and a word | Inquilinos |
| `rm-who` `rm-owe` `rm-detail` `rm-tabs` `rm-menu` `rm-copy` | customer page | `/tenants/[id]` |
| `rm-plan__head` `rm-track[data-long]` `rm-pay[data-s]` `rm-plan__more` | payment plan, any length. `data-long` over 60 payments | customer page; track in landing |
| `rm-portal` `rm-due` `rm-clabe` `rm-form` `rm-sent` `rm-stack` | customer portal | `/portal/[token]` |
| `rm-rep` `rm-bars` `rm-age` `rm-punct` | reports | Reportes |
| `rm-land` `rm-hero` `rm-demo` `rm-steps` `rm-for` `rm-band` `rm-phone` `rm-close` `rm-auth` | public | landing, login |

Inline `style` in the mock is a one-off margin or size. Transcribe it with utilities of the same value. `.mock` is not product.
Plan opens with the last paid payment, all unpaid due ones and the next one; earlier and later ones sit behind the two `rm-plan__more` buttons.
Old classes reskin through tokens. In globals.css `app-title` takes `--font-sans` 600 and -0.022em; `app-rail__fill` becomes flat `--t-success-solid`.

## Motion
| Moment | Token, property | Reduced motion |
|---|---|---|
| Hover, press | dur-1 ease-out; background, border, 1px translate on press | colour only |
| Tooltip | dur-1 after 80ms; opacity, 4px | no travel |
| Sheet opens | dur-3 ease-out; translate. Scrim dur-2 opacity | dur-1 fade |
| Sheet closes | dur-1 ease-in-out; opacity of sheet and scrim together | same |
| Success check | dur-4 after dur-1; stroke-dashoffset | shown drawn |
| Month progress | dur-3; transform scaleX | jumps |
| Menu, "Ya pagué" form | dur-2, dur-3; opacity and `--enter-y` | fade |
| Route change | dur-2 cross-fade of `main` (view transition) | dur-1 fade |
| Field error, filters, tabs, anchors | none | none |

## Never
Red unless overdue or destructive. Colour as the only signal: each has a word. Pills for status. White text on `--t-warning-solid` or `--expected`.
A panel inside a panel, except the landing demo. Gradient fills on bars. `transition: all`. Size change on hover. Animated bars on load.
Raw hex in a component. An amount without its reason. Tap targets under 44px on touch.
The landing follows the theme now: delete the `:root:has(.mk)` light pin.

## Contrast, measured by script from tokens.css
| Pair | Min | Light | Dark |
|---|---|---|---|
| `--fg` on `--bg` | 4.5 | 15.98 | 16.61 |
| `--fg-muted` on `--surface` | 4.5 | 6.48 | 7.42 |
| `--fg-muted` on `--bg` | 4.5 | 6.00 | 8.11 |
| `--fg-muted` on `--surface-2` | 4.5 | 5.63 | 6.41 |
| `--brand-text` on `--surface` | 4.5 | 6.74 | 9.84 |
| `--brand-text` on `--brand-tint` | 4.5 | 5.85 | 7.95 |
| `--brand-on-solid` on `--brand-solid` | 4.5 | 6.74 | 5.03 |
| `--danger-text` on `--surface` | 4.5 | 6.60 | 7.94 |
| `--danger-text` on `--bg` | 4.5 | 6.12 | 8.67 |
| `--t-warning-fg` on `--surface` | 4.5 | 6.95 | 10.19 |
| `--t-success-fg` on `--surface` | 4.5 | 7.75 | 10.05 |
| `--t-success-fg` on `--t-success-bg` | 4.5 | 6.87 | 8.29 |
| `--t-warning-fg` on `--t-warning-bg` | 4.5 | 6.20 | 8.35 |
| `--t-danger-fg` on `--t-danger-bg` | 4.5 | 6.51 | 6.86 |
| `--band-fg` on `--band` | 4.5 | 11.47 | 14.11 |
| `--band-muted` on `--band` | 4.5 | 7.51 | 8.54 |
| `--tip-fg` on `--tip-bg` | 4.5 | 17.23 | 14.68 |
| `--brand-text` on `--raised` | 4.5 | 6.74 | 7.52 |
| `--danger-text` on `--raised` | 4.5 | 6.60 | 6.06 |
| `--fg-muted` on `--surface-3` | 4.5 | 5.15 | 5.37 |
| `--line-input` on `--surface` | 3 | 3.94 | 4.51 |
| `--line-input` on `--bg` | 3 | 3.65 | 4.93 |
| `--ring` on `--bg` | 3 | 4.37 | 8.48 |
| `--ring` on `--surface` | 3 | 4.72 | 7.76 |
| `--brand-solid` on `--surface` | 3 | 6.74 | 3.44 |
| `--t-danger-solid` on `--surface` | 3 | 5.32 | 3.53 |
| `--t-warning-solid` on `--surface` | 3 | 3.34 | 7.37 |
| `--t-success-solid` on `--surface` | 3 | 5.06 | 3.65 |

Also measured and passing: all eight tone pairs (lowest 5.85 light, 6.86 dark) and white on every solid except warning (lowest 4.72).
