/**
 * lib/auth-proof.ts
 *
 * Short-lived, signed "identity proof" tokens — closes the account-
 * enumeration gap flagged in the 2026-07-16 Register+Login architecture
 * audit: `POST /api/auth/resolve-identity` used to accept ANY client-
 * supplied `{ method, identifier }` and answer "does an account exist?"
 * with no proof the caller had actually verified that identifier first.
 *
 * Every identity-proof route (`callback/google`, `callback/apple`,
 * `phone/verify-otp`, `verify-magic`) now mints one of these tokens on
 * success and returns it alongside its existing response data.
 * `resolve-identity` requires and validates one before answering — a
 * request for an identifier the caller never actually verified is
 * rejected outright, rather than silently confirming/denying its
 * existence.
 *
 * HMAC-signed with `AUTH_PROOF_SECRET`, 5-minute TTL. This is NOT a session
 * token — it proves nothing beyond "this exact identifier was verified in
 * the last 5 minutes", which is exactly what resolve-identity needs.
 *
 * The secret has no fallback: anyone who knows it can sign in as any account,
 * so it must never appear in the code (this repository is readable).
 * Set it in every environment (`openssl rand -hex 32`).
 */
import { createHmac, timingSafeEqual } from "crypto";

const TTL_MS = 5 * 60_000;

interface ProofPayload {
  method: string;
  identifier: string | null;
  exp: number;
}

function sign(payloadB64: string): string {
  // Read on use, not at import, so a build without the variable still completes.
  const secret = process.env.AUTH_PROOF_SECRET;
  if (!secret) throw new Error("AUTH_PROOF_SECRET is not set");
  return createHmac("sha256", secret).update(payloadB64).digest("base64url");
}

/** Mints a proof token for a just-verified `{ method, identifier }` pair. */
export function signIdentityProof(method: string, identifier: string | null): string {
  const payload: ProofPayload = { method, identifier, exp: Date.now() + TTL_MS };
  const payloadB64 = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  return `${payloadB64}.${sign(payloadB64)}`;
}

/** Validates a proof token was minted for exactly this `{ method, identifier }` and hasn't expired. */
export function verifyIdentityProof(
  token: string | null | undefined,
  method: string,
  identifier: string | null
): boolean {
  if (!token) return false;
  const [payloadB64, sig] = token.split(".");
  if (!payloadB64 || !sig) return false;

  const expectedSig = sign(payloadB64);
  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !timingSafeEqual(sigBuf, expectedBuf)) return false;

  let payload: ProofPayload;
  try {
    payload = JSON.parse(Buffer.from(payloadB64, "base64url").toString("utf8"));
  } catch {
    return false;
  }

  if (payload.exp < Date.now()) return false;
  if (payload.method !== method) return false;
  if ((payload.identifier ?? null) !== (identifier ?? null)) return false;
  return true;
}
