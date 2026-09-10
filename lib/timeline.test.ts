import { describe, it, expect } from "vitest";
import { describeAuditEntry } from "./timeline";
import type { AuditLog } from "@/lib/db";

/**
 * The bug these exist to prevent: a new audit action ships without a Spanish
 * label, and the raw machine identifier ("payment.abono", "tenant.inviteCreated")
 * renders straight into the customer timeline. That happened once already.
 */
function entry(action: string, newValue?: unknown): AuditLog {
  return {
    id: "00000000-0000-0000-0000-000000000001",
    orgId: "org",
    actorType: "owner",
    actorId: "u1",
    action,
    entityType: "tenant",
    entityId: "t1",
    previousValue: null,
    newValue: newValue === undefined ? null : JSON.stringify(newValue),
    ipAddress: null,
    userAgent: null,
    createdAt: new Date("2026-09-10T18:00:00Z"),
  } as AuditLog;
}

/** Every action string emitted anywhere in the app. Keep in sync. */
const EMITTED_ACTIONS = [
  "tenant.created", "tenant.updated", "tenant.archived", "tenant.restored",
  "tenant.inviteCreated", "tenant.inviteRegenerated", "tenant.inviteRevoked",
  "payment.created", "payment.updated", "payment.unmarked", "payment.abono",
  "payment.acknowledged", "payment.acknowledgment_verified",
  "payment.acknowledgment_rejected",
  "bill.created", "bill.updated", "bill.deleted",
  "lease.created", "lease.updated", "lease.renewed", "lease.terminated",
  "lease.document_uploaded", "lease.document_deleted",
  "communication.created", "communication.deleted",
  "organization.created", "organization.approved", "organization.rejected",
  "organization.suspended", "organization.pending",
];

describe("describeAuditEntry", () => {
  it("never renders a raw action code for any emitted action", () => {
    for (const action of EMITTED_ACTIONS) {
      const { label } = describeAuditEntry(entry(action));
      expect(label, `${action} leaked its machine identifier`).not.toBe(action);
      expect(label).not.toMatch(/^[a-z]+\.[a-zA-Z_]+$/);
      expect(label.trim()).not.toBe("");
    }
  });

  it("degrades an unknown action to readable text rather than the code", () => {
    // A future action added without a label must not print "widget.frobnicate".
    const { label } = describeAuditEntry(entry("widget.frobnicate"));
    expect(label).toBe("Actividad registrada");
  });

  it("labels a partial abono without claiming the payment is settled", () => {
    const { label } = describeAuditEntry(
      entry("payment.abono", { amountCentavos: 50000, settled: false })
    );
    expect(label).toContain("$500.00");
    expect(label).not.toMatch(/liquidado/i);
  });

  it("says liquidado only when the abono actually settled the obligation", () => {
    const { label } = describeAuditEntry(
      entry("payment.abono", { amountCentavos: 150000, settled: true })
    );
    expect(label).toContain("$1,500.00");
    expect(label).toMatch(/liquidado/i);
  });

  it("warns that regenerating a link kills the previous one", () => {
    const { label } = describeAuditEntry(entry("tenant.inviteRegenerated"));
    expect(label).toMatch(/anterior/i);
  });

  it("translates the actor rather than printing the enum", () => {
    expect(describeAuditEntry(entry("tenant.created")).actor).toBe("Propietario");
  });

  it("gives every entry a non-empty icon", () => {
    for (const action of EMITTED_ACTIONS) {
      expect(describeAuditEntry(entry(action)).icon.trim()).not.toBe("");
    }
  });
});
