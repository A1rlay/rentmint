"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { z } from "zod";
import { nanoid } from "nanoid";
import { requireApprovedSession } from "@/lib/session";
import { FREQUENCIES, buildSchedule } from "@/lib/schedule";
import { dalFor } from "@/lib/dal";
import { checkMagicBytes } from "@/lib/uploads";
import { recordAudit, auditContext } from "@/lib/audit";
import { GROUP_ERRORS, parseGroupField, isGroupArchivedViolation } from "@/lib/groups";
import { fromZonedTime } from "date-fns-tz";
import {
  dueDateFor,
  computeLateFee,
  isLateFeeDue,
  parsePesosToCentavos,
  todayMX,
  formatMXN,
  parseISO,
  format,
  TIMEZONE,
} from "@/lib/dates";
import { obligationsFor } from "@/lib/ledger";


const MONEY = /^\d+(\.\d{1,2})?$/;

/** A real calendar day from 2000-01-01 through five years from today. */
function isPlausibleDate(value: string): boolean {
  const parsed = parseISO(value);
  if (Number.isNaN(parsed.getTime()) || format(parsed, "yyyy-MM-dd") !== value) return false;
  const today = todayMX();
  const latest = `${Number(today.slice(0, 4)) + 5}${today.slice(4)}`;
  return value >= "2000-01-01" && value <= latest;
}

const TenantSchema = z.object({
  name: z.string().trim().min(1, "Escribe el nombre completo.").max(200, "El nombre es demasiado largo: usa hasta 200 caracteres."),
  // Required: the reminder flow is WhatsApp-first, and a customer without a
  // phone number cannot be chased at all.
  phone: z.string().trim().min(8, "Escribe un teléfono de al menos 8 dígitos; a ese número se abren los recordatorios por WhatsApp.").max(30, "El teléfono es demasiado largo. Escribe solo el número, con lada."),
  // NOT universally required. An address is the identity of a rental unit and
  // meaningless for a dealership; the caller decides per vertical below.
  address: z.string().trim().max(500).optional(),
  amountPesos: z.string().regex(MONEY, "Escribe el monto solo con números, sin comas ni signo de pesos. Por ejemplo: 5000 o 5000.50."),
  firstDueDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Elige la fecha en el calendario del campo.")
    .refine(isPlausibleDate, "Revisa la fecha: el año no parece correcto."),
  frequency: z.enum(FREQUENCIES, { message: "Elige cada cuándo paga." }).default("MENSUAL"),
  // Quincenal only. A falls in 1–15, B in 16–31 where 31 means month end.
  anchorDayA: z.coerce.number().int().min(1).max(15).optional(),
  anchorDayB: z.coerce.number().int().min(16).max(31).optional(),
  // Absent => perpetual. Present => fixed term of exactly this many payments.
  paymentCount: z.coerce.number().int().min(1).max(600).optional(),
  assetValuePesos: z.string().regex(MONEY, "Escribe el precio solo con números, sin comas ni signo de pesos.").optional(),
  downPaymentPesos: z.string().regex(MONEY, "Escribe el enganche solo con números, sin comas ni signo de pesos.").optional(),
  // Captured and displayed on the contract; never used to compute anything.
  annualRatePercent: z.string().regex(MONEY, "Escribe la tasa solo con números. Por ejemplo: 24 o 24.5.").optional(),
  titleStatus: z.string().trim().max(200).optional(),
  vehicleDescription: z.string().trim().max(200).optional(),
  lateFeePercent: z.string().regex(MONEY, "Escribe el recargo solo con números. Por ejemplo: 5 o 2.5.").default("0"),
  lateFeeGraceDays: z.coerce.number().int().min(0).max(31).default(0),
});

/** Pull the plan fields out of a submitted form, normalising empty to absent. */
function readPlanFields(formData: FormData) {
  const opt = (k: string) => {
    const v = formData.get(k);
    const t = typeof v === "string" ? v.trim() : "";
    return t === "" ? undefined : t;
  };
  return {
    name: formData.get("name"),
    phone: (formData.get("phone") as string) ?? "",
    address: opt("address"),
    amountPesos: opt("amountPesos") ?? opt("rentAmountPesos"),
    firstDueDate: opt("firstDueDate") ?? opt("rentSince"),
    frequency: opt("frequency") ?? "MENSUAL",
    anchorDayA: opt("anchorDayA"),
    anchorDayB: opt("anchorDayB"),
    paymentCount: opt("paymentCount"),
    assetValuePesos: opt("assetValuePesos"),
    downPaymentPesos: opt("downPaymentPesos"),
    annualRatePercent: opt("annualRatePercent"),
    titleStatus: opt("titleStatus"),
    vehicleDescription: opt("vehicleDescription"),
    lateFeePercent: opt("lateFeePercent") ?? "0",
    lateFeeGraceDays: opt("lateFeeGraceDays") ?? "0",
  };
}

