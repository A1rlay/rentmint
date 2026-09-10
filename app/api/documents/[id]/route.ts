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
      "Cache-Control": "private, max-age=3600",
    },
  });
}

async function maybeFromPortalToken(req: NextRequest, documentId: string) {
  const token = req.nextUrl.searchParams.get("token");
  if (!token) return null;
  return getDocumentForPortalToken(token, documentId);
}
