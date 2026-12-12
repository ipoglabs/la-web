"use server";

import connectDB from "@/lib/db";
import User from "@/models/user";
import { getSession } from "@/lib/auth";
import { normalizeTarget } from "@/lib/otpUtils";

/**
 * Is this phone number free to add to the signed-in account? Runs BEFORE the
 * SMS code is sent so the user hears "already in use" up front instead of
 * after typing a code (updateContact still re-checks on save — this is only
 * the early warning). Signed-in only, so it can't be used to probe numbers.
 */
export async function checkPhoneAvailable(value: string): Promise<{ available: boolean }> {
  const session = await getSession();
  if (!session?.userId) throw new Error("Unauthorized");

  const normalized = normalizeTarget("phone", value.trim());
  if (normalized.length <= 4) throw new Error("Invalid phone number");

  await connectDB();
  const existing = await User.findOne({
    _id: { $ne: session.userId },
    accountStatus: { $ne: "Deleted" },
    $or: [
      { primaryNumber: normalized },
      { secondaryNumber1: normalized },
      { secondaryNumber2: normalized },
    ],
  }).select("_id");

  return { available: !existing };
}