/**
 * Rejects a plan the generator cannot honour, before anything is written.
 * Returns a Spanish message, or null when the plan is sound.
 */
function validatePlan(d: z.infer<typeof TenantSchema>): string | null {
  if (d.frequency === "QUINCENAL" && (!d.anchorDayA || !d.anchorDayB)) {
    return "Elige los dos días del mes en que se cobra.";
  }
  if (d.frequency === "UNICO" && d.paymentCount !== undefined && d.paymentCount !== 1) {
    return "Un pago único es exactamente un pago.";
  }
  return null;
}

/**
 * Resolves the form's optional `groupId` field against this organization's
 * LIVE groups. The id comes from the client, so it is looked up through the
 * org-scoped DAL before it is written anywhere — and behind that, the
 * composite foreign key refuses another organization's group regardless.
 *
 *   field absent        → `change: false` (leave the customer's group alone)
 *   field present, ""   → `change: true`, no group
 *   field present, uuid → `change: true`, that group
 */
async function resolveGroupField(
  scoped: ReturnType<typeof dalFor>,
  raw: FormDataEntryValue | null
): Promise<
  | { error: string }
  | { change: false }
  | { change: true; groupId: string | null; groupName: string | null }
> {
  const intent = parseGroupField(raw);
  if (intent.kind === "absent") return { change: false };
  if (intent.kind === "invalid") return { error: GROUP_ERRORS.groupInvalid };
  if (intent.kind === "clear") return { change: true, groupId: null, groupName: null };

  const group = await scoped.groups.get(intent.groupId);
  if (!group) return { error: GROUP_ERRORS.groupNotFound };
  if (group.archivedAt) return { error: GROUP_ERRORS.groupArchived };
  return { change: true, groupId: group.id, groupName: group.name };
}

