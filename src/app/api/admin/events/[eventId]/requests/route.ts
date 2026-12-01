import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { db } from "@/db";
import { events, guestAccessRequests } from "@/db/schema";
import { eq, and, desc } from "drizzle-orm";

export async function GET(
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

  const requests = await db
    .select()
    .from(guestAccessRequests)
    .where(eq(guestAccessRequests.eventId, eventId))
    .orderBy(desc(guestAccessRequests.createdAt));

  return NextResponse.json({ requests });
}

export async function PATCH(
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
    requestId: string;
    status: "approved" | "rejected";
    accessLevel?: "full_and_selfie" | "selfie_only";
  };

  await db
    .update(guestAccessRequests)
    .set({
      status: body.status,
      accessLevel: body.accessLevel ?? "selfie_only",
      approvedAt: body.status === "approved" ? new Date() : null,
    })
    .where(
      and(
        eq(guestAccessRequests.id, body.requestId),
        eq(guestAccessRequests.eventId, eventId)
      )
    );

  return NextResponse.json({ ok: true });
}
