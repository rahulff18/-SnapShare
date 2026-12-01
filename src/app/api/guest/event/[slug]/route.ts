import { NextResponse } from "next/server";
import { db } from "@/db";
import { events, guestAccessRequests } from "@/db/schema";
import { eq, and } from "drizzle-orm";
import crypto from "crypto";

export async function GET(
  req: Request,
  context: { params: Promise<{ slug: string }> }
) {
  const { slug } = await context.params;
  const url = new URL(req.url);
  const guestToken = url.searchParams.get("guestToken");

  const [ev] = await db
    .select({
      id: events.id,
      name: events.name,
      slug: events.slug,
      description: events.description,
      eventDate: events.eventDate,
      requireApproval: events.requireApproval,
      isArchived: events.isArchived,
    })
    .from(events)
    .where(eq(events.slug, slug));

  if (!ev || ev.isArchived) {
    return NextResponse.json({ error: "Event not found" }, { status: 404 });
  }

  let guestAccess: {
    status: string;
    accessLevel: string;
    guestName: string;
  } | null = null;

  if (guestToken) {
    const [reqRecord] = await db
      .select({
        status: guestAccessRequests.status,
        accessLevel: guestAccessRequests.accessLevel,
        guestName: guestAccessRequests.guestName,
      })
      .from(guestAccessRequests)
      .where(
        and(
          eq(guestAccessRequests.eventId, ev.id),
          eq(guestAccessRequests.guestToken, guestToken)
        )
      );
    if (reqRecord) {
      guestAccess = reqRecord;
    }
  }

  return NextResponse.json({ event: ev, guestAccess });
}

export async function POST(
  req: Request,
  context: { params: Promise<{ slug: string }> }
) {
  const { slug } = await context.params;
  const [ev] = await db
    .select()
    .from(events)
    .where(eq(events.slug, slug));

  if (!ev || ev.isArchived) {
    return NextResponse.json({ error: "Event not found" }, { status: 404 });
  }

  const body = (await req.json()) as {
    guestName: string;
    guestContact?: string;
  };

  if (!body.guestName?.trim()) {
    return NextResponse.json(
      { error: "Please enter your name." },
      { status: 400 }
    );
  }

  const guestToken = crypto.randomBytes(16).toString("hex");
  const status = ev.requireApproval ? "pending" : "approved";
  const accessLevel = ev.requireApproval ? "selfie_only" : "full_and_selfie";

  await db.insert(guestAccessRequests).values({
    eventId: ev.id,
    guestName: body.guestName.trim(),
    guestContact: body.guestContact?.trim() || null,
    guestToken,
    status,
    accessLevel,
    approvedAt: status === "approved" ? new Date() : null,
  });

  return NextResponse.json(
    { guestToken, status, accessLevel },
    { status: 201 }
  );
}
