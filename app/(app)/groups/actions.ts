"use server";

/**
 * Server actions for groups and the per-group announcement board.
 *
 * Every action, in this order:
 *   1. `requireApprovedSession()` — actions are independently addressable
 *      endpoints; no layout runs before them.
 *   2. Validates its arguments with Zod (lib/groups.ts). Bound arguments are
 *      validated exactly like form fields: binding an id into a form does not
 *      make it trustworthy, it arrives from the client like everything else.
 *      `formData` itself is read through `formField`, so a call that passes
 *      null or a plain object gets a validation message, not a TypeError.
 *   3. Calls ONE org-scoped DAL write. That single statement authorizes at
 *      the resource (the group, tenant or announcement must belong to
 *      `session.orgId`), performs the write, and inserts the audit rows —
 *      together or not at all. An id from another organization is reported
 *      as "not found", never as "forbidden".
 *   4. Revalidates.
 *
 * There is no "write, then audit" step in this file: an action that returns
 * `ok: true` after changing something has already committed its audit row,
 * and one that throws has committed neither.
 *
 * Expected failures come back as `{ ok: false, error }` with an es-MX message
 * from GROUP_ERRORS. Unexpected ones (database unreachable) throw, as in the
 * rest of the app.
 */
import { revalidatePath } from "next/cache";
import { requireApprovedSession } from "@/lib/session";
import { dalFor } from "@/lib/dal";
import { auditContext } from "@/lib/audit";
import {
  GROUP_ERRORS,
  GroupIdSchema,
  TenantIdSchema,
  AnnouncementIdSchema,
  GroupNameSchema,
  TenantIdListSchema,
  AnnouncementContentSchema,
  NewAnnouncementSchema,
  firstError,
  formField,
} from "@/lib/groups";
import type { ActionResult } from "@/lib/groups";

type Scoped = ReturnType<typeof dalFor>;
type Refusal = { ok: false; error: string };

// ─── Revalidation ──────────────────────────────────────────────────────────

/** The group list and the given groups' pages. */
function revalidateGroupPages(groupIds: (string | null | undefined)[]) {
  revalidatePath("/groups");
  for (const id of new Set(groupIds)) {
    if (id) revalidatePath(`/groups/${id}`);
  }
}

/**
 * Everything that shows which group a customer is in. The dynamic-segment
 * form covers every customer page at once, so a 200-customer bulk add is
 * three invalidations rather than two hundred.
 */
function revalidateMembership() {
  revalidatePath("/dashboard");
  // Pattern form names the route FILE structure, route group included.
  revalidatePath("/(app)/tenants/[id]", "page");
  revalidatePath("/portal/[token]", "page");
}

function revalidateBoard(groupId: string) {
  revalidateGroupPages([groupId]);
  revalidatePath("/portal/[token]", "page");
}

/**
 * A write found no LIVE group with this id. Say which it was: archived, or
 * not this organization's at all. Only ever reached on a refusal, so the
 * extra read costs nothing on the success path.
 */
async function groupRefusal(scoped: Scoped, groupId: string): Promise<Refusal> {
  const group = await scoped.groups.get(groupId);
  return {
    ok: false,
    error: group?.archivedAt ? GROUP_ERRORS.groupArchived : GROUP_ERRORS.groupNotFound,
  };
}

// ─── Groups ────────────────────────────────────────────────────────────────

/** Form fields: `name`. */
export async function createGroup(
  _prev: unknown,
  formData: FormData
): Promise<ActionResult<{ groupId: string }>> {
  const session = await requireApprovedSession();
  const scoped = dalFor(session);

  const name = GroupNameSchema.safeParse(formField(formData, "name"));
  if (!name.success) return { ok: false, error: firstError(name.error) };

  const result = await scoped.groups.create(name.data, await auditContext(session));
  if (!result.ok) return { ok: false, error: GROUP_ERRORS.nameTaken };

  revalidateGroupPages([result.group.id]);
  return { ok: true, groupId: result.group.id };
}

