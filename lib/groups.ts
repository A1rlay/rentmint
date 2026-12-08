/**
 * Pure rules for groups and the announcement board: bounds, normalisation,
 * Zod schemas, error copy and board ordering.
 *
 * No database, no Next.js, no `server-only` import — so it is unit-testable
 * (lib/groups.test.ts) and safe to import from a Client Component for
 * `maxLength`, live counters and optimistic ordering.
 *
 * The length bounds are duplicated as CHECK constraints in migration 0013.
 * They must agree: a value Zod accepts and the CHECK rejects becomes a 500
 * instead of a Spanish message.
 */
import { z } from "zod";

// ─── Bounds ────────────────────────────────────────────────────────────────

export const GROUP_NAME_MAX = 80;
export const ANNOUNCEMENT_TITLE_MAX = 120;
export const ANNOUNCEMENT_BODY_MAX = 4000;
/** Most tenants one bulk "add to group" call may carry. */
export const BULK_ASSIGN_MAX = 200;
/** Most announcements the owner board returns (newest, pinned first). */
export const OWNER_BOARD_LIMIT = 200;
/** Most announcements a portal visitor is sent. */
export const PORTAL_BOARD_LIMIT = 50;
/**
 * Most announcements one group may have pinned at once. Enforced by a trigger
 * in migration 0013 (SQLSTATE RMG03) — the literal 3 is repeated there.
 */
export const PINNED_MAX = 3;

// ─── Error copy (es-MX) ────────────────────────────────────────────────────
// Every string an action in app/(app)/groups/actions.ts can return, in one
// place, so the contract document and the code cannot drift apart.

//
// How these are written (keep it when adding one):
//   - what happened, in plain words, then the step that gets the owner out;
//   - no blame, no "inválido" on its own, no exclamation marks;
//   - no word for the people who pay. An account calls them "inquilinos" or
//     "clientes" depending on its business type (lib/verticals.ts) and this
//     table cannot know which, so the messages say "persona" / "a quien
//     elegiste". Screens that know the word (and the name) say it themselves.
//   - the KEYS are compared against in the UI. Change values, never keys.

export const GROUP_ERRORS = {
  nameRequired: "Escribe un nombre para el grupo.",
  nameTooLong: `El nombre del grupo admite hasta ${GROUP_NAME_MAX} caracteres. Acórtalo un poco.`,
  nameTaken: "Ya tienes un grupo con ese nombre. Usa otro nombre o abre el grupo que ya existe.",
  groupNotFound:
    "No encontramos este grupo; puede que se haya archivado. Actualiza la página para ver tus grupos actuales.",
  groupArchived:
    "Este grupo está archivado y ya no admite cambios. Elige otro grupo o crea uno nuevo.",
  groupInvalid: "No pudimos identificar el grupo. Actualiza la página e inténtalo de nuevo.",
  tenantNotFound:
    "No encontramos a una de las personas que elegiste, así que no se hizo ningún cambio. Actualiza la página e inténtalo de nuevo.",
  tenantInvalid:
    "No pudimos identificar a quién elegiste. Actualiza la página e inténtalo de nuevo.",
  tenantsRequired: "Elige al menos a una persona para agregarla al grupo.",
  tenantsTooMany: `Puedes agregar hasta ${BULK_ASSIGN_MAX} personas a la vez. Agrega las primeras ${BULK_ASSIGN_MAX} y repite con el resto.`,
  tenantNotInGroup:
    "Esta persona ya no está en este grupo: se movió a otro. Actualiza la página para ver la lista al día.",
  bodyRequired: "El aviso está vacío. Escribe el texto que quieres que lean.",
  bodyTooLong: `El aviso admite hasta ${ANNOUNCEMENT_BODY_MAX} caracteres. Acórtalo o divídelo en dos avisos.`,
  titleTooLong: `El título admite hasta ${ANNOUNCEMENT_TITLE_MAX} caracteres. Acórtalo y deja el detalle para el texto del aviso.`,
  pinLimit: `Este grupo ya tiene ${PINNED_MAX} avisos fijados, que es el máximo. Desfija uno para poder fijar otro.`,
  announcementNotFound:
    "No encontramos este aviso; puede que ya se haya eliminado. Actualiza la página para ver los avisos actuales.",
  announcementInvalid:
    "No pudimos procesar este aviso. Copia tu texto, actualiza la página e inténtalo de nuevo.",
} as const;