export async function createTenant(
  _prev: unknown,
  formData: FormData
): Promise<{ error?: string }> {
  const session = await requireApprovedSession();
  const scoped = dalFor(session);

  const raw = readPlanFields(formData);

  const parsed = TenantSchema.safeParse(raw);
  if (!parsed.success) return { error: parsed.error.issues[0].message };

  const d = parsed.data;

  const planError = validatePlan(d);
  if (planError) return { error: planError };

  const groupField = await resolveGroupField(scoped, formData.get("groupId"));
  if ("error" in groupField) return { error: groupField.error };
  const newGroupId = groupField.change ? groupField.groupId : null;

  const photoFile = formData.get("photo") as File | null;
  let photoBuffer: Buffer | null = null;
  if (photoFile && photoFile.size > 0) {
    if (photoFile.size > 5 * 1024 * 1024) return { error: "La foto pesa más de 5 MB. Elige una más ligera o tómala de nuevo con menor calidad." };
    const allowedPhotoTypes = ["image/jpeg", "image/png", "image/webp"];
    if (!allowedPhotoTypes.includes(photoFile.type))
      return { error: "Ese tipo de archivo no sirve como foto. Usa una imagen JPEG, PNG o WebP." };
    if (!(await checkMagicBytes(photoFile, allowedPhotoTypes)))
      return { error: "No pudimos leer esa imagen; puede estar dañada. Prueba con otra foto." };
    photoBuffer = Buffer.from(await photoFile.arrayBuffer());
  }

  // Born in a group: the `tenant.group_changed` audit row goes in the same
  // batch as the insert (see createWithPhoto), so it cannot be lost after the
  // customer exists.
  const groupAudit =
    groupField.change && groupField.groupId && groupField.groupName !== null
      ? { ctx: await auditContext(session), groupName: groupField.groupName }
      : null;

  let tenant: Awaited<ReturnType<typeof scoped.tenants.createWithPhoto>>;
  try {
    tenant = await scoped.tenants.createWithPhoto(
    {
      name: d.name,
      address: d.address ?? null,
      phone: d.phone ?? null,
      rentAmountCentavos: parsePesosToCentavos(d.amountPesos),
      rentSince: d.firstDueDate,
      // Rentals are perpetual and monthly, and their first obligation falls
      // on the move-in date. Financing intake sets these explicitly.
      firstDueDate: d.firstDueDate,
      frequency: d.frequency,
      // A payment count is what makes an agreement finite. Absent means the
      // obligation just keeps going, which is what rent is.
      term: d.paymentCount ? "PLAZO_FIJO" : "PERPETUO",
      paymentCount: d.paymentCount ?? null,
      anchorDayA: d.frequency === "QUINCENAL" ? (d.anchorDayA ?? null) : null,
      anchorDayB: d.frequency === "QUINCENAL" ? (d.anchorDayB ?? null) : null,
      // These were previously parsed, validated, and then silently discarded.
      assetValueCentavos: d.assetValuePesos
        ? parsePesosToCentavos(d.assetValuePesos)
        : null,
      downPaymentCentavos: d.downPaymentPesos
        ? parsePesosToCentavos(d.downPaymentPesos)
        : null,
      annualRatePercent: d.annualRatePercent ?? null,
      vehicleDescription: d.vehicleDescription ?? null,
      lateFeePercent: d.lateFeePercent,
      lateFeeGraceDays: d.lateFeeGraceDays,
      groupId: newGroupId,
    },
    photoFile && photoBuffer
      ? {
          filename: photoFile.name || "photo",
          mimeType: photoFile.type,
          sizeBytes: photoBuffer.byteLength,
          content: photoBuffer,
          uploadedBy: session.user.id,
        }
      : null,
    groupAudit
    );
  } catch (e) {
    // The group was live when it was looked up above and archived before the
    // insert landed. The database trigger refused the row (RMG01), so no
    // customer was created; say why in the user's language.
    if (isGroupArchivedViolation(e)) return { error: GROUP_ERRORS.groupArchived };
    throw e;
  }

  // A fixed-term agreement gets every obligation written at creation, so the
  // customer's "pago 12 de 36" is a fact in the database rather than something
  // recomputed (and therefore rewritable) on every read. Perpetual rent keeps
  // materialising lazily, exactly as before.
  let generated = 0;
  if (d.paymentCount) {
    const installments = buildSchedule({
      frequency: d.frequency,
      anchorDayA: d.frequency === "QUINCENAL" ? d.anchorDayA : undefined,
      anchorDayB: d.frequency === "QUINCENAL" ? d.anchorDayB : undefined,
      count: d.paymentCount,
      amountCentavos: parsePesosToCentavos(d.amountPesos),
      firstDueDate: d.firstDueDate,
    });
    generated = await scoped.payments.createSchedule(
      tenant.id,
      installments,
      d.lateFeePercent
    );
  }

  // A customer who already owes the past, added with that past settled: every
  // obligation before today that is still open is written as paid.
  const today = todayMX();
  if (formData.get("openingSettled") === "on" && d.firstDueDate < today) {
    const past = obligationsFor(
      tenant,
      await scoped.payments.allForTenant(tenant.id),
      today
    ).filter((o) => o.dueDate < today && o.paidAt === null);
    await scoped.payments.createOpening(
      tenant.id,
      past
        .filter((o) => o.paymentId === null)
        .map((o) => ({
          numero: o.numero,
          periodYear: o.periodYear,
          periodMonth: o.periodMonth,
          dueDate: o.dueDate,
          expectedAmountCentavos: o.expectedCentavos,
        }))
    );
    await scoped.payments.settleOpening(
      past.flatMap((o) => (o.paymentId === null ? [] : [o.paymentId]))
    );
  }

  await recordAudit({
    orgId: session.orgId,
    actorType: "owner",
    actorId: session.user.id,
    action: "tenant.created",
    entityType: "tenant",
    entityId: tenant.id,
    next: {
      name: d.name,
      address: d.address ?? null,
      phone: d.phone ?? null,
      firstDueDate: d.firstDueDate,
      frequency: d.frequency,
      paymentCount: d.paymentCount ?? null,
      installmentsGenerated: generated,
      groupId: newGroupId,
    },
  });

  if (groupField.change && groupField.groupId) {
    revalidatePath("/groups");
    revalidatePath(`/groups/${groupField.groupId}`);
  }

  revalidatePath("/dashboard");
  redirect(`/tenants/${tenant.id}`);
}

