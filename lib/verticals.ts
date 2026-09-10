import type { BusinessType, Module } from "@/lib/db";

/**
 * The single place a business type maps to the words the operator sees.
 *
 * Without this, every screen re-derives its own labels and they drift — a
 * dealership ends up reading "Inquilinos" on the dashboard and "Clientes"
 * in the nav. Navigation *structure* is deliberately identical across every
 * vertical; only vocabulary, empty states and units change.
 *
 * All copy is es-MX.
 */
export type VerticalCopy = {
  /** What this business calls the people who owe it money. */
  customer: string;
  customerPlural: string;
  /** Possessive heading, e.g. "Tus clientes". */
  listTitle: string;
  /** Button that starts the add flow. */
  addCustomer: string;
  /** Empty-state headline and hint. */
  emptyTitle: string;
  emptyHint: string;
  /** What the customer is paying for. */
  subject: string;
  subjectPlural: string;
  /** Label for the recurring amount. */
  amountLabel: string;
  /** Label for the tenure column — how long they've been a customer. */
  tenureLabel: string;
  /** Label for the date the relationship started, on the intake form. */
  startDateLabel: string;
  /** Emoji used in empty states, kept consistent per vertical. */
  emptyIcon: string;
  /** What the intake form asks, and how the plan fields are shaped. */
  intake: IntakeCopy;
  /** List-row and detail labels for the payment plan. */
  plan: PlanCopy;
};

/**
 * Which shape the intake form takes. A single discriminant instead of a bag of
 * booleans: "locked to monthly AND asks for a payment count" is not a state
 * this product has, so it should not be a state the type can express.
 *
 *  - `renta`          — 6 visible fields, frequency locked to Mensual behind a
 *                       "cambiar" link, perpetual, no payment count.
 *  - `financiamiento` — 8–9 visible fields, frequency selector open, payment
 *                       count and enganche asked, fixed term.
 *  - `libre`          — generic: selector open, payment count optional, so the
 *                       plan may end up perpetual or fixed.
 */
export type IntakeKind = "renta" | "financiamiento" | "libre";

export type IntakeCopy = {
  kind: IntakeKind;
  /** The "what are they paying for" field — address, vehicle, or lot. */
  subjectLabel: string;
  subjectPlaceholder: string;
  /**
   * Whether that field is required. It is NOT universal: an address is
   * meaningless for a dealership, and requiring it was a live defect.
   */
  subjectRequired: boolean;
  /** Ask "Estatus de escrituración" — inmobiliaria only. */
  asksTitleStatus: boolean;
  /** Label for the date that anchors the whole schedule. */
  firstDueDateLabel: string;
  /** Label for the per-payment amount before a frequency is chosen. */
  paymentAmountLabel: string;
};

export type PlanCopy = {
  /** Heading over the schedule on the detail page and the portal. */
  scheduleTitle: string;
  /** Row label when the next obligation is in the future. */
  nextChargeLabel: string;
  /** Row label for a perpetual agreement's count — no denominator exists. */
  paymentsMadeLabel: string;
  /** Row label for a fixed-term agreement's `n de N`. */
  paymentsRemainingLabel: string;
  /** Money still owed on unsettled obligations, excluding late fees. */
  balanceLabel: string;
  /** Row label when something is past due. */
  overdueLabel: string;
};

const RENTAL_COPY: VerticalCopy = {
  customer: "inquilino",
  customerPlural: "inquilinos",
  listTitle: "Tus inquilinos",
  addCustomer: "Agregar inquilino",
  emptyTitle: "Aún no tienes inquilinos",
  emptyHint: "Agrega tu primer inquilino para comenzar",
  subject: "inmueble",
  subjectPlural: "inmuebles",
  amountLabel: "Renta mensual",
  tenureLabel: "Inquilino desde",
  startDateLabel: "Fecha de entrada",
  emptyIcon: "🏠",
  intake: {
    kind: "renta",
    subjectLabel: "Dirección del inmueble",
    subjectPlaceholder: "Calle, número, colonia, ciudad",
    subjectRequired: true,
    asksTitleStatus: false,
    firstDueDateLabel: "Fecha de entrada",
    paymentAmountLabel: "Renta mensual",
  },
  plan: {
    scheduleTitle: "Historial de pagos",
    nextChargeLabel: "Próximo cobro",
    paymentsMadeLabel: "Pagos hechos",
    paymentsRemainingLabel: "Pagos restantes",
    balanceLabel: "Saldo pendiente",
    overdueLabel: "Monto vencido",
  },
};