// ─── Action results ────────────────────────────────────────────────────────
// The app's existing action shape (`{ ok, error? }`), plus per-action extras
// that are present only when `ok` is true.

export type ActionResult<Extra extends object = object> =
  | ({ ok: true; error?: undefined } & Extra)
  | { ok: false; error: string };

// ─── Normalisation ─────────────────────────────────────────────────────────

// Built with the RegExp constructor because the project compiles to ES2017,
// where TypeScript rejects Unicode property escapes in a regex LITERAL. Every
// runtime this code reaches (Node 20+, current browsers) supports them.
//
// Removed outright, because none of it is something a person typed on purpose
// and all of it is invisible:
//   \p{Cc}  controls (C0, DEL, C1 — NUL is not even storable in Postgres text)
//   \p{Cf}  format characters: zero-width space/joiners, soft hyphen, LRM/RLM,
//           bidi overrides and isolates, word joiner, BOM, tag characters
//   plus the code points that are NOT Cc/Cf but render as nothing:
//   U+034F combining grapheme joiner, U+115F/U+1160/U+3164/U+FFA0 Hangul
//   fillers, U+2800 blank braille, U+180B–U+180D/U+180F and U+FE00–U+FE0F and
//   U+E0100–U+E01EF variation selectors, U+E0000–U+E007F tags.
//
// Known cost: a ZWJ emoji sequence (a family, a flag variant, a skin-toned
// profession) is stored as its separate component emoji, and an emoji that
// relied on U+FE0F may render in its text style.
const INVISIBLE_CLASS =
  "\\p{Cc}\\p{Cf}\\u034F\\u115F\\u1160\\u3164\\uFFA0\\u2800" +
  "\\u180B-\\u180D\\u180F\\uFE00-\\uFE0F\\u{E0100}-\\u{E01EF}\\u{E0000}-\\u{E007F}";
const INVISIBLE = new RegExp(`[${INVISIBLE_CLASS}]`, "gu");
/** As INVISIBLE, but leaves LF alone — for multi-line bodies. */
const INVISIBLE_EXCEPT_LF = new RegExp(`(?!\\n)[${INVISIBLE_CLASS}]`, "gu");
// A letter, digit, punctuation mark or symbol. Whitespace, lone combining
// marks and anything unassigned do not make a text "visible".
const VISIBLE = new RegExp("[\\p{L}\\p{N}\\p{P}\\p{S}]", "u");

/**
 * True when the text contains at least one character a reader can see.
 * Run it on NORMALISED text: the blank-rendering letters and symbols
 * (Hangul fillers, blank braille) are removed by normalisation, not here.
 */
export function hasVisibleText(value: string): boolean {
  return VISIBLE.test(value.replace(INVISIBLE, ""));
}

/**
 * Length the way the database counts it (`char_length`): Unicode code points,
 * not UTF-16 units. An emoji is 1, not 2. Use this — not `String.length` —
 * for any counter shown next to a bounded field.
 */
export function textLength(value: string): number {
  return Array.from(value).length;
}

/**
 * A one-line label (group name, announcement title): NFC, invisible
 * characters removed, every run of whitespace — including newlines and tabs —
 * collapsed to one space, ends trimmed.
 *
 * Two names that look the same after this ARE the same string, which is what
 * lets the unique index treat "Depto A" and "Depto A" + zero-width space as
 * one name. It does not fold look-alike letters from other scripts
 * (Cyrillic "А", full-width "Ｄ") or accents.
 */
export function normalizeSingleLine(value: string): string {
  return value
    .normalize("NFC")
    // Before stripping controls, so "a\tb" becomes "a b" rather than "ab".
    .replace(/\s+/gu, " ")
    .replace(INVISIBLE, "")
    .replace(/ {2,}/g, " ")
    .trim();
}

