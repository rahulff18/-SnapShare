import { NextResponse } from "next/server";
import { db } from "@/db";
import {
  events,
  guestAccessRequests,
  faceEmbeddings,
  photos,
  guestSearchSessions,
} from "@/db/schema";
import { eq, and, sql, desc } from "drizzle-orm";
import { signPhotoToken } from "@/lib/security/guest-token";

async function verifyGuest(eventId: string, guestToken: string | null) {
  if (!guestToken) return null;
  const [record] = await db
    .select()
    .from(guestAccessRequests)
    .where(
      and(
        eq(guestAccessRequests.eventId, eventId),
        eq(guestAccessRequests.guestToken, guestToken),
        eq(guestAccessRequests.status, "approved")
      )
    );
  return record ?? null;
}

export async function GET(
  req: Request,
  context: { params: Promise<{ slug: string }> }
) {
  const { slug } = await context.params;
  const url = new URL(req.url);
  const guestToken = url.searchParams.get("guestToken");
  const page = Math.max(1, parseInt(url.searchParams.get("page") || "1", 10));
  const limit = 40;
  const offset = (page - 1) * limit;

  const [ev] = await db.select().from(events).where(eq(events.slug, slug));
  if (!ev) return NextResponse.json({ error: "Not found" }, { status: 404 });

  let guestId: string | undefined;
  if (ev.requireApproval) {
    const guest = await verifyGuest(ev.id, guestToken);
    guestId = guest?.id;
    if (!guest) {
      return NextResponse.json(
        { error: "Access not approved yet." },
        { status: 403 }
      );
    }
    if (guest.accessLevel !== "full_and_selfie") {
      return NextResponse.json(
        { error: "Your access is limited to your own selfie matches only." },
        { status: 403 }
      );
    }
  }

  const allPhotos = await db
    .select({
      id: photos.id,
      fileName: photos.fileName,
      width: photos.width,
      height: photos.height,
    })
    .from(photos)
    .where(and(eq(photos.eventId, ev.id), eq(photos.isDeleted, false)))
    .orderBy(desc(photos.createdAt))
    .limit(limit)
    .offset(offset);

  return NextResponse.json({
    photos: allPhotos.map((p) => ({
      ...p,
      token: signPhotoToken(p.id, ev.id, guestId),
    })),
    page,
    hasMore: allPhotos.length === limit,
  });
}

export async function POST(
  req: Request,
  context: { params: Promise<{ slug: string }> }
) {
  const { slug } = await context.params;
  const [ev] = await db.select().from(events).where(eq(events.slug, slug));
  if (!ev) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const body = (await req.json()) as {
    guestToken?: string;
    embedding: number[];
  };

  let guestId: string | undefined;
  if (ev.requireApproval) {
    const guest = await verifyGuest(ev.id, body.guestToken ?? null);
    guestId = guest?.id;
    if (!guest) {
      return NextResponse.json(
        { error: "Access not approved yet." },
        { status: 403 }
      );
    }
  }

  if (!Array.isArray(body.embedding) || body.embedding.length !== 512) {
    return NextResponse.json(
      { error: "Invalid 512-dim face embedding." },
      { status: 400 }
    );
  }

  const vectorStr = `[${body.embedding.join(",")}]`;
  const threshold = ev.similarityThreshold ?? 0.45;

  const matches = await db
    .select({
      photoId: faceEmbeddings.photoId,
      fileName: photos.fileName,
      similarity: sql<number>`1 - (${faceEmbeddings.embedding} <=> ${vectorStr}::vector)`,
    })
    .from(faceEmbeddings)
    .innerJoin(photos, eq(faceEmbeddings.photoId, photos.id))
    .where(
      and(
        eq(faceEmbeddings.eventId, ev.id),
        eq(photos.isDeleted, false),
        sql`1 - (${faceEmbeddings.embedding} <=> ${vectorStr}::vector) >= ${threshold}`
      )
    )
    .orderBy(
      sql`${faceEmbeddings.embedding} <=> ${vectorStr}::vector`
    )
    .limit(100);

  // Deduplicate by photoId keeping highest similarity
  const seen = new Map<
    string,
    { photoId: string; fileName: string; similarity: number }
  >();
  for (const m of matches) {
    const existing = seen.get(m.photoId);
    if (!existing || m.similarity > existing.similarity) {
      seen.set(m.photoId, m);
    }
  }

  const uniqueMatches = Array.from(seen.values()).map((m) => ({
    id: m.photoId,
    fileName: m.fileName,
    similarity: m.similarity,
    token: signPhotoToken(m.photoId, ev.id, guestId),
  }));

  await db.insert(guestSearchSessions).values({
    eventId: ev.id,
    matchCount: uniqueMatches.length,
  });

  return NextResponse.json({ matches: uniqueMatches });
}
