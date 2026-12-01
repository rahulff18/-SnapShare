import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { db } from "@/db";
import { events, eventFolders, photos, syncHistory } from "@/db/schema";
import { eq, and } from "drizzle-orm";
import {
  getValidAccessToken,
  listDriveFolderPhotos,
} from "@/lib/drive/google-drive";

export async function POST(
  _req: Request,
  context: { params: Promise<{ eventId: string }> }
) {
  const session = await auth();
  const adminId = (session?.user as { id?: string } | undefined)?.id;
  if (!adminId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { eventId } = await context.params;

  const [ev] = await db
    .select()
    .from(events)
    .where(and(eq(events.id, eventId), eq(events.adminId, adminId)));

  if (!ev) {
    return NextResponse.json({ error: "Event not found" }, { status: 404 });
  }

  const [folder] = await db
    .select()
    .from(eventFolders)
    .where(eq(eventFolders.eventId, eventId));

  if (!folder) {
    return NextResponse.json(
      { error: "No Google Drive folder linked to this event." },
      { status: 400 }
    );
  }

  const accessToken = await getValidAccessToken(folder.driveConnectionId);
  const driveFiles = await listDriveFolderPhotos(
    accessToken,
    folder.driveFolderId
  );

  const existingPhotos = await db
    .select()
    .from(photos)
    .where(eq(photos.eventId, eventId));

  const existingMap = new Map(existingPhotos.map((p) => [p.driveFileId, p]));
  const driveIds = new Set(driveFiles.map((f) => f.id));

  let addedCount = 0;
  let updatedCount = 0;
  let deletedCount = 0;

  for (const file of driveFiles) {
    const existing = existingMap.get(file.id);
    const modTime = file.modifiedTime ? new Date(file.modifiedTime) : null;

    if (!existing) {
      await db.insert(photos).values({
        eventId,
        eventFolderId: folder.id,
        driveFileId: file.id,
        fileName: file.name,
        mimeType: file.mimeType,
        fileSize: file.size ? parseInt(file.size, 10) : null,
        driveModifiedTime: modTime,
        width: file.imageMediaMetadata?.width ?? null,
        height: file.imageMediaMetadata?.height ?? null,
        indexingStatus: "pending",
      });
      addedCount++;
    } else if (
      existing.isDeleted ||
      (modTime &&
        existing.driveModifiedTime &&
        modTime.getTime() > existing.driveModifiedTime.getTime())
    ) {
      await db
        .update(photos)
        .set({
          fileName: file.name,
          driveModifiedTime: modTime,
          isDeleted: false,
          indexingStatus: "pending",
          updatedAt: new Date(),
        })
        .where(eq(photos.id, existing.id));
      updatedCount++;
    }
  }

  for (const existing of existingPhotos) {
    if (!driveIds.has(existing.driveFileId) && !existing.isDeleted) {
      await db
        .update(photos)
        .set({ isDeleted: true, updatedAt: new Date() })
        .where(eq(photos.id, existing.id));
      deletedCount++;
    }
  }

  await db
    .update(eventFolders)
    .set({ lastSyncedAt: new Date() })
    .where(eq(eventFolders.id, folder.id));

  await db.insert(syncHistory).values({
    eventId,
    addedCount,
    updatedCount,
    deletedCount,
    status: "completed",
  });

  return NextResponse.json({
    addedCount,
    updatedCount,
    deletedCount,
    totalDriveFiles: driveFiles.length,
  });
}
