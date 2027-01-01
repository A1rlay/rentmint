import { describe, expect, it } from "vitest";
import type { Tenant } from "@/lib/db/schema";
import { accountFor, type LedgerRow, type LedgerTenant } from "@/lib/ledger";
import {
  buildQueue,
  isValidClabe,
  reminderText,
  whatsappUrl,
  type QueueInput,
} from "@/lib/queue";

const TODAY = "2027-01-01";

function tenant(name: string): Tenant {
  return {
    id: `tenant-${name}`,
    orgId: "org-1",
    name,
    address: null,
    phone: "6561234567",
    photoDocumentId: null,
    rentAmountCentavos: 850000,
    rentSince: "2025-06-28",
    frequency: "MENSUAL",
    term: "PERPETUO",
    anchorDayA: null,
    anchorDayB: null,
    paymentCount: 12,
    assetValueCentavos: null,
    firstDueDate: "2025-06-28",
    vehicleDescription: null,
    downPaymentCentavos: null,
    annualRatePercent: null,
    lateFeePercent: "0",
    lateFeeGraceDays: 0,
    active: true,
    archivedAt: null,
    inviteToken: null,
    inviteRevokedAt: null,
    inviteExpiresAt: null,
    groupId: null,
    createdAt: new Date("2025-06-01T00:00:00Z"),
    updatedAt: new Date("2025-06-01T00:00:00Z"),
  };
}

const LEDGER_TENANT: LedgerTenant = {
  rentSince: "2025-06-28",
  firstDueDate: "2025-06-28",
  paymentCount: 12,
  frequency: "MENSUAL",
  anchorDayA: null,
  anchorDayB: null,
  rentAmountCentavos: 850000,
  lateFeePercent: "0",
  lateFeeGraceDays: 0,
};

function due(id: string, dueDate: string, over: Partial<LedgerRow> = {}): LedgerRow {
  return {
    id,
    numero: null,
    periodYear: null,
    periodMonth: null,
    dueDate,
    expectedAmountCentavos: 850000,
    paidAmountCentavos: 0,
    paidAt: null,
    lateFeeAmountCentavos: 0,
    paymentMethod: null,
    paymentReference: null,
    receiptNumber: null,
    note: null,
    ...over,
  };
}

function paid(id: string, dueDate: string): LedgerRow {
  return due(id, dueDate, {
    paidAmountCentavos: 850000,
    paidAt: new Date(`${dueDate}T18:00:00Z`),
    paymentMethod: "efectivo",
  });
}

function item(name: string, rows: LedgerRow[]): QueueInput {
  return {
    tenant: tenant(name),
    account: accountFor(LEDGER_TENANT, rows, TODAY),
    lastReminderAt: null,
    groupName: null,
  };
}

