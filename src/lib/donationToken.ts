import { createHmac, timingSafeEqual } from "crypto";

/** Proves the caller is the one who created this donation record (guests can donate). */
export function donationToken(donationId: string): string {
  const secret = process.env.JWT_SECRET;
  if (!secret) throw new Error("JWT_SECRET is not set");
  return createHmac("sha256", secret).update(`donation:${donationId}`).digest("base64url");
}

export function isDonationToken(donationId: string, token: unknown): boolean {
  if (typeof token !== "string") return false;
  const given = Buffer.from(token);
  const expected = Buffer.from(donationToken(donationId));
  return given.length === expected.length && timingSafeEqual(given, expected);
}