/** Form fields: `name`. */
export async function renameGroup(
  groupId: string,
  _prev: unknown,
  formData: FormData
): Promise<ActionResult> {
  const session = await requireApprovedSession();
  const scoped = dalFor(session);

  const id = GroupIdSchema.safeParse(groupId);
  if (!id.success) return { ok: false, error: firstError(id.error) };
  const name = GroupNameSchema.safeParse(formField(formData, "name"));
  if (!name.success) return { ok: false, error: firstError(name.error) };

  const result = await scoped.groups.rename(
    id.data,
    name.data,
    await auditContext(session)
  );
  if (!result.ok) {
    if (result.reason === "duplicate") {
      return { ok: false, error: GROUP_ERRORS.nameTaken };
    }
    return groupRefusal(scoped, id.data);
  }
  // Saving an unchanged name is a success; nothing was written or audited.
  if (!result.changed) return { ok: true };

  revalidateGroupPages([id.data]);
  // The name is shown in the customer's portal and on their page.
  revalidateMembership();
  return { ok: true };
}

/**
 * Archives a group. Its members become ungrouped in the same transaction;
 * its announcements are kept but stop appearing in any portal. There is no
 * un-archive.
 */
export async function archiveGroup(
  groupId: string
): Promise<ActionResult<{ ungroupedCount: number }>> {
  const session = await requireApprovedSession();
  const scoped = dalFor(session);

  const id = GroupIdSchema.safeParse(groupId);
  if (!id.success) return { ok: false, error: firstError(id.error) };

  const archived = await scoped.groups.archive(id.data, await auditContext(session));
  // Unknown, another organization's, or already archived — all "not found".
  // In none of those cases was any row touched.
  if (!archived) return { ok: false, error: GROUP_ERRORS.groupNotFound };

  revalidateGroupPages([archived.group.id]);
  revalidateMembership();
  return { ok: true, ungroupedCount: archived.ungroupedCount };
}

// ─── Membership ────────────────────────────────────────────────────────────

/**
 * Sets one customer's group: a group id to add or move them, `null` to leave
 * them with no group. Asking for the state they are already in — including
 * asking twice — succeeds and records nothing.
 */
export async function setTenantGroup(
  tenantId: string,
  groupId: string | null
): Promise<ActionResult> {
  const session = await requireApprovedSession();
  const scoped = dalFor(session);

  const tid = TenantIdSchema.safeParse(tenantId);
  if (!tid.success) return { ok: false, error: firstError(tid.error) };
  let gid: string | null = null;
  if (groupId !== null) {
    const parsed = GroupIdSchema.safeParse(groupId);
    if (!parsed.success) return { ok: false, error: firstError(parsed.error) };
    gid = parsed.data;
  }
  const ctx = await auditContext(session);

  if (gid === null) {
    const removed = await scoped.groups.unassignTenants([tid.data], ctx);
    if (removed.found === 0) return { ok: false, error: GROUP_ERRORS.tenantNotFound };
    if (removed.changed > 0) {
      revalidateGroupPages(removed.previousGroupIds);
      revalidateMembership();
    }
    return { ok: true };
  }

  const result = await scoped.groups.assignTenants(gid, [tid.data], ctx);
  switch (result.status) {
    case "group_not_found":
      return { ok: false, error: GROUP_ERRORS.groupNotFound };
    case "group_archived":
      return { ok: false, error: GROUP_ERRORS.groupArchived };
    case "tenant_not_found":
      return { ok: false, error: GROUP_ERRORS.tenantNotFound };
    case "ok":
      if (result.changed > 0) {
        revalidateGroupPages([gid, ...result.previousGroupIds]);
        revalidateMembership();
      }
      return { ok: true };
  }
}

