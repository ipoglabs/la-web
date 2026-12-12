/**
 * lib/draftLimits.ts — how many post drafts one account may keep in a country.
 *
 * The back office (lokalads-bo → Countries) sets `maxDrafts` on the country's
 * `postcategorysettings` document; until it does, the defaults in
 * lib/drafts.ts apply (SG 1, IN 2, GB 3). Read fresh from the database so a
 * change takes effect at once.
 */

import dbConnect from "@/lib/db";
import PostCategorySetting from "@/models/PostCategorySetting";
import { DEFAULT_MAX_DRAFTS, FALLBACK_MAX_DRAFTS, MAX_DRAFTS_CEILING } from "@/lib/drafts";

export async function getDraftLimit(isoCode: string): Promise<number> {
  const iso = isoCode.toUpperCase();
  const fallback = DEFAULT_MAX_DRAFTS[iso] ?? FALLBACK_MAX_DRAFTS;
  try {
    await dbConnect();
    const s = await PostCategorySetting.findOne({ country: iso }).select("maxDrafts").lean<{ maxDrafts?: number }>();
    const v = s?.maxDrafts;
    if (typeof v === "number" && Number.isInteger(v) && v >= 0) return Math.min(v, MAX_DRAFTS_CEILING);
  } catch (e) {
    console.error("[draftLimits] using the default limit:", e);
  }
  return fallback;
}
