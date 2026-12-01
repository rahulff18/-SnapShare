import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { db } from "@/db";
import {
  events,
  eventFolders,
  driveConnections,
  photos,
  guestAccessRequests,
} from "@/db/schema";
import { eq, desc, sql, and } from "drizzle-orm";
import {
  parseDriveFolderId,
  getValidAccessToken,
  getDriveFolderMetadata,
} from "@/lib/drive/google-drive";

export async function GET() {
  const session = await auth();
  const adminId = (session?.user as { id?: string } | undefined)?.id;
  if (!adminId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const adminEvents = await db
    .select()
    .from(events)
    .where(eq(events.adminId, adminId))
    .orderBy(desc(events.createdAt));

  const enriched = await Promise.all(
    adminEvents.map(async (ev) => {
      const [photoStats] = await db
        .select({
          total: sql<number>`count(*)::int`,
          indexed: sql<number>`count(*) filter (where ${photos.indexingStatus} = 'indexed')::int`,
          failed: sql<number>`count(*) filter (where ${photos.indexingStatus} = 'failed')::int`,
          faces: sql<number>`coalesce(sum(${photos.faceCount}), 0)::int`,
        })
        .from(photos)
        .where(and(eq(photos.eventId, ev.id), eq(photos.isDeleted, false)));

      const [pendingReqs] = await db
        .select({ count: sql<number>`count(*)::int` })
        .from(guestAccessRequests)
        .where(
          and(
            eq(guestAccessRequests.eventId, ev.id),
            eq(guestAccessRequests.status, "pending")
          )
        );

      return {
        ...ev,
        stats: photoStats ?? { total: 0, indexed: 0, failed: 0, faces: 0 },
        pendingRequests: pendingReqs?.count ?? 0,
      };
    })
  );

  return NextResponse.json({ events: enriched });
}

export async function POST(req: Request) {
  const session = await auth();
  const adminId = (session?.user as { id?: string } | undefined)?.id;
  if (!adminId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = (await req.json()) as {
    name: string;
    description?: string;
    eventDate?: string;
    driveFolderUrl: string;
    requireApproval?: boolean;
  };

  if (!body.name?.trim() || !body.driveFolderUrl?.trim()) {
    return NextResponse.json(
      { error: "Event name and Google Drive folder link are required." },
      { status: 400 }
    );
  }

  const folderId = parseDriveFolderId(body.driveFolderUrl);
  if (!folderId) {
    return NextResponse.json(
      { error: "Invalid Google Drive folder URL or ID." },
      { status: 400 }
    );
  }

  const [conn] = await db
    .select()
    .from(driveConnections)
    .where(eq(driveConnections.adminId, adminId));

  if (!conn) {
    return NextResponse.json(
      { error: "No Google Drive connection found. Please sign in again." },
      { status: 400 }
    );
  }

  let folderName = "Event Folder";
  try {
    const token = await getValidAccessToken(conn.id);
    const meta = await getDriveFolderMetadata(token, folderId);
    folderName = meta.name;
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Could not access Google Drive folder.",
      },
      { status: 400 }
    );
  }

  const slugBase = body.name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  const slug = `${slugBase}-${Math.random().toString(36).slice(2, 7)}`;

  const [createdEvent] = await db
    .insert(events)
    .values({
      adminId,
      name: body.name.trim(),
      slug,
      description: body.description?.trim() || null,
      eventDate: body.eventDate ? new Date(body.eventDate) : null,
      requireApproval: body.requireApproval ?? true,
    })
    .returning();

  await db.insert(eventFolders).values({
    eventId: createdEvent.id,
    driveConnectionId: conn.id,
    driveFolderId: folderId,
    folderName,
    folderUrl: body.driveFolderUrl.trim(),
  });

  return NextResponse.json({ event: createdEvent }, { status: 201 });
}
