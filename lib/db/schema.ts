import { sql } from "drizzle-orm";
import {
  pgTable,
  text,
  boolean,
  timestamp,
  integer,
  smallint,
  uuid,
  date,
  numeric,
  uniqueIndex,
  index,
  customType,
  unique,
  check,
  foreignKey,
} from "drizzle-orm/pg-core";

const bytea = customType<{ data: Buffer }>({
  dataType() {
    return "bytea";
  },
});

// ─── Organization ──────────────────────────────────────────────────────────
// The billing and scoping root. Every application row belongs to exactly one
// organization. Today a user maps 1:1 to an organization (org.id is seeded
// from user.id), but the indirection exists from day one so that adding a
// second seat later is a join table rather than a migration of every table.

/** What kind of business this account runs. Drives copy and the default view. */
export const BUSINESS_TYPES = [
  "LANDLORD",
  "PROPERTY_MANAGER",
  "CAR_DEALER",
  "REAL_ESTATE",
  "OTHER",
] as const;
export type BusinessType = (typeof BUSINESS_TYPES)[number];

/** Which feature sets are switched on. A business type seeds these but does
 *  not constrain them — a dealership that starts renting enables a module,
 *  it does not migrate accounts. */
export const MODULES = [
  "RENTAL",
  "VEHICLE_FINANCING",
  "PROPERTY_FINANCING",
] as const;
export type Module = (typeof MODULES)[number];

/** Manual approval gate. New accounts land in `pending` and stay unusable
 *  until an operator approves them — this product is sold, not free. */
export const ACCESS_STATUSES = [
  "pending",
  "approved",
  "rejected",
  "suspended",
] as const;
export type AccessStatus = (typeof ACCESS_STATUSES)[number];

/** Default modules for each business type at signup. */
export const DEFAULT_MODULES: Record<BusinessType, Module[]> = {
  LANDLORD: ["RENTAL"],
  PROPERTY_MANAGER: ["RENTAL"],
  CAR_DEALER: ["VEHICLE_FINANCING"],
  REAL_ESTATE: ["RENTAL", "PROPERTY_FINANCING"],
  OTHER: ["RENTAL"],
};

