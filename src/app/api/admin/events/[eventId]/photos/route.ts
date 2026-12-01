import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { db } from "@/db";
import { events, photos, faceEmbeddings } from "@/db/schema";
import { eq, and, inArray } from "drizzle-orm";

export async function GET(
  req: Request,
  context: { params: Promise<{ eventId: string }> }
) {
  const session = await auth();
  const adminId = (session?.user as { id?: string } | undefined)?.id;
  if (!adminId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { eventId } = await context.params;
  const url = new URL(req.url);
  const includeFailed = url.searchParams.get("retryFailed") === "true";

  const [ev] = await db
    .select()
    .from(events)
    .where(and(eq(events.id, eventId), eq(events.adminId, adminId)));

  if (!ev) {
    return NextResponse.json({ error: "Event not found" }, { status: 404 });
  }

  const statuses = includeFailed ? ["pending", "failed"] : ["pending"];
  const queue = await db
    .select({
      id: photos.id,
      fileName: photos.fileName,
      indexingStatus: photos.indexingStatus,
    })
    .from(photos)
    .where(
      and(
        eq(photos.eventId, eventId),
        eq(photos.isDeleted, false),
        inArray(photos.indexingStatus, statuses)
      )
    );

  return NextResponse.json({ queue });
}

export async function POST(
  req: Request,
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

  const body = (await req.json()) as {
    photoId: string;
    status: "indexed" | "failed";
    error?: string;
    faces?: Array<{
      embedding: number[];
      box: { x: number; y: number; width: number; height: number; score: number };
    }>;
  };

  if (body.status === "failed") {
    await db
      .update(photos)
      .set({
        indexingStatus: "failed",
        indexingError: body.error ?? "Unknown error",
        updatedAt: new Date(),
      })
      .where(and(eq(photos.id, body.photoId), eq(photos.eventId, eventId)));
    return NextResponse.json({ ok: true });
  }

  // Clear old embeddings for this photo if re-indexing
  await db
    .delete(faceEmbeddings)
    .where(eq(faceEmbeddings.photoId, body.photoId));

  const faces = body.faces ?? [];
  if (faces.length > 0) {
    await db.insert(faceEmbeddings).values(
      faces.map((f) => ({
        eventId,
        photoId: body.photoId,
        embedding: f.embedding,
        boundingBox: {
          x: f.box.x,
          y: f.box.y,
          width: f.box.width,
          height: f.box.height,
        },
        detectionScore: f.box.score,
      }))
    );
  }

  await db
    .update(photos)
    .set({
      indexingStatus: "indexed",
      indexingError: null,
      faceCount: faces.length,
      indexedAt: new Date(),
      updatedAt: new Date(),
    })
    .where(and(eq(photos.id, body.photoId), eq(photos.eventId, eventId)));

  return NextResponse.json({ ok: true, faceCount: faces.length });
}