/**
 * Adds up to BULK_ASSIGN_MAX customers to a group in one atomic statement,
 * moving any that were in another group.
 *
 * All-or-nothing on authorization: if ANY id is not one of this
 * organization's customers the whole call is refused and nothing is written.
 *
 * The three counts partition the distinct ids sent, and `added` is exactly
 * how many more rows the group's member list will show:
 *   added          active customers whose group changed
 *   alreadyMembers active customers that were already in the group
 *   inactive       archived customers (placed in the group, but not listed
 *                  or counted as members until they are restored)
 */
export async function addTenantsToGroup(
  groupId: string,
  tenantIds: string[]
): Promise<ActionResult<{ added: number; alreadyMembers: number; inactive: number }>> {
  const session = await requireApprovedSession();
  const scoped = dalFor(session);

  const gid = GroupIdSchema.safeParse(groupId);
  if (!gid.success) return { ok: false, error: firstError(gid.error) };
  const ids = TenantIdListSchema.safeParse(tenantIds);
  if (!ids.success) return { ok: false, error: firstError(ids.error) };

  const result = await scoped.groups.assignTenants(
    gid.data,
    ids.data,
    await auditContext(session)
  );
  switch (result.status) {
    case "group_not_found":
      return { ok: false, error: GROUP_ERRORS.groupNotFound };
    case "group_archived":
      return { ok: false, error: GROUP_ERRORS.groupArchived };
    case "tenant_not_found":
      return { ok: false, error: GROUP_ERRORS.tenantNotFound };
    case "ok":
      if (result.changed > 0) {
        revalidateGroupPages([gid.data, ...result.previousGroupIds]);
        revalidateMembership();
      }
      return {
        ok: true,
        added: result.changedActive,
        alreadyMembers: result.alreadyActive,
        inactive: result.inactive,
      };
  }
}

/**
 * Removes a customer from THIS group. Unlike `setTenantGroup(id, null)` it is
 * refused if the customer is now in a DIFFERENT group — the member list this
 * is called from may be stale, and it must not pull someone out of a group
 * they were since moved to. If the customer already has no group, the
 * requested end state holds and it is a success (a repeated click is not an
 * error).
 */
export async function removeTenantFromGroup(
  groupId: string,
  tenantId: string
): Promise<ActionResult> {
  const session = await requireApprovedSession();
  const scoped = dalFor(session);

  const gid = GroupIdSchema.safeParse(groupId);
  if (!gid.success) return { ok: false, error: firstError(gid.error) };
  const tid = TenantIdSchema.safeParse(tenantId);
  if (!tid.success) return { ok: false, error: firstError(tid.error) };

  const removed = await scoped.groups.unassignTenants(
    [tid.data],
    await auditContext(session),
    gid.data
  );
  if (removed.found === 0) return { ok: false, error: GROUP_ERRORS.tenantNotFound };
  if (removed.changed > 0) {
    revalidateGroupPages([gid.data]);
    revalidateMembership();
    return { ok: true };
  }

  // Nothing was removed. Either the group id is not one of ours, or the
  // customer is not in it — and if that is because they are in no group at
  // all, there is nothing left to do.
  const group = await scoped.groups.get(gid.data);
  if (!group) return { ok: false, error: GROUP_ERRORS.groupNotFound };
  if (removed.ungrouped > 0) return { ok: true };
  return { ok: false, error: GROUP_ERRORS.tenantNotInGroup };
}

// ─── Announcements ─────────────────────────────────────────────────────────

/**
 * Form fields: `body` (required), `title` (optional), `pinned` (checkbox),
 * `draftId` (optional uuid generated by the form once per draft).
 *
 * Idempotent on `draftId`: submitting the same draft again — a double click,
 * a retry after a lost response — publishes nothing new, audits nothing new,
 * and returns the same `announcementId` with `ok: true`.
 */