export async function updateTenant(
  tenantId: string,
  _prev: unknown,
  formData: FormData
): Promise<{ error?: string }> {
  const session = await requireApprovedSession();
  const scoped = dalFor(session);

  const existing = await scoped.tenants.get(tenantId);
  if (!existing) return { error: "No encontramos este registro. Puede que se haya archivado; vuelve al inicio y ábrelo de nuevo." };

  const raw = readPlanFields(formData);

  const parsed = TenantSchema.safeParse(raw);
  if (!parsed.success) return { error: parsed.error.issues[0].message };

  const d = parsed.data;

  // ── Group ────────────────────────────────────────────────────────────────
  // `groupId` absent → untouched. This is what keeps a form that does not
  // render the group selector from ungrouping the customer on every save.
  //
  // `groupIdRendered` is the value the selector had when the form was
  // rendered. When it is sent, the group changes only if the owner actually
  // CHANGED the selector (submitted ≠ rendered). Comparing against the
  // database instead would turn "I edited the phone number on a form I
  // opened before someone moved this customer" into "move them back".
  // When it is not sent (a form that predates it), the comparison is against
  // the current row, as before.
  const submittedGroup = parseGroupField(formData.get("groupId"));
  const renderedGroup = parseGroupField(formData.get("groupIdRendered"));
  if (submittedGroup.kind === "invalid" || renderedGroup.kind === "invalid") {
    return { error: GROUP_ERRORS.groupInvalid };
  }
  let groupWrite: { groupId: string | null } | null = null;
  if (submittedGroup.kind !== "absent") {
    const target = submittedGroup.kind === "set" ? submittedGroup.groupId : null;
    const baseline =
      renderedGroup.kind === "absent"
        ? existing.groupId
        : renderedGroup.kind === "set"
          ? renderedGroup.groupId
          : null;
    if (target !== baseline) groupWrite = { groupId: target };
  }

  // Applied BEFORE the rest of the edit, through the same audited, guarded
  // statement the group page uses: it checks the group is this
  // organization's and live, moves the customer and writes the audit row
  // together. If it is refused, nothing at all has been saved yet.
  let groupMoved: { from: string[]; to: string | null } | null = null;
  if (groupWrite) {
    const ctx = await auditContext(session);
    if (groupWrite.groupId) {
      const moved = await scoped.groups.assignTenants(groupWrite.groupId, [tenantId], ctx);
      if (moved.status === "group_not_found") return { error: GROUP_ERRORS.groupNotFound };
      if (moved.status === "group_archived") return { error: GROUP_ERRORS.groupArchived };
      if (moved.status === "tenant_not_found") return { error: "No encontramos este registro. Puede que se haya archivado; vuelve al inicio y ábrelo de nuevo." };
      if (moved.changed > 0) {
        groupMoved = { from: moved.previousGroupIds, to: groupWrite.groupId };
      }
    } else {
      const removed = await scoped.groups.unassignTenants([tenantId], ctx);
      if (removed.changed > 0) groupMoved = { from: removed.previousGroupIds, to: null };
    }
  }

  let photoChange: {
    newPhoto: { filename: string; mimeType: string; sizeBytes: number; content: Buffer; uploadedBy: string };
    deleteOldDocumentId: string | null;
  } | null = null;

  const photoFile = formData.get("photo") as File | null;
  if (photoFile && photoFile.size > 0) {
    if (photoFile.size > 5 * 1024 * 1024) return { error: "La foto pesa más de 5 MB. Elige una más ligera o tómala de nuevo con menor calidad." };
    const allowedPhotoTypes = ["image/jpeg", "image/png", "image/webp"];
    if (!allowedPhotoTypes.includes(photoFile.type))
      return { error: "Ese tipo de archivo no sirve como foto. Usa una imagen JPEG, PNG o WebP." };
    if (!(await checkMagicBytes(photoFile, allowedPhotoTypes)))
      return { error: "No pudimos leer esa imagen; puede estar dañada. Prueba con otra foto." };

    const photoBuffer = Buffer.from(await photoFile.arrayBuffer());
    photoChange = {
      newPhoto: {
        filename: photoFile.name || "photo",
        mimeType: photoFile.type,
        sizeBytes: photoBuffer.byteLength,
        content: photoBuffer,
        uploadedBy: session.user.id,
      },
      deleteOldDocumentId: existing.photoDocumentId ?? null,
    };
  }

  // A new rent must not rewrite what is already owed: an open-ended customer's
  // past obligations are written at the rent they were charged under, first.
  const today = todayMX();
  if (
    existing.paymentCount === null &&
    parsePesosToCentavos(d.amountPesos) !== existing.rentAmountCentavos
  ) {
    const unwritten = obligationsFor(
      existing,
      await scoped.payments.allForTenant(tenantId),
      today
    )
      .filter((o) => o.paymentId === null && o.dueDate <= today)
      .map((o) => ({
        numero: o.numero,
        periodYear: o.periodYear,
        periodMonth: o.periodMonth,
        dueDate: o.dueDate,
        expectedAmountCentavos: o.expectedCentavos,
      }));
    await scoped.payments.materialize(
      tenantId,
      unwritten,
      String(existing.lateFeePercent ?? "0")
    );
  }

  await scoped.tenants.updateWithPhoto(
    tenantId,
    {
      name: d.name,
      address: d.address ?? null,
      phone: d.phone ?? null,
      rentAmountCentavos: parsePesosToCentavos(d.amountPesos),
      rentSince: d.firstDueDate,
      lateFeePercent: d.lateFeePercent,
      lateFeeGraceDays: d.lateFeeGraceDays,
    },
    photoChange
  );

  await recordAudit({
    orgId: session.orgId,
    actorType: "owner",
    actorId: session.user.id,
    action: "tenant.updated",
    entityType: "tenant",
    entityId: tenantId,
    previous: {
      name: existing.name,
      address: existing.address,
      phone: existing.phone,
      rentAmountCentavos: existing.rentAmountCentavos,
      rentSince: existing.rentSince,
      lateFeePercent: existing.lateFeePercent,
      lateFeeGraceDays: existing.lateFeeGraceDays,
    },
    next: {
      name: d.name,
      address: d.address ?? null,
      phone: d.phone ?? null,
      rentAmountCentavos: parsePesosToCentavos(d.amountPesos),
      rentSince: d.firstDueDate,
      lateFeePercent: d.lateFeePercent,
      lateFeeGraceDays: d.lateFeeGraceDays,
    },
  });

  if (groupMoved) {
    revalidatePath("/groups");
    for (const id of groupMoved.from) revalidatePath(`/groups/${id}`);
    if (groupMoved.to) revalidatePath(`/groups/${groupMoved.to}`);
    revalidatePath("/portal/[token]", "page");
  }

  revalidatePath(`/tenants/${tenantId}`);
  revalidatePath("/dashboard");
  redirect(`/tenants/${tenantId}`);
}

