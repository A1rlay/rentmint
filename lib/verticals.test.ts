import { describe, it, expect } from "vitest";
import { copyFor, hasModule, BUSINESS_TYPE_LABEL, MODULE_LABEL } from "./verticals";
import { BUSINESS_TYPES, MODULES, DEFAULT_MODULES } from "./db/schema";

describe("copyFor", () => {
  it("gives a car dealership customer vocabulary, not tenant vocabulary", () => {
    const c = copyFor("CAR_DEALER");
    expect(c.listTitle).toBe("Tus clientes");
    expect(c.customer).toBe("cliente");
    expect(c.customerPlural).toBe("clientes");
    // The bug this exists to prevent: a dealership reading "Inquilinos".
    expect(JSON.stringify(c)).not.toMatch(/inquilino/i);
  });

  it("keeps tenant vocabulary for a landlord", () => {
    const c = copyFor("LANDLORD");
    expect(c.listTitle).toBe("Tus inquilinos");
    expect(c.customer).toBe("inquilino");
  });

  it("treats a property manager as a rental business", () => {
    expect(copyFor("PROPERTY_MANAGER")).toEqual(copyFor("LANDLORD"));
  });

  it("gives a real-estate account customer vocabulary and property subjects", () => {
    const c = copyFor("REAL_ESTATE");
    expect(c.customer).toBe("cliente");
    expect(c.subject).toBe("propiedad");
  });

  it("falls back to generic copy for an unknown type rather than throwing", () => {
    // A business type read from the database that this build doesn't know
    // about should read a little bland, not crash the dashboard.
    const c = copyFor("SOMETHING_NEW");
    expect(c.customer).toBe("cliente");
    expect(c.listTitle).toBe("Tus clientes");
  });

  it("covers every declared business type with non-empty copy", () => {
    // Recurses: `intake` and `plan` are nested objects, and a blank label
    // inside one of them is exactly as broken as a blank label at the top
    // level — an operator sees "" either way.
    function assertNoEmptyStrings(value: unknown, path: string): void {
      if (typeof value === "string") {
        expect(value.trim(), `${path} must not be empty`).not.toBe("");
        return;
      }
      if (typeof value === "boolean") return;
      expect(value, `${path} must be present`).toBeTruthy();
      for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
        assertNoEmptyStrings(v, `${path}.${k}`);
      }
    }
    for (const t of BUSINESS_TYPES) assertNoEmptyStrings(copyFor(t), t);
  });

  it("shapes rental intake as a perpetual monthly agreement", () => {
    // The rental operator is never asked how often rent is paid: 99% are
    // monthly and a forced choice they have no opinion about is friction.
    for (const t of ["LANDLORD", "PROPERTY_MANAGER"]) {
      const c = copyFor(t);
      expect(c.intake.kind).toBe("renta");
      expect(c.intake.subjectRequired).toBe(true);
      expect(c.intake.asksTitleStatus).toBe(false);
      expect(c.intake.subjectLabel).toMatch(/inmueble/i);
    }
  });

  it("does not require an address from a dealership", () => {
    // Verified defect: `address` was universally required, which is
    // meaningless for a dealership. The vehicle takes its place.
    const c = copyFor("CAR_DEALER");
    expect(c.intake.kind).toBe("financiamiento");
    expect(c.intake.subjectLabel).toMatch(/unidad/i);
    expect(c.intake.subjectLabel).not.toMatch(/direcci/i);
    expect(c.intake.firstDueDateLabel).toBe("Fecha del primer pago");
  });

  it("asks a real-estate account for title status and nobody else", () => {
    expect(copyFor("REAL_ESTATE").intake.asksTitleStatus).toBe(true);
    for (const t of BUSINESS_TYPES) {
      if (t === "REAL_ESTATE") continue;
      expect(copyFor(t).intake.asksTitleStatus, t).toBe(false);
    }
  });

  it("never requires a subject it cannot name", () => {
    // The catch-all vertical does not know what the customer is paying for,
    // so it must not make that field required.
    expect(copyFor("OTHER").intake.subjectRequired).toBe(false);
  });

  it("gives every vertical both plan labels, so no screen invents one", () => {
    for (const t of BUSINESS_TYPES) {
      const p = copyFor(t).plan;
      // "Pagos restantes" needs a denominator; "Pagos hechos" does not.
      // Both must exist everywhere because the same row renders both.
      expect(p.paymentsRemainingLabel).toBe("Pagos restantes");
      expect(p.paymentsMadeLabel).toBe("Pagos hechos");
      expect(p.balanceLabel).toBe("Saldo pendiente");
    }
  });

  it("labels every business type and module", () => {
    for (const t of BUSINESS_TYPES) expect(BUSINESS_TYPE_LABEL[t]).toBeTruthy();
    for (const m of MODULES) expect(MODULE_LABEL[m]).toBeTruthy();
  });
});

describe("DEFAULT_MODULES", () => {
  it("gives every business type at least one module", () => {
    for (const t of BUSINESS_TYPES) {
      expect(DEFAULT_MODULES[t].length).toBeGreaterThan(0);
    }
  });

  it("only ever names real modules", () => {
    for (const t of BUSINESS_TYPES) {
      for (const m of DEFAULT_MODULES[t]) {
        expect(MODULES).toContain(m);
      }
    }
  });

  it("starts a dealership on vehicle financing, not rentals", () => {
    expect(DEFAULT_MODULES.CAR_DEALER).toEqual(["VEHICLE_FINANCING"]);
  });

  it("starts a real-estate account with both renting and financing", () => {
    // The multi-vertical case that motivated separating business type from
    // enabled modules in the first place.
    expect(DEFAULT_MODULES.REAL_ESTATE).toContain("RENTAL");
    expect(DEFAULT_MODULES.REAL_ESTATE).toContain("PROPERTY_FINANCING");
  });
});

describe("hasModule", () => {
  it("detects an enabled module", () => {
    expect(hasModule(["RENTAL", "VEHICLE_FINANCING"], "VEHICLE_FINANCING")).toBe(true);
  });

  it("returns false for a module that is not enabled", () => {
    expect(hasModule(["RENTAL"], "VEHICLE_FINANCING")).toBe(false);
  });

  it("treats null and undefined as nothing enabled", () => {
    expect(hasModule(null, "RENTAL")).toBe(false);
    expect(hasModule(undefined, "RENTAL")).toBe(false);
  });
});
