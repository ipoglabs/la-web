import User from "@/models/user";
import Otp from "@/models/Otp";
import { normalizeTarget } from "@/lib/otpUtils";

/**
 * Whether `phone` may be the contact number on this user's ad. Allowed:
 * one of the account's own verified numbers, the number
 * the ad already had (editing), or a number that passed an SMS code in the
 * last few minutes — the Review page's "Use another number for this ad"
 * (post/preview/AdPhonePicker.tsx), checked against the same verified Otp
 * record the profile's add-number flow uses.
 */
export async function isAllowedAdPhone(
  userId: string,
  phone: string,
  previousPhone?: string | null,
): Promise<boolean> {
  const target = normalizeTarget("phone", phone);
  if (target.replace(/\D/g, "").length < 5) return false;
  const same = (other?: string | null) => !!other && normalizeTarget("phone", other) === target;

  if (same(previousPhone)) return true;

  const user = await User.findById(userId)
    .select("primaryNumber isPrimaryNumberVerified secondaryNumber1 secondaryNumber2")
    .lean<{
      primaryNumber?: string;
      isPrimaryNumberVerified?: boolean;
      secondaryNumber1?: string;
      secondaryNumber2?: string;
    }>();
  // A primary number that never passed its SMS code doesn't count.
  const own = user
    ? [user.isPrimaryNumberVerified ? user.primaryNumber : "", user.secondaryNumber1, user.secondaryNumber2]
    : [];
  if (own.some(same)) return true;

  const verified = await Otp.exists({ target, channel: "phone", verified: true, expiresAt: { $gt: new Date() } });
  return !!verified;
}

export const AD_PHONE_ERROR =
  "Please verify the phone number for this ad with the code we text you (Review page → Contact).";