export const organization = pgTable(
  "organization",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    businessType: text("business_type").notNull().default("LANDLORD"),
    // Postgres text[]; gates feature surfaces independently of businessType.
    enabledModules: text("enabled_modules")
      .array()
      .notNull()
      .default(sql`ARRAY['RENTAL']::text[]`),
    // pending | approved | rejected | suspended
    accessStatus: text("access_status").notNull().default("pending"),
    accessNote: text("access_note"),
    approvedAt: timestamp("approved_at"),
    approvedBy: text("approved_by"),
    // Owner-supplied tax data. Captured and displayed, never computed —
    // see the IVA decision: the operator provides the figures.
    ivaRate: numeric("iva_rate", { precision: 5, scale: 2 }),
    taxNote: text("tax_note"),
    // How customers pay this business. All optional.
    payBank: text("pay_bank"),
    payHolder: text("pay_holder"),
    payClabe: text("pay_clabe"),
    payNote: text("pay_note"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => [index("organization_access_status_idx").on(t.accessStatus)]
);

// ─── Better-Auth tables ────────────────────────────────────────────────────

export const user = pgTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").notNull().default(false),
  image: text("image"),
  // The org this user acts for. Nullable only so Better-Auth can insert the
  // row before the org exists; the signup action fills it in the same
  // transaction and every read path treats it as required.
  organizationId: text("organization_id"),
  // Grants the /admin approval surface. Not a general role system — there is
  // exactly one operator today and RBAC would be premature.
  isOperator: boolean("is_operator").notNull().default(false),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const session = pgTable("session", {
  id: text("id").primaryKey(),
  expiresAt: timestamp("expires_at").notNull(),
  token: text("token").notNull().unique(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
  ipAddress: text("ip_address"),
  userAgent: text("user_agent"),
  userId: text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
});

export const account = pgTable("account", {
  id: text("id").primaryKey(),
  accountId: text("account_id").notNull(),
  providerId: text("provider_id").notNull(),
  userId: text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  accessToken: text("access_token"),
  refreshToken: text("refresh_token"),
  idToken: text("id_token"),
  accessTokenExpiresAt: timestamp("access_token_expires_at"),
  refreshTokenExpiresAt: timestamp("refresh_token_expires_at"),
  scope: text("scope"),
  password: text("password"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const verification = pgTable("verification", {
  id: text("id").primaryKey(),
  identifier: text("identifier").notNull(),
  value: text("value").notNull(),
  expiresAt: timestamp("expires_at").notNull(),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

// ─── Application tables ────────────────────────────────────────────────────

// ─── Groups (0013) ─────────────────────────────────────────────────────────
// An owner's own partition of their customers — "Departamento A", "Lote 4".
// A tenant belongs to AT MOST one (nullable `tenant.group_id`).
//
// Tenancy is enforced by the database, not only by the DAL: the UNIQUE
// (id, org_id) below exists solely so that children can reference the PAIR.
// `tenant (group_id, org_id)` and `announcement (group_id, org_id)` are
// composite foreign keys, so a row of organization A physically cannot point
// at a group of organization B — whatever code, console session or future
// importer wrote it.
//
// Groups are archived (`archived_at`), never deleted. Length bounds here are
// duplicated in lib/groups.ts (Zod); change both or the CHECK will surface as
// a 500 instead of a Spanish message.

// NOTE: migration 0013 also installs TRIGGERS on `tenant` and `announcement`
// that this file cannot express (no tenant or post in an archived group, at
// most 3 pinned announcements per group, immutable announcement ownership
// columns, no hard delete). They exist only in
// drizzle/migrations/0013_groups_and_announcements.sql — see
// docs/build/data/schema-groups.md, "Triggers". A database built from this
// file alone (drizzle-kit push) does not have them.
export const tenantGroup = pgTable(
  "tenant_group",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: text("org_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    archivedAt: timestamp("archived_at"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => [
    // The target of both composite FKs. Redundant as a uniqueness guarantee
    // (id is already the PK) — it is here to be referenced.
    unique("tenant_group_id_org_unique").on(t.id, t.orgId),
    // Case-INSENSITIVE, and only among live groups: "Depto A" and "depto a"
    // are the same group to a person, and an archived name is free to reuse.
    // Accent-sensitive ("Área" ≠ "Area") — see docs/build/data/schema-groups.md.
    // Doubles as the index behind `tenant_group.org_id`'s FK for live rows.
    uniqueIndex("tenant_group_org_name_unique")
      .on(t.orgId, sql`lower(${t.name})`)
      .where(sql`${t.archivedAt} IS NULL`),
    index("tenant_group_org_idx").on(t.orgId),
    check(
      "tenant_group_name_check",
      sql`char_length(btrim(${t.name}, E' \t\n\r')) >= 1 AND char_length(${t.name}) <= 80`
    ),
  ]
);

export const tenant = pgTable(
  "tenant",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: text("org_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    // Nullable since 0010. An address is the identity of a rental unit but is
    // meaningless to a dealership financing a car, where the subject of the
    // agreement is the vehicle. Requiredness is a business-type rule enforced
    // at the trust boundary (see `TenantSchema` in tenants/actions.ts), not a
    // column constraint — because the same column serves both verticals.
    address: text("address"),
    phone: text("phone"),
    // No DB-level FK to `document` (would create a type-inference cycle
    // between the two tables) — the relationship is enforced in the DAL.
    photoDocumentId: uuid("photo_document_id"),
    // Money stored as integer centavos (e.g. 500000 = $5,000.00 MXN)
    rentAmountCentavos: integer("rent_amount_centavos").notNull(),
    // Move-in date; due day is derived via extract(day from rent_since)
    rentSince: date("rent_since").notNull(),

    // ── Payment plan (0010) ────────────────────────────────────────────────
    // Two ORTHOGONAL axes. A single `plan_type` enum mixing "how often" with
    // "how long" would force a combinatorial explosion within a year: weekly
    // perpetual rent and monthly fixed-term financing both exist.

    /** SEMANAL | CATORCENAL | QUINCENAL | MENSUAL | UNICO — see lib/schedule.ts */
    frequency: text("frequency").notNull().default("MENSUAL"),
    /** PERPETUO (no end; rentals) | PLAZO_FIJO (N payments; financing) */
    term: text("term").notNull().default("PERPETUO"),
    /**
     * QUINCENAL only: the two calendar days of the month a payment falls due.
     * A in 1–15, B in 16–31, where 31 means "last day of the month" and is
     * clamped by `dueDateFor`. Quincenal is 24 payments a year on two fixed
     * days — NOT 26 payments every 14 days, which is CATORCENAL.
     */
    anchorDayA: smallint("anchor_day_a"),
    anchorDayB: smallint("anchor_day_b"),
    /** PLAZO_FIJO only: N. Null for PERPETUO — there is no denominator. */
    paymentCount: integer("payment_count"),
    /**
     * What the thing being financed is worth — the vehicle's price, the lot's
     * price. Not the same as the sum of payments, and the difference between
     * them IS the cost of the financing, which is the number a buyer actually
     * wants and the one the app could not previously show at all.
     */
    assetValueCentavos: integer("asset_value_centavos"),

    /**
     * The first obligation's due date. For rentals this equals `rentSince`
     * (backfilled that way in 0010); for financing the contract date and the
     * first due date are genuinely different, so they get separate columns
     * rather than one overloaded one.
     */
    firstDueDate: date("first_due_date").notNull(),

    // ── Financing attributes (0010) — captured, never computed ────────────
    /** CAR_DEALER free text: marca, modelo, año. */
    vehicleDescription: text("vehicle_description"),
    /** Enganche, integer centavos. Not part of the schedule. */
    downPaymentCentavos: integer("down_payment_centavos"),
    /**
     * DISPLAY ONLY. v1 is a date generator, not an amortisation engine: this
     * never generates an installment, a balance or a capital/interest split.
     * Stored as NUMERIC so no float ever reaches the money path.
     */
    annualRatePercent: numeric("annual_rate_percent", { precision: 6, scale: 2 }),
    // Percentage late fee, e.g. "5.00" = 5%
    lateFeePercent: numeric("late_fee_percent", { precision: 5, scale: 2 })
      .notNull()
      .default("0"),
    // Days after due date before late fee kicks in
    lateFeeGraceDays: smallint("late_fee_grace_days").notNull().default(0),
    active: boolean("active").notNull().default(true),
    archivedAt: timestamp("archived_at"),
    // Frictionless customer portal. The link never expires on a clock: a
    // 48-month financing customer needs it for four years, and a timer just
    // manufactures support calls. Access ends only when the owner revokes it.
    inviteToken: text("invite_token").unique(),
    inviteRevokedAt: timestamp("invite_revoked_at"),
    // DEPRECATED. Kept so historical values survive; no code writes it and
    // no code reads it for authorization. Revocation is the only gate.
    inviteExpiresAt: timestamp("invite_expires_at"),
    /**
     * The group this customer belongs to, or null (0013). At most one.
     * The foreign key is the PAIR (group_id, org_id) — see `tenantGroup`.
     */
    groupId: uuid("group_id"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => [
    index("tenant_org_active_idx").on(t.orgId, t.active),
    index("tenant_org_id_idx").on(t.orgId, t.id),
    // NO ACTION rather than RESTRICT: deleting an organization cascades to
    // both its groups and its tenants in one statement, and NO ACTION is
    // checked at the end of that statement (when both are gone) where
    // RESTRICT would fail mid-cascade. MATCH SIMPLE: a null group_id is not
    // checked, which is what "no group" means.
    foreignKey({
      name: "tenant_group_id_org_id_tenant_group_fk",
      columns: [t.groupId, t.orgId],
      foreignColumns: [tenantGroup.id, tenantGroup.orgId],
    }),
    // Backs the FK and "members of this group". Partial: most tenants of
    // most organizations have no group, and those rows need no entry.
    index("tenant_group_member_idx")
      .on(t.groupId, t.orgId)
      .where(sql`${t.groupId} IS NOT NULL`),
  ]
);

// ─── Announcements (0013) ──────────────────────────────────────────────────
// A one-way board per group: the owner posts, the group's tenants read it in
// their portal. Soft-deleted only (`deleted_at`) — no code path issues a
// DELETE against this table. `body` and `title` are PLAIN TEXT and must be
// rendered as text.

export const announcement = pgTable(
  "announcement",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    // Denormalized like every other child table, and half of the composite FK.
    orgId: text("org_id").notNull(),
    groupId: uuid("group_id").notNull(),
    title: text("title"),
    body: text("body").notNull(),
    pinned: boolean("pinned").notNull().default(false),
    // user.id of the author. Text, no FK — same convention as
    // document.uploaded_by / payment_transaction.created_by.
    createdBy: text("created_by").notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    // Moves only when title/body are edited — NOT on pin/unpin or delete — so
    // `updatedAt > createdAt` means "edited" to a reader.
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
    deletedAt: timestamp("deleted_at"),
  },
  (t) => [
    // RESTRICT: announcement history outlives everything; a group that has
    // ever been posted in cannot be hard-deleted.
    foreignKey({
      name: "announcement_group_id_org_id_tenant_group_fk",
      columns: [t.groupId, t.orgId],
      foreignColumns: [tenantGroup.id, tenantGroup.orgId],
    }).onDelete("restrict"),
    // One index for both jobs: its (group_id, org_id) prefix backs the FK,
    // and the tail is the board's sort order (pinned first, newest first).
    index("announcement_group_board_idx").on(
      t.groupId,
      t.orgId,
      // nullsFirst() is Postgres's own default for DESC; spelled out because
      // drizzle otherwise emits NULLS LAST, which would not match the board's
      // plain `ORDER BY pinned DESC, created_at DESC` and so could not serve it.
      t.pinned.desc().nullsFirst(),
      t.createdAt.desc().nullsFirst()
    ),
    check(
      "announcement_body_check",
      sql`char_length(btrim(${t.body}, E' \t\n\r')) >= 1 AND char_length(${t.body}) <= 4000`
    ),
    check(
      "announcement_title_check",
      sql`${t.title} IS NULL OR (char_length(btrim(${t.title}, E' \t\n\r')) >= 1 AND char_length(${t.title}) <= 120)`
    ),
  ]
);

export const rentPayment = pgTable(
  "rent_payment",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      // Use restrict so payment history survives tenant soft-delete
      .references(() => tenant.id, { onDelete: "restrict" }),
    // Denormalized for cheap owner-scoped queries (no join needed)
    orgId: text("org_id").notNull(),
    /**
     * The obligation's identity: its 1-based ordinal within the agreement.
     * (year, month) cannot be the identity once a plan pays weekly — there
     * are 4–5 obligations in a calendar month.
     *
     * Nullable only for the degenerate case where a monthly period precedes
     * the agreement's first due date (see `monthlyNumero`); every row this
     * app writes going forward carries one.
     */
    numero: integer("numero"),
    /**
     * DISPLAY AND ROUTING attributes, not identity. Populated only for
     * MENSUAL agreements — which is what keeps
     * /tenants/[id]/payments/[year]/[month], the recibo PDF and the CSV
     * export working unchanged. Null for every other frequency.
     */
    periodYear: smallint("period_year"),
    periodMonth: smallint("period_month"),
    // Snapshotted at row creation — survives rent/fee changes
    dueDate: date("due_date").notNull(),
    expectedAmountCentavos: integer("expected_amount_centavos").notNull(),
    // Set when the obligation was settled for another amount; null = never changed.
    agreedAmountCentavos: integer("agreed_amount_centavos"),
    paidAmountCentavos: integer("paid_amount_centavos"),
    paidAt: timestamp("paid_at"),
    // Late fee snapshotted at time of charging
    lateFeeAmountCentavos: integer("late_fee_amount_centavos")
      .notNull()
      .default(0),
    lateFeePercent: numeric("late_fee_percent", { precision: 5, scale: 2 })
      .notNull()
      .default("0"),
    // efectivo | transferencia | deposito | otro
    paymentMethod: text("payment_method"),
    paymentReference: text("payment_reference"),
    note: text("note"),
    // Permanent, sequential, never reissued once assigned — see receiptCounter
    receiptNumber: text("receipt_number"),
    // Tenant-side confirmation via the public portal (simple e-signature).
    // Not authoritative on its own — a tenant claim only counts once the
    // owner verifies it below.
    acknowledgedAt: timestamp("acknowledged_at"),
    acknowledgedByName: text("acknowledged_by_name"),
    acknowledgmentComment: text("acknowledgment_comment"),
    acknowledgmentIp: text("acknowledgment_ip"),
    acknowledgmentVerifiedAt: timestamp("acknowledgment_verified_at"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => [
    // PARTIAL since 0010. As a total constraint this made a weekly or
    // fortnightly plan physically impossible to insert — two obligations in
    // one month collide, and NULL period columns collide with each other in
    // Postgres only under NULLS NOT DISTINCT, but the column was NOT NULL.
    // Restricting it to monthly rows preserves today's exact guarantee for
    // rentals while making non-monthly agreements representable at all.
    uniqueIndex("rent_payment_unique_period")
      .on(t.tenantId, t.periodYear, t.periodMonth)
      .where(sql`${t.periodYear} IS NOT NULL`),
    // The real constraint: one obligation per ordinal per agreement. This is
    // what makes generating a 48-row schedule idempotent — a retried batch
    // hits this and fails instead of double-billing the customer.
    uniqueIndex("rent_payment_tenant_numero_unique")
      .on(t.tenantId, t.numero)
      .where(sql`${t.numero} IS NOT NULL`),
    // Receipts are counted per business, so the number is unique per business.
    uniqueIndex("rent_payment_org_receipt_unique").on(t.orgId, t.receiptNumber),
    index("rent_payment_org_tenant_idx").on(t.orgId, t.tenantId),
    index("rent_payment_org_paid_idx").on(t.orgId, t.paidAt),
    // Non-monthly agreements are listed and paged by due date, never by period.
    index("rent_payment_tenant_due_idx").on(t.tenantId, t.dueDate),
  ]
);

// ─── Recibos (utility bills) ──────────────────────────────────────────────

// Owner-level bill categories: Agua, Luz, Gas, etc.
export const billType = pgTable(
  "bill_type",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: text("org_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [
    index("bill_type_org_idx").on(t.orgId),
    uniqueIndex("bill_type_org_name_unique").on(t.orgId, t.name),
  ]
);

// Individual bill instances per tenant
export const bill = pgTable(
  "bill",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenant.id, { onDelete: "restrict" }),
    orgId: text("org_id").notNull(),
    billTypeId: uuid("bill_type_id")
      .notNull()
      .references(() => billType.id, { onDelete: "restrict" }),
    periodYear: smallint("period_year"),
    periodMonth: smallint("period_month"),
    amountCentavos: integer("amount_centavos"),
    // No DB-level FK to `document` — see note on tenant.photoDocumentId.
    imageDocumentId: uuid("image_document_id"),
    paid: boolean("paid").notNull().default(false),
    paidAt: timestamp("paid_at"),
    note: text("note"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => [
    index("bill_org_tenant_idx").on(t.orgId, t.tenantId),
    index("bill_tenant_period_idx").on(t.tenantId, t.periodYear, t.periodMonth),
  ]
);

// ─── Lease ─────────────────────────────────────────────────────────────────
// Renewals are modeled as additional rows (previous row's status becomes
// "renewed"), so a tenant's full lease history is just every row ordered
// by startDate — no separate renewal table needed.

export const lease = pgTable(
  "lease",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenant.id, { onDelete: "restrict" }),
    orgId: text("org_id").notNull(),
    startDate: date("start_date").notNull(),
    endDate: date("end_date"),
    monthlyRentCentavos: integer("monthly_rent_centavos").notNull(),
    depositCentavos: integer("deposit_centavos"),
    // active | expired | terminated | renewed
    status: text("status").notNull().default("active"),
    notes: text("notes"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => [index("lease_org_tenant_idx").on(t.orgId, t.tenantId)]
);

// ─── Communication log ─────────────────────────────────────────────────────

export const communicationLog = pgTable(
  "communication_log",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenant.id, { onDelete: "restrict" }),
    orgId: text("org_id").notNull(),
    // call | sms | whatsapp | email | visit | other
    type: text("type").notNull(),
    occurredAt: timestamp("occurred_at").notNull(),
    summary: text("summary").notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [index("communication_log_org_tenant_idx").on(t.orgId, t.tenantId)]
);

// ─── Documents (files stored in the DB — replaces Vercel Blob) ───────────

export const document = pgTable(
  "document",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: text("org_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    tenantId: uuid("tenant_id").references(() => tenant.id, { onDelete: "restrict" }),
    // tenant_photo | bill_attachment | lease | amendment | inventory |
    // move_in_inspection | move_out_inspection | communication_attachment | other
    category: text("category").notNull(),
    relatedType: text("related_type"), // "tenant" | "rentPayment" | "bill" | "lease" | "communicationLog" | null
    relatedId: uuid("related_id"),
    filename: text("filename").notNull(),
    mimeType: text("mime_type").notNull(),
    sizeBytes: integer("size_bytes").notNull(),
    content: bytea("content").notNull(),
    description: text("description"),
    uploadedBy: text("uploaded_by").notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [
    index("document_org_tenant_idx").on(t.orgId, t.tenantId),
    index("document_related_idx").on(t.relatedType, t.relatedId),
  ]
);

// ─── Immutable audit log ──────────────────────────────────────────────────
// No update/delete method exists anywhere in the DAL for this table —
// that omission is the enforcement mechanism.

export const auditLog = pgTable(
  "audit_log",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: text("org_id").notNull(),
    actorType: text("actor_type").notNull(), // "owner" | "tenant" | "system"
    actorId: text("actor_id"),
    action: text("action").notNull(), // e.g. "payment.created", "tenant.updated"
    entityType: text("entity_type").notNull(),
    // text, not uuid: audit rows now reference organizations and users too,
    // whose ids are Better-Auth strings rather than UUIDs.
    entityId: text("entity_id").notNull(),
    previousValue: text("previous_value"), // JSON snapshot
    newValue: text("new_value"), // JSON snapshot
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [index("audit_log_org_entity_idx").on(t.orgId, t.entityType, t.entityId)]
);

// ─── Receipt numbering ─────────────────────────────────────────────────────
// One row per (owner, year); lastNumber increments atomically and is never
// decremented or reused, even if a receipt number is later orphaned.

export const receiptCounter = pgTable(
  "receipt_counter",
  {
    orgId: text("org_id").notNull(),
    year: smallint("year").notNull(),
    lastNumber: integer("last_number").notNull().default(0),
  },
  (t) => [uniqueIndex("receipt_counter_org_year").on(t.orgId, t.year)]
);

export type Organization = typeof organization.$inferSelect;
export type NewOrganization = typeof organization.$inferInsert;
export type User = typeof user.$inferSelect;
export type Tenant = typeof tenant.$inferSelect;
export type TenantGroup = typeof tenantGroup.$inferSelect;
export type NewTenantGroup = typeof tenantGroup.$inferInsert;
export type Announcement = typeof announcement.$inferSelect;
export type NewAnnouncement = typeof announcement.$inferInsert;
export type RentPayment = typeof rentPayment.$inferSelect;
export type BillType = typeof billType.$inferSelect;
export type Bill = typeof bill.$inferSelect;
export type Lease = typeof lease.$inferSelect;
export type CommunicationLog = typeof communicationLog.$inferSelect;
// ─── Payment transactions (abonos) ────────────────────────────────────────
// A rent_payment row is the OBLIGATION; these are the money movements against
// it. Weekly auto financing is paid in abonos — $500 on Tuesday, $1,000 on
// Friday — which a single paid_amount/paid_at pair on the obligation cannot
// express. The obligation keeps a running paid_amount_centavos as a cached
// total; these rows are the authoritative history behind it.

export const paymentTransaction = pgTable(
  "payment_transaction",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    paymentId: uuid("payment_id")
      .notNull()
      // restrict, like every other child: the money history outlives edits.
      .references(() => rentPayment.id, { onDelete: "restrict" }),
    orgId: text("org_id").notNull(),
    tenantId: uuid("tenant_id").notNull(),
    amountCentavos: integer("amount_centavos").notNull(),
    receivedAt: timestamp("received_at").notNull(),
    // efectivo | transferencia | deposito | otro
    method: text("method"),
    reference: text("reference"),
    note: text("note"),
    /**
     * Where this row came from. `migracion` marks history imported from an
     * operator's paper records: it is excluded from punctuality and period
     * reports, because importing a year of payments dated exactly on their due
     * date would otherwise show every customer at 100% on time — including the
     * one four months behind. This cannot be reconstructed after the fact,
     * which is why it exists from day one.
     */
    source: text("source").notNull().default("captura"),
    createdBy: text("created_by").notNull(),
    // Marks a movement that no longer counts (its payment was reverted). Never deleted.
    reversedAt: timestamp("reversed_at"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [
    index("payment_transaction_payment_idx").on(t.paymentId),
    index("payment_transaction_org_tenant_idx").on(t.orgId, t.tenantId),
  ]
);

export type PaymentTransaction = typeof paymentTransaction.$inferSelect;
export type NewPaymentTransaction = typeof paymentTransaction.$inferInsert;

// ─── Ya pagué (customer payment reports) ──────────────────────────────────
// A claim from the customer's portal that a payment was made. Not money yet:
// the owner confirms it, which is what writes a payment_transaction.

export const paymentReport = pgTable(
  "payment_report",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: text("org_id").notNull(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenant.id, { onDelete: "restrict" }),
    dueDate: date("due_date").notNull(),
    amountCentavos: integer("amount_centavos").notNull(),
    paidOn: date("paid_on").notNull(),
    method: text("method").notNull(),
    reference: text("reference"),
    // pending | confirmed | rejected
    status: text("status").notNull().default("pending"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    resolvedAt: timestamp("resolved_at"),
    resolvedBy: text("resolved_by"),
  },
  (t) => [
    check("payment_report_amount_check", sql`${t.amountCentavos} > 0`),
    check(
      "payment_report_status_check",
      sql`${t.status} IN ('pending','confirmed','rejected')`
    ),
    check(
      "payment_report_reference_check",
      sql`${t.reference} IS NULL OR char_length(${t.reference}) <= 200`
    ),
    // One open claim per customer: the portal has no login, so this is also
    // what bounds how much a leaked link can write.
    uniqueIndex("payment_report_one_pending")
      .on(t.tenantId)
      .where(sql`${t.status} = 'pending'`),
    index("payment_report_org_status_idx").on(t.orgId, t.status),
  ]
);

export type PaymentReport = typeof paymentReport.$inferSelect;
export type NewPaymentReport = typeof paymentReport.$inferInsert;

export type Document = typeof document.$inferSelect;
export type AuditLog = typeof auditLog.$inferSelect;
export type NewTenant = typeof tenant.$inferInsert;
export type NewRentPayment = typeof rentPayment.$inferInsert;
export type NewBill = typeof bill.$inferInsert;
export type NewLease = typeof lease.$inferInsert;
export type NewCommunicationLog = typeof communicationLog.$inferInsert;
export type NewDocument = typeof document.$inferInsert;
export type NewAuditLog = typeof auditLog.$inferInsert;