export async function createAnnouncement(
  groupId: string,
  _prev: unknown,
  formData: FormData
): Promise<ActionResult<{ announcementId: string }>> {
  const session = await requireApprovedSession();
  const scoped = dalFor(session);

  const gid = GroupIdSchema.safeParse(groupId);
  if (!gid.success) return { ok: false, error: firstError(gid.error) };
  const parsed = NewAnnouncementSchema.safeParse({
    body: formField(formData, "body"),
    title: formField(formData, "title"),
    pinned: formField(formData, "pinned"),
    draftId: formField(formData, "draftId"),
  });
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };

  const result = await scoped.announcements.create(
    {
      id: parsed.data.draftId,
      groupId: gid.data,
      title: parsed.data.title,
      body: parsed.data.body,
      pinned: parsed.data.pinned,
    },
    await auditContext(session)
  );
  switch (result.status) {
    case "group_not_found":
      return { ok: false, error: GROUP_ERRORS.groupNotFound };
    case "group_archived":
      return { ok: false, error: GROUP_ERRORS.groupArchived };
    case "pin_limit":
      return { ok: false, error: GROUP_ERRORS.pinLimit };
    case "id_conflict":
      return { ok: false, error: GROUP_ERRORS.announcementInvalid };
    case "repeat":
      return { ok: true, announcementId: result.id };
    case "created":
      revalidateBoard(result.groupId);
      return { ok: true, announcementId: result.id };
  }
}

/** Form fields: `body` (required), `title` (optional; empty clears it). */
export async function updateAnnouncement(
  announcementId: string,
  _prev: unknown,
  formData: FormData
): Promise<ActionResult> {
  const session = await requireApprovedSession();
  const scoped = dalFor(session);

  const aid = AnnouncementIdSchema.safeParse(announcementId);
  if (!aid.success) return { ok: false, error: firstError(aid.error) };
  const parsed = AnnouncementContentSchema.safeParse({
    body: formField(formData, "body"),
    title: formField(formData, "title"),
  });
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };

  const result = await scoped.announcements.update(
    aid.data,
    parsed.data,
    await auditContext(session)
  );
  switch (result.status) {
    case "not_found":
      return { ok: false, error: GROUP_ERRORS.announcementNotFound };
    case "group_archived":
      return { ok: false, error: GROUP_ERRORS.groupArchived };
    case "pin_limit":
      return { ok: false, error: GROUP_ERRORS.pinLimit };
    case "ok":
      if (result.changed) revalidateBoard(result.groupId);
      return { ok: true };
  }
}

/**
 * Pins (`true`) or unpins (`false`). Idempotent. A group can have at most
 * PINNED_MAX pinned announcements; pinning one more is refused.
 */
export async function setAnnouncementPinned(
  announcementId: string,
  pinned: boolean
): Promise<ActionResult> {
  const session = await requireApprovedSession();
  const scoped = dalFor(session);

  const aid = AnnouncementIdSchema.safeParse(announcementId);
  if (!aid.success) return { ok: false, error: firstError(aid.error) };
  if (typeof pinned !== "boolean") {
    return { ok: false, error: GROUP_ERRORS.announcementInvalid };
  }

  const result = await scoped.announcements.setPinned(
    aid.data,
    pinned,
    await auditContext(session)
  );
  switch (result.status) {
    case "not_found":
      return { ok: false, error: GROUP_ERRORS.announcementNotFound };
    case "group_archived":
      return { ok: false, error: GROUP_ERRORS.groupArchived };
    case "pin_limit":
      return { ok: false, error: GROUP_ERRORS.pinLimit };
    case "ok":
      if (result.changed) revalidateBoard(result.groupId);
      return { ok: true };
  }
}

/** Soft delete: hidden everywhere, kept in the database. Not reversible. */
export async function deleteAnnouncement(
  announcementId: string
): Promise<ActionResult> {
  const session = await requireApprovedSession();
  const scoped = dalFor(session);

  const aid = AnnouncementIdSchema.safeParse(announcementId);
  if (!aid.success) return { ok: false, error: firstError(aid.error) };

  const deleted = await scoped.announcements.softDelete(
    aid.data,
    await auditContext(session)
  );
  if (!deleted) return { ok: false, error: GROUP_ERRORS.announcementNotFound };

  revalidateBoard(deleted.groupId);
  return { ok: true };
}