export async function archiveTenant(tenantId: string): Promise<{ ok: boolean; error?: string }> {
  const session = await requireApprovedSession();
  const scoped = dalFor(session);

  // Mirrors restoreTenant below: don't record an audit entry (or redirect
  // as if the write happened) when it didn't. Previously this ignored the
  // return value of `archive()`, so an already-archived tenant, a wrong/
  // stale id, or a race with another tab produced a silent no-op that
  // still wrote "tenant.archived" to the audit log and redirected to
  // /dashboard as if it had succeeded.
  //
  // NOTE for frontend: ArchiveButton (app/(app)/tenants/[id]/_components/
  // archive-button.tsx) currently calls this fire-and-forget and ignores
  // the return value, so on failure the user now just stays on the page
  // with no redirect and no toast, instead of being silently redirected
  // away. Surfacing the `error` (e.g. via the existing toast helper) is a
  // small follow-up outside this pass's file scope.
  const ok = await scoped.tenants.archive(tenantId);
  if (!ok) return { ok: false, error: "No encontramos este registro. Puede que se haya archivado; vuelve al inicio y ábrelo de nuevo." };

  await recordAudit({
    orgId: session.orgId,
    actorType: "owner",
    actorId: session.user.id,
    action: "tenant.archived",
    entityType: "tenant",
    entityId: tenantId,
  });
  revalidatePath("/dashboard");
  redirect("/dashboard");
}

export async function restoreTenant(tenantId: string): Promise<{ ok: boolean }> {
  const session = await requireApprovedSession();
  const scoped = dalFor(session);
  const ok = await scoped.tenants.restore(tenantId);
  if (ok) {
    await recordAudit({
      orgId: session.orgId,
      actorType: "owner",
      actorId: session.user.id,
      action: "tenant.restored",
      entityType: "tenant",
      entityId: tenantId,
    });
  }
  revalidatePath("/tenants/archived");
  revalidatePath("/dashboard");
  return { ok };
}

