import { NextResponse } from "next/server";
import { neon } from "@neondatabase/serverless";

export async function GET() {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    return NextResponse.json(
      {
        connected: false,
        pgvector: false,
        message: "DATABASE_URL is not configured in .env.local yet.",
      },
      { status: 200 }
    );
  }

  try {
    const sql = neon(databaseUrl);
    const ext = await sql`
      SELECT extname, extversion FROM pg_extension WHERE extname = 'vector';
    `;
    return NextResponse.json({
      connected: true,
      pgvector: ext.length > 0,
      version: ext[0]?.extversion ?? null,
    });
  } catch (err) {
    return NextResponse.json(
      {
        connected: false,
        pgvector: false,
        message: err instanceof Error ? err.message : "Database error",
      },
      { status: 500 }
    );
  }
}
