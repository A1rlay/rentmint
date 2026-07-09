-- Run this only after /api/admin/migrate-documents has confirmed every
-- tenant photo and bill image has been copied into the `document` table.
ALTER TABLE "bill" DROP COLUMN "image_url";--> statement-breakpoint
ALTER TABLE "bill" DROP COLUMN "image_blob_path";--> statement-breakpoint
ALTER TABLE "tenant" DROP COLUMN "photo_url";--> statement-breakpoint
ALTER TABLE "tenant" DROP COLUMN "photo_blob_path";
