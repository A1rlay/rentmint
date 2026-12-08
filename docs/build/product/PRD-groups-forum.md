# PRD — Groups, announcement board, dark mode, optimization pass

Stage: 0 on the scale ladder (modular monolith, one Postgres on Neon, no cache, no queue).
Stack is fixed by the repo: Next.js 16.2.10 App Router, React 19, Drizzle + Neon,
Better-Auth, Tailwind v4, Zod 4, Vitest. UI copy is Spanish (es-MX).

## Slice 1 — Groups ("Grupos")

**Outcome:** an owner with several units can address all customers of one unit at once
instead of messaging each one.

An owner (organization) has many groups, e.g. "Departamento A" with 3 tenants and
"Departamento B" with 5. A tenant belongs to **at most one** group; group is optional.
Groups are available to every business type / module.

Acceptance criteria
- Given an approved owner, when they create a group with a name, then it appears in
  `/groups` with a member count of 0.
- Given a group, when the owner assigns a tenant to it (from the tenant form or the
  group page), then the tenant shows as a member and no longer in any previous group.
- Given two organizations, org A can never read, assign to, or post in a group of org B —
  enforced in the database (composite FK), not only in the DAL.
- Given a group with members, when the owner archives it, members become ungrouped (or
  the archive is refused with a clear message — pick one and document it); announcement
  history is never hard-deleted.
- Group names are unique per organization among non-archived groups.

## Slice 2 — Announcement board ("Avisos")

**Outcome:** tenants in a group see the owner's announcements in their portal.

v1 is one-way: the owner posts, tenants read. **Tenant replies are out of scope** —
tenants have no accounts (portal access is a bearer link), so a reply's author would be
self-asserted. Deferred, not forgotten.

Acceptance criteria
- Given a group, when the owner posts an announcement (optional title, required body,
  optional pin), then it appears at the top of the group's board, pinned first, then
  newest first.
- Given a tenant in that group with a live portal link, when they open the portal, then
  they see that group's announcements (pinned first) and none from any other group.
- Given a tenant with no group, or a revoked link, the portal shows no announcements.
- Given a tenant who joins a group later, they see the group's existing announcements
  (a board, not a mailbox).
- The owner can edit, pin/unpin and delete their announcements; delete is a soft delete
  and every write lands in `audit_log` (`announcement.created|updated|deleted`,
  `group.created|updated|archived`, `tenant.group_changed`).
- Body is plain text, rendered as text (never as HTML), length-bounded.
- Empty, loading and error states exist on both the owner board and the portal section,
  and an error never renders as "no hay avisos".

Instrumented event: `announcement.created` in `audit_log` (count per org per week).

## Slice 3 — Dark mode switch

It was deliberately removed in commit 977f832 because the old implementation caused two
hydration bugs. The owner wants it back. Restore it on the current semantic-token system
without reintroducing those bugs.

Acceptance criteria
- A visible, keyboard-operable switch in the authenticated app (and reachable in Settings).
- Three states honoured: explicit light, explicit dark, and "follow system" as default.
- No flash of the wrong theme on load and no hydration warning.
- Every semantic and tone token has a dark value; text contrast ≥ 4.5:1, control
  borders ≥ 3:1.
- Printed receipts and the PDF stay light. Public marketing pages are unaffected unless
  trivially covered.

## Slice 4 — Optimization pass

Measured or evidenced improvements only (query count, payload size, client JS, wasted
renders, missing indexes). No speculative rewrites. Each change cites its evidence.

## Out of scope
Tenant replies, push/WhatsApp/email delivery of announcements, per-tenant read receipts,
attachments on announcements, multi-group membership.