export async function markPaymentPaid(
  tenantId: string,
  year: number,
  month: number,
  _prev: unknown,
  formData: FormData
): Promise<{ ok: boolean; error?: string }> {
  if (!Number.isInteger(year) || year < 2000 || year > 2100)
    return { ok: false, error: "No reconocimos el mes de este pago. Actualiza la página e inténtalo de nuevo." };
  if (!Number.isInteger(month) || month < 1 || month > 12)
    return { ok: false, error: "No reconocimos el mes de este pago. Actualiza la página e inténtalo de nuevo." };

  const session = await requireApprovedSession();
  const scoped = dalFor(session);

  const t = await scoped.tenants.get(tenantId);
  if (!t) return { ok: false, error: "No encontramos este registro. Puede que se haya archivado; vuelve al inicio y ábrelo de nuevo." };

  const existingPayment = await scoped.payments.get(tenantId, year, month);

  const dueDate = dueDateFor(t.rentSince, year, month);

  // Use the owner-supplied payment date; fall back to now.
  // Parse as noon Mexico City time so wasOnTime() compares correctly.
  const paymentDateStr = (formData.get("paymentDate") as string | null)?.trim();
  const paidOnDate =
    paymentDateStr && /^\d{4}-\d{2}-\d{2}$/.test(paymentDateStr)
      ? paymentDateStr
      : null;
  const paidAt = paidOnDate
    ? fromZonedTime(`${paidOnDate}T12:00:00`, TIMEZONE)
    : new Date();

  // The late fee must be judged against the date the money actually changed
  // hands, not against today. Back-entering a payment that was made on time
  // used to charge a late fee that was never owed, because this defaulted to
  // todayMX(). `paidOnDate` is already validated as YYYY-MM-DD above.
  const isLate = isLateFeeDue(
    dueDate,
    t.lateFeeGraceDays ?? 0,
    paidOnDate ?? undefined
  );

  // Allow per-month rent override (e.g. historical payments at a different
  // rate, or an explicit $0 for a forgiven month). `|| t.rentAmountCentavos`
  // previously fell back to the tenant's default rent even when the owner
  // deliberately entered "0" — 0 is falsy, so the override was silently
  // discarded. An owner could never record a genuine $0 payment.
  const rentRaw = (formData.get("rentAmount") as string | null)?.trim();
  let baseAmount = t.rentAmountCentavos;
  if (rentRaw) {
    const parsedOverride = Math.round(parseFloat(rentRaw) * 100);
    if (Number.isFinite(parsedOverride) && parsedOverride >= 0) {
      baseAmount = parsedOverride;
    }
  }

  const lateFeeAmount = isLate
    ? computeLateFee(baseAmount, t.lateFeePercent ?? "0")
    : 0;

  const VALID_METHODS = new Set(["efectivo", "transferencia", "deposito", "otro"]);
  const paymentMethodRaw = (formData.get("paymentMethod") as string | null) || null;
  const paymentMethod =
    paymentMethodRaw && VALID_METHODS.has(paymentMethodRaw) ? paymentMethodRaw : null;
  const paymentReference =
    ((formData.get("paymentReference") as string | null) || "").slice(0, 200) || null;
  const noteValue =
    ((formData.get("note") as string | null) || "").slice(0, 1000) || null;

  // A folio is documentary evidence the customer physically holds. Once one
  // has been issued for this period, the amounts behind it must not drift:
  // `upsert` happily rewrites expected/paid amounts on conflict while leaving
  // `receiptNumber` alone, so re-recording a payment would leave folio
  // A-2026-0042 rendering a different figure than the printed copy. Correcting
  // an issued receipt has to be a void-and-reissue, which is not built yet —
  // so for now this refuses rather than silently falsifying the record.
  if (existingPayment?.receiptNumber) {
    const newTotal = baseAmount + lateFeeAmount;
    const changesMoney =
      existingPayment.expectedAmountCentavos !== baseAmount ||
      existingPayment.paidAmountCentavos !== newTotal ||
      existingPayment.lateFeeAmountCentavos !== lateFeeAmount;
    if (changesMoney) {
      return {
        ok: false,
        error: `Este mes ya tiene el recibo ${existingPayment.receiptNumber}, así que el monto ya no se puede cambiar: el recibo dejaría de coincidir con el pago. Por ahora RentMind no permite cancelar un recibo emitido.`,
      };
    }
  }

  const payment = await scoped.payments.upsert({
    tenantId,
    periodYear: year,
    periodMonth: month,
    dueDate,
    expectedAmountCentavos: baseAmount,
    paidAmountCentavos: baseAmount + lateFeeAmount,
    paidAt,
    lateFeeAmountCentavos: lateFeeAmount,
    lateFeePercent: t.lateFeePercent ?? "0",
    paymentMethod,
    paymentReference,
    note: noteValue,
  });

  await recordAudit({
    orgId: session.orgId,
    actorType: "owner",
    actorId: session.user.id,
    action: existingPayment ? "payment.updated" : "payment.created",
    entityType: "rentPayment",
    entityId: payment.id,
    previous: existingPayment,
    next: payment,
  });

  revalidatePath(`/tenants/${tenantId}`);
  revalidatePath("/dashboard");
  return { ok: true };
}

export async function unmarkPayment(
  tenantId: string,
  year: number,
  month: number
): Promise<{ ok: boolean; error?: string }> {
  const session = await requireApprovedSession();
  const scoped = dalFor(session);

  const t = await scoped.tenants.get(tenantId);
  if (!t) return { ok: false, error: "No encontramos este registro. Puede que se haya archivado; vuelve al inicio y ábrelo de nuevo." };

  const existingPayment = await scoped.payments.get(tenantId, year, month);

  // A period with a folio cannot be un-marked. `unmark` nulls the paid amount
  // but the folio stays, and `markPaymentPaid` then refuses to re-record it
  // (the new total never equals the now-null paid amount) — the period would
  // be stuck unpaid with a receipt the customer holds. Same rule, and the same
  // remedy, as the folio guard in `markPaymentPaid`.
  if (existingPayment?.receiptNumber) {
    return {
      ok: false,
      error: `Este mes ya tiene el recibo ${existingPayment.receiptNumber}, así que el pago no se puede revertir: el recibo quedaría sin un pago que lo respalde. Por ahora RentMind no permite cancelar un recibo emitido.`,
    };
  }

  await scoped.payments.unmark(tenantId, year, month);

  if (existingPayment) {
    await recordAudit({
      orgId: session.orgId,
      actorType: "owner",
      actorId: session.user.id,
      action: "payment.unmarked",
      entityType: "rentPayment",
      entityId: existingPayment.id,
      previous: existingPayment,
    });
  }

  revalidatePath(`/tenants/${tenantId}`);
  revalidatePath("/dashboard");
  return { ok: true };
}

export async function verifyPaymentAcknowledgment(
  tenantId: string,
  year: number,
  month: number
): Promise<{ ok: boolean; error?: string }> {
  const session = await requireApprovedSession();
  const scoped = dalFor(session);

  const updated = await scoped.payments.verifyAcknowledgment(tenantId, year, month);
  if (!updated) return { ok: false, error: "No hay una confirmación pendiente en este pago; puede que ya la hayas revisado. Actualiza la página." };

  await recordAudit({
    orgId: session.orgId,
    actorType: "owner",
    actorId: session.user.id,
    action: "payment.acknowledgment_verified",
    entityType: "rentPayment",
    entityId: updated.id,
    next: { periodYear: updated.periodYear, periodMonth: updated.periodMonth },
  });

  revalidatePath(`/tenants/${tenantId}`);
  return { ok: true };
}