/**
 * Multi-line plain text (announcement body): NFC, CRLF/CR folded to LF, tabs
 * to spaces, invisible characters removed, ends trimmed. Interior blank lines
 * and indentation are the author's and are kept.
 */
export function normalizeBody(value: string): string {
  return value
    .normalize("NFC")
    .replace(/\r\n?/g, "\n")
    .replace(/[\u2028\u2029\u0085]/g, "\n")
    .replace(/\t/g, " ")
    .replace(INVISIBLE_EXCEPT_LF, "")
    .trim();
}

// ─── Schemas ───────────────────────────────────────────────────────────────

/** `FormData.get()` yields string | File | null; anything not a string is "". */
const asString = (v: unknown) => (typeof v === "string" ? v : "");

// Deliberately not z.uuid(): Zod 4 enforces RFC version/variant nibbles, and
// the only thing that matters here is "Postgres will accept this as a uuid
// literal" so a malformed id is a clean refusal instead of a 22P02 error.
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID.test(value);
}

const uuid = (message: string) =>
  z.preprocess(asString, z.string().regex(UUID, message).transform((s) => s.toLowerCase()));

export const GroupIdSchema = uuid(GROUP_ERRORS.groupInvalid);
export const TenantIdSchema = uuid(GROUP_ERRORS.tenantInvalid);
export const AnnouncementIdSchema = uuid(GROUP_ERRORS.announcementInvalid);

/**
 * Lengths are measured in code points (`textLength`), exactly as the CHECK
 * constraints measure them (`char_length`), so "80 caracteres" means the same
 * thing in the message, in Zod and in the database.
 */
const atMost = (max: number) => (s: string) => textLength(s) <= max;

export const GroupNameSchema = z.preprocess(
  asString,
  z
    .string()
    .transform(normalizeSingleLine)
    .pipe(
      z
        .string()
        .refine(hasVisibleText, GROUP_ERRORS.nameRequired)
        .refine(atMost(GROUP_NAME_MAX), GROUP_ERRORS.nameTooLong)
    )
);

const TitleSchema = z.preprocess(
  asString,
  z
    .string()
    .transform(normalizeSingleLine)
    .pipe(z.string().refine(atMost(ANNOUNCEMENT_TITLE_MAX), GROUP_ERRORS.titleTooLong))
    // An empty or invisible title is "no title", not an error.
    .transform((s) => (hasVisibleText(s) ? s : null))
);

const BodySchema = z.preprocess(
  asString,
  z
    .string()
    .transform(normalizeBody)
    .pipe(
      z
        .string()
        .refine(hasVisibleText, GROUP_ERRORS.bodyRequired)
        .refine(atMost(ANNOUNCEMENT_BODY_MAX), GROUP_ERRORS.bodyTooLong)
    )
);

/** Checkbox semantics: present with a truthy value means on. */
const CheckboxSchema = z.preprocess(
  (v) => v === true || v === "on" || v === "true" || v === "1",
  z.boolean()
);

/** Body first, so the message a user sees first is about the required field. */
export const AnnouncementContentSchema = z.object({
  body: BodySchema,
  title: TitleSchema,
});

/**
 * The compose form's optional idempotency key: a uuid the client generates
 * once per draft and the server uses as the row id. Absent or empty → null
 * (the server generates one); anything else must be a uuid.
 */
const DraftIdSchema = z.preprocess(
  (v) => (typeof v === "string" && v.trim() !== "" ? v.trim() : null),
  z
    .string()
    .regex(UUID, GROUP_ERRORS.announcementInvalid)
    .transform((s) => s.toLowerCase())
    .nullable()
);

export const NewAnnouncementSchema = AnnouncementContentSchema.extend({
  pinned: CheckboxSchema,
  draftId: DraftIdSchema,
});

/**
 * Reads one field from what a server action received as `formData`.
 *
 * Actions are addressable endpoints: the argument is whatever the caller
 * sent, and may be null, a string or a plain object. Anything that is not
 * FormData-shaped reads as "field absent", so the action answers with its
 * ordinary validation message instead of a TypeError.
 */