const VEHICLE_COPY: VerticalCopy = {
  customer: "cliente",
  customerPlural: "clientes",
  listTitle: "Tus clientes",
  addCustomer: "Agregar cliente",
  emptyTitle: "Aún no tienes clientes",
  emptyHint: "Agrega tu primer cliente financiado para comenzar",
  subject: "unidad",
  subjectPlural: "unidades",
  amountLabel: "Pago",
  tenureLabel: "Cliente desde",
  startDateLabel: "Fecha del contrato",
  emptyIcon: "🚗",
  intake: {
    kind: "financiamiento",
    subjectLabel: "Unidad (marca, modelo, año)",
    subjectPlaceholder: "Nissan Versa 2021 blanco",
    // Free text in v1, and deliberately so: the operator already calls the
    // deal "el Jetta gris de Ramírez". It migrates cleanly into a structured
    // vehicle record later.
    subjectRequired: true,
    asksTitleStatus: false,
    firstDueDateLabel: "Fecha del primer pago",
    paymentAmountLabel: "Monto por pago",
  },
  plan: {
    scheduleTitle: "Plan de pagos",
    nextChargeLabel: "Próximo pago",
    paymentsMadeLabel: "Pagos hechos",
    paymentsRemainingLabel: "Pagos restantes",
    balanceLabel: "Saldo pendiente",
    overdueLabel: "Monto vencido",
  },
};

const PROPERTY_SALE_COPY: VerticalCopy = {
  customer: "cliente",
  customerPlural: "clientes",
  listTitle: "Tus clientes",
  addCustomer: "Agregar cliente",
  emptyTitle: "Aún no tienes clientes",
  emptyHint: "Agrega tu primer cliente para comenzar",
  subject: "propiedad",
  subjectPlural: "propiedades",
  amountLabel: "Pago",
  tenureLabel: "Cliente desde",
  startDateLabel: "Fecha del contrato",
  emptyIcon: "🏘️",
  intake: {
    kind: "financiamiento",
    subjectLabel: "Lote y manzana, o dirección",
    subjectPlaceholder: "Lote 14, Mz 3 — Los Encinos",
    subjectRequired: true,
    // The question the buyer asks on every single call. Two seconds at
    // intake, and it removes those calls once it reaches the portal.
    asksTitleStatus: true,
    firstDueDateLabel: "Fecha del primer pago",
    paymentAmountLabel: "Monto por pago",
  },
  plan: {
    scheduleTitle: "Plan de pagos",
    nextChargeLabel: "Próximo pago",
    paymentsMadeLabel: "Pagos hechos",
    paymentsRemainingLabel: "Pagos restantes",
    balanceLabel: "Saldo pendiente",
    overdueLabel: "Monto vencido",
  },
};

const GENERIC_COPY: VerticalCopy = {
  customer: "cliente",
  customerPlural: "clientes",
  listTitle: "Tus clientes",
  addCustomer: "Agregar cliente",
  emptyTitle: "Aún no tienes clientes",
  emptyHint: "Agrega tu primer cliente para comenzar",
  subject: "concepto",
  subjectPlural: "conceptos",
  amountLabel: "Monto",
  tenureLabel: "Cliente desde",
  startDateLabel: "Fecha de inicio",
  emptyIcon: "📄",
  intake: {
    kind: "libre",
    subjectLabel: "Concepto o referencia",
    subjectPlaceholder: "Local 3, plaza centro",
    // Optional: this is the catch-all vertical and we do not know what the
    // subject even is. Requiring it would be a required field with no
    // meaning, which is exactly the defect being fixed for dealerships.
    subjectRequired: false,
    asksTitleStatus: false,
    firstDueDateLabel: "Fecha del primer pago",
    paymentAmountLabel: "Monto por pago",
  },
  plan: {
    scheduleTitle: "Plan de pagos",
    nextChargeLabel: "Próximo cobro",
    paymentsMadeLabel: "Pagos hechos",
    paymentsRemainingLabel: "Pagos restantes",
    balanceLabel: "Saldo pendiente",
    overdueLabel: "Monto vencido",
  },
};

const BY_TYPE: Record<BusinessType, VerticalCopy> = {
  LANDLORD: RENTAL_COPY,
  PROPERTY_MANAGER: RENTAL_COPY,
  CAR_DEALER: VEHICLE_COPY,
  REAL_ESTATE: PROPERTY_SALE_COPY,
  OTHER: GENERIC_COPY,
};

/**
 * Copy for an organization. Falls back to the generic set rather than
 * throwing — an unrecognised business type should read a little bland, not
 * break the dashboard.
 */
export function copyFor(businessType: string): VerticalCopy {
  return BY_TYPE[businessType as BusinessType] ?? GENERIC_COPY;
}

/** Human label for the business type itself, for admin and settings screens. */
export const BUSINESS_TYPE_LABEL: Record<BusinessType, string> = {
  LANDLORD: "Arrendador",
  PROPERTY_MANAGER: "Administrador de propiedades",
  CAR_DEALER: "Automotriz",
  REAL_ESTATE: "Inmobiliaria",
  OTHER: "Otro",
};

export const MODULE_LABEL: Record<Module, string> = {
  RENTAL: "Rentas",
  VEHICLE_FINANCING: "Financiamiento de autos",
  PROPERTY_FINANCING: "Financiamiento de inmuebles",
};

/** Whether an organization has a feature switched on. */
export function hasModule(
  enabledModules: string[] | null | undefined,
  mod: Module
): boolean {
  return (enabledModules ?? []).includes(mod);
}
