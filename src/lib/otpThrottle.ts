import { headers } from "next/headers";
import OtpThrottle from "@/models/otpThrottle";

// Kept in Mongo, not in memory: serverless instances don't share memory.
const RESEND_GAP_MS = 30_000;
const HOUR_MS = 60 * 60_000;
const SENDS_PER_TARGET_PER_HOUR = 5;
const SENDS_PER_IP_PER_HOUR = 20;

export class TooManyRequestsError extends Error {}

/** Counts one hit against `key` and says whether it is still within `limit`. */
async function withinLimit(key: string, limit: number, windowMs: number): Promise<boolean> {
  const now = new Date();
  const live = { $gt: ["$expiresAt", now] };
  const update = () =>
    OtpThrottle.collection.findOneAndUpdate(
      { _id: key as never },
      [
        {
          $set: {
            count: { $cond: [live, { $add: ["$count", 1] }, 1] },
            expiresAt: { $cond: [live, "$expiresAt", new Date(now.getTime() + windowMs)] },
          },
        },
      ],
      { upsert: true, returnDocument: "after" }
    );
  // Two first hits at once can both try to insert; the second attempt updates.
  const doc = await update().catch(update);
  return !!doc && doc.count <= limit;
}

/** Call before sending any code. The caller must already be connected to Mongo. */
export async function assertCanSendCode(channel: "email" | "phone", target: string) {
  const h = await headers();
  const ip = h.get("x-real-ip") || h.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";

  if (!(await withinLimit(`ip:${ip}`, SENDS_PER_IP_PER_HOUR, HOUR_MS))) {
    throw new TooManyRequestsError("Too many codes requested. Try again in an hour.");
  }
  if (!(await withinLimit(`gap:${channel}:${target}`, 1, RESEND_GAP_MS))) {
    throw new TooManyRequestsError("A code was just sent. Wait 30 seconds before asking again.");
  }
  if (!(await withinLimit(`send:${channel}:${target}`, SENDS_PER_TARGET_PER_HOUR, HOUR_MS))) {
    throw new TooManyRequestsError("Too many codes requested. Try again in an hour.");
  }
}