export function formField(formData: unknown, name: string): unknown {
  if (
    formData === null ||
    typeof formData !== "object" ||
    typeof (formData as { get?: unknown }).get !== "function"
  ) {
    return null;
  }
  return (formData as { get(name: string): unknown }).get(name);
}

export const TenantIdListSchema = z
  .array(TenantIdSchema, { message: GROUP_ERRORS.tenantsRequired })
  .min(1, GROUP_ERRORS.tenantsRequired)
  // Bounded BEFORE de-duplication so the cap is on what the client sent.
  .max(BULK_ASSIGN_MAX, GROUP_ERRORS.tenantsTooMany)
  .transform((ids) => [...new Set(ids)]);

/** The first issue's message — the shape every action in this app returns. */
export function firstError(error: z.ZodError): string {
  return error.issues[0]?.message ?? "Revisa los datos e inténtalo de nuevo.";
}

// ─── The tenant form's optional `groupId` field ────────────────────────────

export type GroupFieldIntent =
  /** Field not in the form at all → leave the tenant's group untouched. */
  | { kind: "absent" }
  /** Field present and empty → no group. */
  | { kind: "clear" }
  | { kind: "set"; groupId: string }
  | { kind: "invalid" };

/**
 * Reads the tenant form's `groupId` field. The three-way split matters:
 * a form that does not render the field (every form that predates groups)
 * must not silently ungroup the customer on save.
 */
export function parseGroupField(raw: unknown): GroupFieldIntent {
  if (raw === null || raw === undefined) return { kind: "absent" };
  if (typeof raw !== "string") return { kind: "invalid" };
  const value = raw.trim();
  if (value === "") return { kind: "clear" };
  if (!UUID.test(value)) return { kind: "invalid" };
  return { kind: "set", groupId: value.toLowerCase() };
}

// ─── Board ordering ────────────────────────────────────────────────────────

export type BoardOrderable = { id: string; pinned: boolean; createdAt: Date | string };

const time = (v: Date | string) => (v instanceof Date ? v.getTime() : new Date(v).getTime());

/**
 * Pinned first, then newest first, then id descending as a total-order
 * tiebreak. This is the same order the DAL's SQL produces
 * (`ORDER BY pinned DESC, created_at DESC, id DESC`); it exists in TypeScript
 * so a client can re-sort after an optimistic pin without a round trip.
 */
export function compareAnnouncements(a: BoardOrderable, b: BoardOrderable): number {
  if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
  const dt = time(b.createdAt) - time(a.createdAt);
  if (dt !== 0) return dt;
  if (a.id === b.id) return 0;
  return a.id < b.id ? 1 : -1;
}

/** Non-mutating sort by `compareAnnouncements`. */
export function sortAnnouncements<T extends BoardOrderable>(items: readonly T[]): T[] {
  return [...items].sort(compareAnnouncements);
}

// ─── Driver error classification ───────────────────────────────────────────

/**
 * Finds a Postgres SQLSTATE on an error or anywhere down its `cause` chain.
 * drizzle wraps the driver's error (DrizzleQueryError → cause: NeonDbError),
 * so the code is not reliably on the object that was caught.
 */
export function pgErrorCode(error: unknown): string | null {
  let current: unknown = error;
  for (let depth = 0; depth < 5 && current && typeof current === "object"; depth++) {
    const code = (current as { code?: unknown }).code;
    if (typeof code === "string" && /^[0-9A-Z]{5}$/.test(code)) return code;
    current = (current as { cause?: unknown }).cause;
  }
  return null;
}

export const isUniqueViolation = (e: unknown) => pgErrorCode(e) === "23505";
export const isForeignKeyViolation = (e: unknown) => pgErrorCode(e) === "23503";
// Raised by the triggers in migration 0013 — see section 4 of that file.
/** RMG01: the target group is archived. */
export const isGroupArchivedViolation = (e: unknown) => pgErrorCode(e) === "RMG01";
/** RMG03: the group already has PINNED_MAX pinned announcements. */
export const isPinLimitViolation = (e: unknown) => pgErrorCode(e) === "RMG03";
