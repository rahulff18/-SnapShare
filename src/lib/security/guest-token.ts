import crypto from "crypto";

const getSecret = () => {
  const s = process.env.GUEST_TOKEN_SECRET || process.env.AUTH_SECRET;
  if (!s && process.env.NODE_ENV === "production") {
    throw new Error("GUEST_TOKEN_SECRET or AUTH_SECRET must be set");
  }
  return s || "dev-fallback-secret-change-in-prod";
};

export interface PhotoTokenPayload {
  photoId: string;
  eventId: string;
  /** Guest access request id; re-checked on every photo load */
  gid?: string;
  exp: number;
}

export function signPhotoToken(
  photoId: string,
  eventId: string,
  guestRequestId?: string,
  ttlSeconds = 3600
): string {
  const payload: PhotoTokenPayload = {
    photoId,
    eventId,
    gid: guestRequestId,
    exp: Math.floor(Date.now() / 1000) + ttlSeconds,
  };
  const encoded = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const sig = crypto
    .createHmac("sha256", getSecret())
    .update(encoded)
    .digest("base64url");
  return `${encoded}.${sig}`;
}

export function verifyPhotoToken(token: string): PhotoTokenPayload | null {
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;

  const expectedSig = crypto
    .createHmac("sha256", getSecret())
    .update(encoded)
    .digest("base64url");

  const a = Buffer.from(sig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return null;
  }

  try {
    const payload = JSON.parse(
      Buffer.from(encoded, "base64url").toString("utf8")
    ) as PhotoTokenPayload;
    if (payload.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}
