import { NextResponse } from "next/server";
import { db } from "@/db";
import { photos, eventFolders, events, guestAccessRequests } from "@/db/schema";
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

  // Re-check approval so forwarded links stop working for unapproved/revoked guests
  const [ev] = await db
    .select({ requireApproval: events.requireApproval, isArchived: events.isArchived })
    .from(events)
    .where(eq(events.id, payload.eventId));
  if (!ev || ev.isArchived) {
    return NextResponse.json({ error: "Event not found" }, { status: 404 });
  }
  if (ev.requireApproval) {
    if (!payload.gid) {
      return NextResponse.json({ error: "Access not approved" }, { status: 403 });
    }
    const [guest] = await db
      .select({ id: guestAccessRequests.id })
      .from(guestAccessRequests)
      .where(
        and(
          eq(guestAccessRequests.id, payload.gid),
          eq(guestAccessRequests.eventId, payload.eventId),
          eq(guestAccessRequests.status, "approved")
        )
      );
    if (!guest) {
      return NextResponse.json({ error: "Access not approved" }, { status: 403 });
    }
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
