import { db } from "@/db";
import { driveConnections } from "@/db/schema";
import { eq } from "drizzle-orm";

export interface DriveFileItem {
  id: string;
  name: string;
  mimeType: string;
  size?: string;
  modifiedTime?: string;
  imageMediaMetadata?: {
    width?: number;
    height?: number;
  };
}

export function parseDriveFolderId(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  // Match URLs like https://drive.google.com/drive/folders/1AbC2dEf3...
  const urlMatch = trimmed.match(/\/folders\/([a-zA-Z0-9_-]+)/);
  if (urlMatch) return urlMatch[1];

  // Match query param ?id=1AbC2dEf3...
  const idMatch = trimmed.match(/[?&]id=([a-zA-Z0-9_-]+)/);
  if (idMatch) return idMatch[1];

  // Raw folder ID
  if (/^[a-zA-Z0-9_-]{10,}$/.test(trimmed)) return trimmed;

  return null;
}

export async function getValidAccessToken(
  connectionId: string
): Promise<string> {
  const [conn] = await db
    .select()
    .from(driveConnections)
    .where(eq(driveConnections.id, connectionId));

  if (!conn) {
    throw new Error("Google Drive connection not found.");
  }

  const isExpired =
    conn.expiresAt && conn.expiresAt.getTime() < Date.now() + 60_000;

  if (!isExpired) {
    return conn.accessToken;
  }

  if (!conn.refreshToken) {
    throw new Error(
      "Google Drive access token expired and no refresh token is available. Please sign in again."
    );
  }

  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: process.env.GOOGLE_CLIENT_ID!,
      client_secret: process.env.GOOGLE_CLIENT_SECRET!,
      refresh_token: conn.refreshToken,
      grant_type: "refresh_token",
    }),
  });

  if (!res.ok) {
    throw new Error("Failed to refresh Google Drive access token.");
  }

  const data = (await res.json()) as {
    access_token: string;
    expires_in: number;
  };

  await db
    .update(driveConnections)
    .set({
      accessToken: data.access_token,
      expiresAt: new Date(Date.now() + data.expires_in * 1000),
      updatedAt: new Date(),
    })
    .where(eq(driveConnections.id, connectionId));

  return data.access_token;
}

export async function getDriveFolderMetadata(
  accessToken: string,
  folderId: string
): Promise<{ id: string; name: string }> {
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(
      folderId
    )}?fields=id,name,mimeType&supportsAllDrives=true`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );

  if (!res.ok) {
    throw new Error("Could not access Google Drive folder. Check permissions.");
  }

  const data = (await res.json()) as {
    id: string;
    name: string;
    mimeType: string;
  };
  return { id: data.id, name: data.name };
}

export async function listDriveFolderPhotos(
  accessToken: string,
  folderId: string
): Promise<DriveFileItem[]> {
  const allFiles: DriveFileItem[] = [];
  let pageToken: string | undefined;

  do {
    const query = `'${folderId}' in parents and mimeType contains 'image/' and trashed = false`;
    const params = new URLSearchParams({
      q: query,
      fields:
        "nextPageToken, files(id, name, mimeType, size, modifiedTime, imageMediaMetadata(width, height))",
      pageSize: "500",
      supportsAllDrives: "true",
      includeItemsFromAllDrives: "true",
    });
    if (pageToken) params.set("pageToken", pageToken);

    const res = await fetch(
      `https://www.googleapis.com/drive/v3/files?${params.toString()}`,
      {
        headers: { Authorization: `Bearer ${accessToken}` },
      }
    );

    if (!res.ok) {
      throw new Error(`Google Drive API error: ${res.status}`);
    }

    const data = (await res.json()) as {
      files?: DriveFileItem[];
      nextPageToken?: string;
    };

    if (data.files) {
      allFiles.push(...data.files);
    }
    pageToken = data.nextPageToken;
  } while (pageToken);

  return allFiles;
}

export async function fetchDriveFileResponse(
  accessToken: string,
  fileId: string
): Promise<Response> {
  return fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(
      fileId
    )}?alt=media&supportsAllDrives=true`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
}
