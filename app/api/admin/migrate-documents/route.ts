/**
 * One-time migration: copies existing Vercel Blob files (tenant photos,
 * bill images) into the `document` table and backfills the new
 * `photoDocumentId` / `imageDocumentId` columns.
 *
 * Run this ONCE after applying migration 0004 (additive) and BEFORE
 * applying migration 0005 (which drops the legacy photo_url/image_url
 * columns this route reads from). Delete this route afterward.
 */
import { NextResponse } from "next/server";
import { sql } from "drizzle-orm";
import { del } from "@vercel/blob";
import { db, document, tenant, bill } from "@/lib/db";
import { requireSession } from "@/lib/session";

export async function GET() {
  const { user } = await requireSession();

  const tenantRows = await db.execute<{
    id: string;
    photo_url: string | null;
    photo_blob_path: string | null;
  }>(sql`
    SELECT id, photo_url, photo_blob_path FROM tenant
    WHERE owner_id = ${user.id} AND photo_url IS NOT NULL
  `);

  let tenantsMigrated = 0;
  const errors: string[] = [];

  for (const row of tenantRows.rows) {
    try {
      const res = await fetch(row.photo_url!);
      if (!res.ok) throw new Error(`fetch failed: ${res.status}`);
      const buffer = Buffer.from(await res.arrayBuffer());
      const mimeType = res.headers.get("content-type") || "image/jpeg";

      const [doc] = await db
        .insert(document)
        .values({
          ownerId: user.id,
          tenantId: row.id,
          category: "tenant_photo",
          relatedType: "tenant",
          relatedId: row.id,
          filename: "photo",
          mimeType,
          sizeBytes: buffer.byteLength,
          content: buffer,
          uploadedBy: user.id,
        })
        .returning();

      await db.update(tenant).set({ photoDocumentId: doc.id }).where(sql`id = ${row.id}`);

      if (row.photo_blob_path) {
        await del(row.photo_blob_path).catch(() => {});
      }
      tenantsMigrated++;
    } catch (err) {
      errors.push(`tenant ${row.id}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  const billRows = await db.execute<{
    id: string;
    tenant_id: string;
    image_url: string | null;
    image_blob_path: string | null;
  }>(sql`
    SELECT id, tenant_id, image_url, image_blob_path FROM bill
    WHERE owner_id = ${user.id} AND image_url IS NOT NULL
  `);

  let billsMigrated = 0;

  for (const row of billRows.rows) {
    try {
      const res = await fetch(row.image_url!);
      if (!res.ok) throw new Error(`fetch failed: ${res.status}`);
      const buffer = Buffer.from(await res.arrayBuffer());
      const mimeType = res.headers.get("content-type") || "application/octet-stream";

      const [doc] = await db
        .insert(document)
        .values({
          ownerId: user.id,
          tenantId: row.tenant_id,
          category: "bill_attachment",
          relatedType: "bill",
          relatedId: row.id,
          filename: "recibo",
          mimeType,
          sizeBytes: buffer.byteLength,
          content: buffer,
          uploadedBy: user.id,
        })
        .returning();

      await db.update(bill).set({ imageDocumentId: doc.id }).where(sql`id = ${row.id}`);

      if (row.image_blob_path) {
        await del(row.image_blob_path).catch(() => {});
      }
      billsMigrated++;
    } catch (err) {
      errors.push(`bill ${row.id}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  return NextResponse.json({ tenantsMigrated, billsMigrated, errors });
}
