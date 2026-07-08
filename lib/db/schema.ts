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
} from "drizzle-orm/pg-core";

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
    photoUrl: text("photo_url"),
    photoBlobPath: text("photo_blob_path"),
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
    imageUrl: text("image_url"),
    imageBlobPath: text("image_blob_path"),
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

export type User = typeof user.$inferSelect;
export type Tenant = typeof tenant.$inferSelect;
export type RentPayment = typeof rentPayment.$inferSelect;
export type BillType = typeof billType.$inferSelect;
export type Bill = typeof bill.$inferSelect;
export type NewTenant = typeof tenant.$inferInsert;
export type NewRentPayment = typeof rentPayment.$inferInsert;
export type NewBill = typeof bill.$inferInsert;
