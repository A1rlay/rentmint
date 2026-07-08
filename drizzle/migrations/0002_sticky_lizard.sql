ALTER TABLE "tenant" ADD COLUMN "invite_token" text;--> statement-breakpoint
ALTER TABLE "tenant" ADD COLUMN "invite_expires_at" timestamp;--> statement-breakpoint
ALTER TABLE "tenant" ADD CONSTRAINT "tenant_invite_token_unique" UNIQUE("invite_token");