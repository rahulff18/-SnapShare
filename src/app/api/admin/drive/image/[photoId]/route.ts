import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { db } from "@/db";
import { events, eventFolders, photos } from "@/db/schema";
import { eq, and } from "drizzle-orm";
import {
  getValidAccessToken,
  fetchDriveFileResponse,
} from "@/lib/drive/google-drive";

export async function GET(
  _req: Request,
  context: { params: Promise<{ photoId: string }> }
) {
  const session = await auth();
  const adminId = (session?.user as { id?: string } | undefined)?.id;
  if (!adminId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { photoId } = await context.params;
  const [photo] = await db
    .select()
    .from(photos)
    .where(eq(photos.id, photoId));

  if (!photo) {
    return NextResponse.json({ error: "Photo not found" }, { status: 404 });
  }

  const [ev] = await db
    .select()
    .from(events)
    .where(and(eq(events.id, photo.eventId), eq(events.adminId, adminId)));

  if (!ev) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const [folder] = await db
    .select()
    .from(eventFolders)
    .where(eq(eventFolders.eventId, ev.id));

  if (!folder) {
    return NextResponse.json({ error: "Drive folder missing" }, { status: 400 });
  }

  const accessToken = await getValidAccessToken(folder.driveConnectionId);
  const driveRes = await fetchDriveFileResponse(accessToken, photo.driveFileId);

  if (!driveRes.ok || !driveRes.body) {
    return NextResponse.json(
      { error: "Failed to fetch from Google Drive" },
      { status: 502 }
    );
  }

  return new NextResponse(driveRes.body, {
    headers: {
      "Content-Type": photo.mimeType || "image/jpeg",
      "Cache-Control": "private, max-age=3600",
    },
  });
}
