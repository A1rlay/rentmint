-- Portal links stop expiring on a clock.
--
-- A 30-day expiry is survivable for a lease and absurd for a 48-month
-- financing agreement — it produces a dead link roughly every month for four
-- years, each one a support call. Access now ends only when the owner revokes
-- it, which is an explicit, auditable act.

ALTER TABLE "tenant" ADD COLUMN "invite_revoked_at" timestamp;--> statement-breakpoint

-- invite_expires_at is retained but demoted to a historical record: nothing
-- writes it and nothing reads it for authorization any more. Dropping it would
-- discard the only evidence of when a link was originally due to lapse.
COMMENT ON COLUMN "tenant"."invite_expires_at" IS
  'DEPRECATED — superseded by invite_revoked_at. Not used for authorization.';
