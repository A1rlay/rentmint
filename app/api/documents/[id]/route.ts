import { NextRequest, NextResponse } from "next/server";
import { getApprovedSession } from "@/lib/session";
import { dalFor } from "@/lib/dal";
import { getDocumentForPortalToken } from "@/lib/dal";

type Params = { params: Promise<{ id: string }> };

export async function GET(req: NextRequest, { params }: Params) {
  const { id } = await params;

  const session = await getApprovedSession();
  const doc = session
    ? await dalFor(session).documents.get(id)
    : await maybeFromPortalToken(req, id);

  if (!doc) return new NextResponse("Not found", { status: 404 });

  return new NextResponse(new Uint8Array(doc.content), {
    headers: {
      "Content-Type": doc.mimeType,
      "Content-Disposition": `inline; filename="${encodeURIComponent(doc.filename)}"`,
      // A portal token is a bearer credential the owner can revoke. With a
      // cacheable response, a revoked link kept serving the file from that
      // browser's cache for up to an hour — so a token-authorised response is
      // never stored. The owner's own session-authorised view keeps its
      // one-hour private cache (signing out is not revocation of a link).
      "Cache-Control": session ? "private, max-age=3600" : "private, no-store",
    },
  });
}

async function maybeFromPortalToken(req: NextRequest, documentId: string) {
  const token = req.nextUrl.searchParams.get("token");
  if (!token) return null;
  return getDocumentForPortalToken(token, documentId);
}