export async function rejectPaymentAcknowledgment(
  tenantId: string,
  year: number,
  month: number
): Promise<{ ok: boolean; error?: string }> {
  const session = await requireApprovedSession();
  const scoped = dalFor(session);

  const existing = await scoped.payments.get(tenantId, year, month);
  const updated = await scoped.payments.rejectAcknowledgment(tenantId, year, month);
  if (!updated) return { ok: false, error: "No encontramos este pago. Actualiza la página e inténtalo de nuevo." };

  await recordAudit({
    orgId: session.orgId,
    actorType: "owner",
    actorId: session.user.id,
    action: "payment.acknowledgment_rejected",
    entityType: "rentPayment",
    entityId: updated.id,
    previous: existing,
  });

  revalidatePath(`/tenants/${tenantId}`);
  return { ok: true };
}

export async function generateInviteLink(
  tenantId: string
): Promise<{ token?: string; error?: string }> {
  const session = await requireApprovedSession();
  const scoped = dalFor(session);

  const t = await scoped.tenants.get(tenantId);
  if (!t) return { error: "No encontramos este registro. Puede que se haya archivado; vuelve al inicio y ábrelo de nuevo." };

  // nanoid(32) over its 64-char alphabet is ~190 bits — the URL is the
  // credential, so the token must not be guessable.
  const token = nanoid(32);
  const replacing = Boolean(t.inviteToken);

  const ok = await scoped.tenants.update(tenantId, {
    inviteToken: token,
    inviteRevokedAt: null,
  });
  if (!ok) return { error: "No pudimos generar el enlace. Vuelve a intentarlo en un momento." };

  // This is the one action that mints a bearer credential; it was previously
  // the only mutating action with no audit trail at all.
  await recordAudit({
    orgId: session.orgId,
    actorType: "owner",
    actorId: session.user.id,
    action: replacing ? "tenant.inviteRegenerated" : "tenant.inviteCreated",
    entityType: "tenant",
    entityId: tenantId,
    next: { replacedPreviousLink: replacing },
  });

  revalidatePath(`/tenants/${tenantId}`);
  return { token };
}

/**
 * Cuts off portal access. Links no longer lapse on a timer, so this is the
 * only way access ends — which makes it an explicit, audited decision rather
 * than a silent expiry the owner never sees.
 */
export async function revokeInviteLink(
  tenantId: string
): Promise<{ ok: boolean; error?: string }> {
  const session = await requireApprovedSession();
  const scoped = dalFor(session);

  const t = await scoped.tenants.get(tenantId);
  if (!t) return { ok: false, error: "No encontramos este registro. Puede que se haya archivado; vuelve al inicio y ábrelo de nuevo." };
  if (!t.inviteToken || t.inviteRevokedAt) {
    return { ok: false, error: "No hay un enlace activo que revocar. Actualiza la página para ver su estado." };
  }

  const ok = await scoped.tenants.update(tenantId, { inviteRevokedAt: new Date() });
  if (!ok) return { ok: false, error: "No pudimos revocar el enlace, así que sigue funcionando. Vuelve a intentarlo en un momento." };

  await recordAudit({
    orgId: session.orgId,
    actorType: "owner",
    actorId: session.user.id,
    action: "tenant.inviteRevoked",
    entityType: "tenant",
    entityId: tenantId,
  });

  revalidatePath(`/tenants/${tenantId}`);
  return { ok: true };
}


const MESES_ES = [
  "enero","febrero","marzo","abril","mayo","junio",
  "julio","agosto","septiembre","octubre","noviembre","diciembre",
];

