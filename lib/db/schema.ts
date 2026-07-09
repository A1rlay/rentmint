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
} from "drizzle-orm/pg-core";

const bytea = customType<{ data: Buffer }>({
  dataType() {
    return "bytea";
  },
});

// ─── Better-Auth tables ────────────────────────────────────────────────────

export const user = pgTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").notNull().default(false),
  image: text("image"),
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

export const tenant = pgTable(
  "tenant",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    ownerId: text("owner_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    address: text("address").notNull(),
    phone: text("phone"),
    // No DB-level FK to `document` (would create a type-inference cycle
    // between the two tables) — the relationship is enforced in the DAL.
    photoDocumentId: uuid("photo_document_id"),
    // Money stored as integer centavos (e.g. 500000 = $5,000.00 MXN)
    rentAmountCentavos: integer("rent_amount_centavos").notNull(),
    // Move-in date; due day is derived via extract(day from rent_since)
    rentSince: date("rent_since").notNull(),
    // Percentage late fee, e.g. "5.00" = 5%
    lateFeePercent: numeric("late_fee_percent", { precision: 5, scale: 2 })
      .notNull()
      .default("0"),
    // Days after due date before late fee kicks in
    lateFeeGraceDays: smallint("late_fee_grace_days").notNull().default(0),
    active: boolean("active").notNull().default(true),
    archivedAt: timestamp("archived_at"),
    // Frictionless tenant portal — unique token, valid 30 days
    inviteToken: text("invite_token").unique(),
    inviteExpiresAt: timestamp("invite_expires_at"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => [
    index("tenant_owner_active_idx").on(t.ownerId, t.active),
    index("tenant_owner_id_idx").on(t.ownerId, t.id),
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
    ownerId: text("owner_id").notNull(),
    periodYear: smallint("period_year").notNull(),
    periodMonth: smallint("period_month").notNull(),
    // Snapshotted at row creation — survives rent/fee changes
    dueDate: date("due_date").notNull(),
    expectedAmountCentavos: integer("expected_amount_centavos").notNull(),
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
    receiptNumber: text("receipt_number").unique(),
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
    uniqueIndex("rent_payment_unique_period").on(
      t.tenantId,
      t.periodYear,
      t.periodMonth
    ),
    index("rent_payment_owner_tenant_idx").on(t.ownerId, t.tenantId),
    index("rent_payment_owner_paid_idx").on(t.ownerId, t.paidAt),
  ]
);

// ─── Recibos (utility bills) ──────────────────────────────────────────────

// Owner-level bill categories: Agua, Luz, Gas, etc.
export const billType = pgTable(
  "bill_type",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    ownerId: text("owner_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [
    index("bill_type_owner_idx").on(t.ownerId),
    uniqueIndex("bill_type_owner_name_unique").on(t.ownerId, t.name),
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
    ownerId: text("owner_id").notNull(),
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
    index("bill_owner_tenant_idx").on(t.ownerId, t.tenantId),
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
    ownerId: text("owner_id").notNull(),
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
  (t) => [index("lease_owner_tenant_idx").on(t.ownerId, t.tenantId)]
);

// ─── Communication log ─────────────────────────────────────────────────────

export const communicationLog = pgTable(
  "communication_log",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenant.id, { onDelete: "restrict" }),
    ownerId: text("owner_id").notNull(),
    // call | sms | whatsapp | email | visit | other
    type: text("type").notNull(),
    occurredAt: timestamp("occurred_at").notNull(),
    summary: text("summary").notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [index("communication_log_owner_tenant_idx").on(t.ownerId, t.tenantId)]
);

// ─── Documents (files stored in the DB — replaces Vercel Blob) ───────────

export const document = pgTable(
  "document",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    ownerId: text("owner_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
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
    index("document_owner_tenant_idx").on(t.ownerId, t.tenantId),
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
    ownerId: text("owner_id").notNull(),
    actorType: text("actor_type").notNull(), // "owner" | "tenant" | "system"
    actorId: text("actor_id"),
    action: text("action").notNull(), // e.g. "payment.created", "tenant.updated"
    entityType: text("entity_type").notNull(),
    entityId: uuid("entity_id").notNull(),
    previousValue: text("previous_value"), // JSON snapshot
    newValue: text("new_value"), // JSON snapshot
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [index("audit_log_owner_entity_idx").on(t.ownerId, t.entityType, t.entityId)]
);

// ─── Receipt numbering ─────────────────────────────────────────────────────
// One row per (owner, year); lastNumber increments atomically and is never
// decremented or reused, even if a receipt number is later orphaned.

export const receiptCounter = pgTable(
  "receipt_counter",
  {
    ownerId: text("owner_id").notNull(),
    year: smallint("year").notNull(),
    lastNumber: integer("last_number").notNull().default(0),
  },
  (t) => [uniqueIndex("receipt_counter_owner_year").on(t.ownerId, t.year)]
);

export type User = typeof user.$inferSelect;
export type Tenant = typeof tenant.$inferSelect;
export type RentPayment = typeof rentPayment.$inferSelect;
export type BillType = typeof billType.$inferSelect;
export type Bill = typeof bill.$inferSelect;
export type Lease = typeof lease.$inferSelect;
export type CommunicationLog = typeof communicationLog.$inferSelect;
export type Document = typeof document.$inferSelect;
export type AuditLog = typeof auditLog.$inferSelect;
export type NewTenant = typeof tenant.$inferInsert;
export type NewRentPayment = typeof rentPayment.$inferInsert;
export type NewBill = typeof bill.$inferInsert;
export type NewLease = typeof lease.$inferInsert;
export type NewCommunicationLog = typeof communicationLog.$inferInsert;
export type NewDocument = typeof document.$inferInsert;
export type NewAuditLog = typeof auditLog.$inferInsert;
