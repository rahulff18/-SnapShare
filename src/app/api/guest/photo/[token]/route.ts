import { NextResponse } from "next/server";
import { db } from "@/db";
import { photos, eventFolders } from "@/db/schema";
import { eq, and } from "drizzle-orm";
import { verifyPhotoToken } from "@/lib/security/guest-token";
import {
  getValidAccessToken,
  fetchDriveFileResponse,
} from "@/lib/drive/google-drive";

export async function GET(
  req: Request,
  context: { params: Promise<{ token: string }> }
) {
  const { token } = await context.params;
  const payload = verifyPhotoToken(token);
  if (!payload) {
    return NextResponse.json(
      { error: "Invalid or expired photo token" },
      { status: 403 }
    );
  }

  const [photo] = await db
    .select()
    .from(photos)
    .where(
      and(
        eq(photos.id, payload.photoId),
        eq(photos.eventId, payload.eventId),
        eq(photos.isDeleted, false)
      )
    );

  if (!photo) {
    return NextResponse.json({ error: "Photo not found" }, { status: 404 });
  }

  const [folder] = await db
    .select()
    .from(eventFolders)
    .where(eq(eventFolders.eventId, payload.eventId));

  if (!folder) {
    return NextResponse.json({ error: "Drive folder missing" }, { status: 400 });
  }

  const accessToken = await getValidAccessToken(folder.driveConnectionId);
  const driveRes = await fetchDriveFileResponse(accessToken, photo.driveFileId);

  if (!driveRes.ok || !driveRes.body) {
    return NextResponse.json(
      { error: "Failed to stream photo" },
      { status: 502 }
    );
  }

  const url = new URL(req.url);
  const isDownload = url.searchParams.get("download") === "1";

  const headers: Record<string, string> = {
    "Content-Type": photo.mimeType || "image/jpeg",
    "Cache-Control": "private, max-age=3600",
  };
  if (isDownload) {
    headers["Content-Disposition"] = `attachment; filename="${photo.fileName}"`;
  }

  return new NextResponse(driveRes.body, { headers });
}