export async function getWhatsAppReminderUrl(
  tenantId: string
): Promise<{ url?: string; error?: string }> {
  const session = await requireApprovedSession();
  const scoped = dalFor(session);

  const t = await scoped.tenants.get(tenantId);
  if (!t) return { error: "No encontramos este registro. Puede que se haya archivado; vuelve al inicio y ábrelo de nuevo." };
  if (!t.phone) return { error: "Falta su teléfono. Agrégalo en Editar para poder enviarle recordatorios por WhatsApp." };

  // Derive the app's public URL from the incoming request headers so the
  // portal link is always absolute, regardless of whether NEXT_PUBLIC_APP_URL is set.
  const hdrs = await headers();
  const host = hdrs.get("x-forwarded-host") ?? hdrs.get("host") ?? "";
  const proto = hdrs.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? `${proto}://${host}`;

  const today = todayMX();
  const [todayYear, todayMonth] = today.split("-").map(Number);
  const dueDate = dueDateFor(t.rentSince, todayYear, todayMonth);

  // Parse the date string directly to avoid timezone issues with Date methods.
  const [dueYear, dueMo, dueDay] = dueDate.split("-").map(Number);
  const dueDateLabel = `${dueDay} de ${MESES_ES[dueMo - 1]} de ${dueYear}`;

  const total = formatMXN(t.rentAmountCentavos);
  const portalLine =
    t.inviteToken && t.inviteExpiresAt && t.inviteExpiresAt > new Date()
      ? `\n\nVe tu historial de pagos: ${appUrl}/portal/${t.inviteToken}`
      : "";

  const message = `Hola ${t.name},\n\nEste es un recordatorio de que tu pago de ${total} vence el ${dueDateLabel}.\n\nCualquier duda estoy a tus órdenes.${portalLine}`;
  const phone = t.phone.replace(/\D/g, "");

  return { url: `https://wa.me/${phone}?text=${encodeURIComponent(message)}` };
}

const AbonoSchema = z.object({
  paymentId: z.string().uuid("Pago inválido"),
  amountPesos: z.string().regex(MONEY, "Escribe el monto solo con números, sin comas ni signo de pesos. Por ejemplo: 5000 o 5000.50."),
  receivedDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Elige la fecha en el calendario del campo."),
  method: z.string().max(30).optional(),
  reference: z.string().max(200).optional(),
  note: z.string().max(1000).optional(),
});

/**
 * Records a partial payment (abono) against one obligation.
 *
 * This is what makes the financing vertical work at all: weekly plans are
 * collected as $500 on Tuesday and $1,000 on Friday, and a single
 * paid/not-paid flag on the obligation cannot represent that. The obligation
 * settles itself once the ledger covers it.
 */
export async function recordAbono(
  tenantId: string,
  _prev: unknown,
  formData: FormData
): Promise<{ ok: boolean; error?: string }> {
  const session = await requireApprovedSession();
  const scoped = dalFor(session);

  const parsed = AbonoSchema.safeParse({
    paymentId: formData.get("paymentId"),
    amountPesos: formData.get("amountPesos"),
    receivedDate: formData.get("receivedDate"),
    method: (formData.get("method") as string) || undefined,
    reference: (formData.get("reference") as string) || undefined,
    note: (formData.get("note") as string) || undefined,
  });
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0].message };
  }
  const d = parsed.data;

  const t = await scoped.tenants.get(tenantId);
  if (!t) return { ok: false, error: "No encontramos este registro. Puede que se haya archivado; vuelve al inicio y ábrelo de nuevo." };

  const amountCentavos = parsePesosToCentavos(d.amountPesos);
  if (amountCentavos <= 0) {
    return { ok: false, error: "Escribe un abono mayor a cero." };
  }

  // Same protection as markPaymentPaid: once a folio has been issued the
  // amounts behind it are documentary evidence the customer holds on paper.
  const existing = await scoped.payments.getById(d.paymentId);
  if (!existing) return { ok: false, error: "No encontramos este pago. Actualiza la página e inténtalo de nuevo." };
  // `getById` scopes by organization only. The obligation must also belong to
  // the customer this abono is filed under, or the ledger row is written with
  // one customer's id against another customer's obligation.
  if (existing.tenantId !== tenantId) {
    return { ok: false, error: "Este pago pertenece a otra persona. Actualiza la página e inténtalo de nuevo." };
  }
  if (existing.receiptNumber) {
    return {
      ok: false,
      error: `Este pago ya tiene el recibo ${existing.receiptNumber}, así que ya no admite abonos ni cambios. Por ahora RentMind no permite cancelar un recibo emitido.`,
    };
  }

  const VALID_METHODS = new Set(["efectivo", "transferencia", "deposito", "otro"]);
  const method = d.method && VALID_METHODS.has(d.method) ? d.method : null;

  const updated = await scoped.payments.recordTransaction({
    paymentId: d.paymentId,
    tenantId,
    amountCentavos,
    // Noon Mexico City, matching how markPaymentPaid anchors a payment date.
    receivedAt: fromZonedTime(`${d.receivedDate}T12:00:00`, TIMEZONE),
    method,
    reference: d.reference ?? null,
    note: d.note ?? null,
    createdBy: session.user.id,
  });
  if (!updated) return { ok: false, error: "No pudimos registrar el abono. Actualiza la página e inténtalo de nuevo." };

  await recordAudit({
    orgId: session.orgId,
    actorType: "owner",
    actorId: session.user.id,
    action: "payment.abono",
    entityType: "rentPayment",
    entityId: d.paymentId,
    next: {
      amountCentavos,
      totalPaidCentavos: updated.paidAmountCentavos,
      settled: Boolean(updated.paidAt),
    },
  });

  revalidatePath(`/tenants/${tenantId}`);
  return { ok: true };
}
