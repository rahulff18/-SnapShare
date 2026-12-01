import crypto from "crypto";

const getSecret = () =>
  process.env.GUEST_TOKEN_SECRET ||
  process.env.AUTH_SECRET ||
  "dev-fallback-secret-change-in-prod";

export interface PhotoTokenPayload {
  photoId: string;
  eventId: string;
  exp: number;
}

export function signPhotoToken(
  photoId: string,
  eventId: string,
  ttlSeconds = 3600
): string {
  const payload: PhotoTokenPayload = {
    photoId,
    eventId,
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

  if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expectedSig))) {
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