describe("lib/queue", () => {
  it("puts an overdue customer in overdue", () => {
    const queue = buildQueue([item("Ana", [due("a", "2026-12-01")])], TODAY);
    expect(queue.overdue.map((r) => r.tenant.name)).toEqual(["Ana"]);
    expect(queue.today).toEqual([]);
    expect(queue.week).toEqual([]);
    expect(queue.later).toEqual([]);
    expect(queue.settled).toBe(0);
  });

  it("puts a customer due today in today", () => {
    const queue = buildQueue([item("Ana", [due("a", TODAY)])], TODAY);
    expect(queue.today.map((r) => r.tenant.name)).toEqual(["Ana"]);
    expect(queue.overdue).toEqual([]);
    expect(queue.week).toEqual([]);
    expect(queue.later).toEqual([]);
  });

  it("puts a customer due in 7 days in week", () => {
    const queue = buildQueue([item("Ana", [due("a", "2027-01-08")])], TODAY);
    expect(queue.week.map((r) => r.tenant.name)).toEqual(["Ana"]);
    expect(queue.overdue).toEqual([]);
    expect(queue.today).toEqual([]);
    expect(queue.later).toEqual([]);
  });

  it("puts a customer due in 8 days in later", () => {
    const queue = buildQueue([item("Ana", [due("a", "2027-01-09")])], TODAY);
    expect(queue.later.map((r) => r.tenant.name)).toEqual(["Ana"]);
    expect(queue.overdue).toEqual([]);
    expect(queue.today).toEqual([]);
    expect(queue.week).toEqual([]);
  });

  it("counts a fully paid customer as settled", () => {
    const queue = buildQueue([item("Ana", [paid("a", "2026-12-01")])], TODAY);
    expect(queue.settled).toBe(1);
    expect(queue.overdue).toEqual([]);
    expect(queue.today).toEqual([]);
    expect(queue.week).toEqual([]);
    expect(queue.later).toEqual([]);
  });

  it("orders overdue by days late, most late first", () => {
    const queue = buildQueue(
      [
        item("Ana", [due("a", "2026-12-20")]),
        item("Beto", [due("b", "2026-11-01")]),
        item("Carla", [due("c", "2026-12-15")]),
      ],
      TODAY
    );
    expect(queue.overdue.map((r) => r.tenant.name)).toEqual(["Beto", "Carla", "Ana"]);
    expect(queue.overdue.map((r) => r.daysLate)).toEqual([61, 17, 12]);
  });

  it("keeps a customer both overdue and due today only in overdue, with today's amount apart", () => {
    const queue = buildQueue(
      [item("Ana", [due("o", "2026-12-01"), due("t", TODAY)])],
      TODAY
    );
    expect(queue.overdue).toHaveLength(1);
    expect(queue.today).toEqual([]);
    expect(queue.overdue[0].owedCentavos).toBe(850000);
    expect(queue.overdue[0].count).toBe(1);
    expect(queue.overdue[0].todayCentavos).toBe(850000);
  });

  it("counts three overdue payments and one due today as one overdue row", () => {
    const queue = buildQueue(
      [
        item("Ana", [
          due("o1", "2026-10-01", { expectedAmountCentavos: 150000 }),
          due("o2", "2026-11-01", { expectedAmountCentavos: 150000 }),
          due("o3", "2026-12-01", { expectedAmountCentavos: 150000 }),
          due("t", TODAY, { expectedAmountCentavos: 150000 }),
        ]),
      ],
      TODAY
    );
    expect(queue.overdue).toHaveLength(1);
    expect(queue.today).toEqual([]);
    expect(queue.overdue[0].owedCentavos).toBe(450000);
    expect(queue.overdue[0].count).toBe(3);
    expect(queue.overdue[0].todayCentavos).toBe(150000);
  });

  it("sets todayCentavos to 0 for a row that is not overdue", () => {
    const queue = buildQueue([item("Ana", [due("t", TODAY)])], TODAY);
    expect(queue.today[0].todayCentavos).toBe(0);
  });

  it("builds a wa.me link for a 10-digit local number with 52 in front", () => {
    expect(whatsappUrl("656 123 4567", "Hola Ana")).toBe(
      "https://wa.me/526561234567?text=Hola%20Ana"
    );
  });

  it("builds a wa.me link for a 12-digit number unchanged", () => {
    expect(whatsappUrl("+52 656 123 4567", "Hola")).toBe(
      "https://wa.me/526561234567?text=Hola"
    );
  });

  it("writes the overdue reminder for one payment", () => {
    const account = accountFor(LEDGER_TENANT, [due("a", "2026-12-01")], TODAY);
    expect(
      reminderText({
        name: "Ana López",
        businessName: "Taller Sol",
        account,
        today: TODAY,
        portalUrl: null,
        pay: null,
        lateFeeCentavos: 0,
      })
    ).toBe(
      "Hola Ana, te escribo de Taller Sol. Tienes pendiente un pago de $8,500.00 que venció el 1 de diciembre."
    );
  });

  it("writes the overdue reminder for several payments", () => {
    const account = accountFor(
      LEDGER_TENANT,
      [due("a", "2026-11-01"), due("b", "2026-12-01")],
      TODAY
    );
    expect(
      reminderText({
        name: "Ana",
        businessName: "Taller Sol",
        account,
        today: TODAY,
        portalUrl: null,
        pay: null,
        lateFeeCentavos: 0,
      })
    ).toBe(
      "Hola Ana, te escribo de Taller Sol. Tienes 2 pagos pendientes por $17,000.00; el más antiguo venció el 1 de noviembre."
    );
  });

  it("writes the due-today reminder", () => {
    const account = accountFor(LEDGER_TENANT, [due("a", TODAY)], TODAY);
    expect(
      reminderText({
        name: "Ana",
        businessName: "Taller Sol",
        account,
        today: TODAY,
        portalUrl: null,
        pay: null,
        lateFeeCentavos: 0,
      })
    ).toBe("Hola Ana, te escribo de Taller Sol. Hoy vence tu pago de $8,500.00.");
  });

  it("writes the next-payment reminder", () => {
    const account = accountFor(LEDGER_TENANT, [due("a", "2027-01-08")], TODAY);
    expect(
      reminderText({
        name: "Ana",
        businessName: "Taller Sol",
        account,
        today: TODAY,
        portalUrl: null,
        pay: null,
        lateFeeCentavos: 0,
      })
    ).toBe(
      "Hola Ana, te escribo de Taller Sol. Tu próximo pago de $8,500.00 vence el 8 de enero."
    );
  });

  it("writes the all-clear reminder when nothing is owed", () => {
    const account = accountFor(LEDGER_TENANT, [paid("a", "2026-12-01")], TODAY);
    expect(
      reminderText({
        name: "Ana",
        businessName: "Taller Sol",
        account,
        today: TODAY,
        portalUrl: null,
        pay: null,
        lateFeeCentavos: 0,
      })
    ).toBe("Hola Ana, te escribo de Taller Sol. Tu cuenta está al corriente. ¡Gracias!");
  });

  it("states the late fee in the reminder when something is overdue", () => {
    const account = accountFor(LEDGER_TENANT, [due("a", "2026-12-01")], TODAY);
    const text = reminderText({
      name: "Ana",
      businessName: "Taller Sol",
      account,
      today: TODAY,
      portalUrl: null,
      pay: null,
      lateFeeCentavos: 42500,
    });
    expect(text).toContain("Con el recargo por atraso son $8,925.00.");
  });

  it("leaves the late fee out of the reminder when the fee is 0", () => {
    const account = accountFor(LEDGER_TENANT, [due("a", "2026-12-01")], TODAY);
    const text = reminderText({
      name: "Ana",
      businessName: "Taller Sol",
      account,
      today: TODAY,
      portalUrl: null,
      pay: null,
      lateFeeCentavos: 0,
    });
    expect(text).not.toContain("recargo");
  });

  it("leaves out the payment block when pay is null", () => {
    const account = accountFor(LEDGER_TENANT, [due("a", "2026-12-01")], TODAY);
    const text = reminderText({
      name: "Ana",
      businessName: "Taller Sol",
      account,
      today: TODAY,
      portalUrl: null,
      pay: null,
      lateFeeCentavos: 0,
    });
    expect(text).not.toContain("Puedes pagar así");
  });

  it("accepts the CLABE 032180000118359719 and rejects 032180000118359718", () => {
    expect(isValidClabe("032180000118359719")).toBe(true);
    expect(isValidClabe("032180000118359718")).toBe(false);
  });
});
