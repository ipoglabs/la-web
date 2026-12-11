import connectDB from "@/lib/db";
import User from "@/models/user";

export type VerificationStatus = {
  isEmailVerified: boolean;
  isPrimaryNumberVerified: boolean;
  isFullyVerified: boolean;
  /** At least one of email / primary phone verified — enough to post an ad or chat. */
  hasVerifiedContact: boolean;
};

/**
 * Reads verification flags fresh from the DB — the session JWT doesn't
 * carry them and can be stale. Gates any action that needs a reachable,
 * verified way to reach the user (posting ads, chat): one verified email OR
 * phone is enough — `hasVerifiedContact`.
 */
export async function getVerificationStatus(userId: string): Promise<VerificationStatus | null> {
  await connectDB();
  const user = await User.findById(userId).select("isEmailVerified isPrimaryNumberVerified");
  if (!user) return null;

  const isEmailVerified = Boolean(user.isEmailVerified);
  const isPrimaryNumberVerified = Boolean(user.isPrimaryNumberVerified);
  return {
    isEmailVerified,
    isPrimaryNumberVerified,
    isFullyVerified: isEmailVerified && isPrimaryNumberVerified,
    hasVerifiedContact: isEmailVerified || isPrimaryNumberVerified,
  };
}
