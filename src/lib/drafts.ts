/** Post drafts — shared constants (safe to import from client and server). */

/** A draft is kept this long after its last save, then the cleanup job deletes it. */
export const DRAFT_TTL_DAYS = 30;
/**
 * Drafts one account can keep PER COUNTRY, until the back office sets its own
 * (postcategorysettings.maxDrafts, one document per country — see
 * models/PostCategorySetting.ts and lib/draftLimits.ts). 0 turns drafts off there.
 */
export const DEFAULT_MAX_DRAFTS: Record<string, number> = { SG: 1, IN: 2, GB: 3 };
/** Used for a country with no default above and no back-office value. */
export const FALLBACK_MAX_DRAFTS = 1;
/** The back office can't set a limit higher than this. */
export const MAX_DRAFTS_CEILING = 20;
/** Biggest form snapshot we store (JSON characters) — a guard, forms are far smaller. */
export const MAX_DRAFT_JSON_CHARS = 200_000;

export const DAY_MS = 24 * 60 * 60 * 1000;

/** What /drafts shows for one draft. */
export type DraftSummary = {
  postId: string;
  title: string;
  category: string;
  subcategory: string;
  country: string;
  image: string | null;
  updatedAt: string;
  expiresAt: string;
};

/** Everything needed to put a draft back into the post form. */
export type DraftFull = DraftSummary & {
  data: Record<string, unknown>;
  images: string[];
};

/** Store keys that are not part of a saved draft (photos are saved as URLs; the rest is per-session). */
const NOT_SAVED = new Set(["images", "imageRefs", "savedValues", "editMode", "lastActiveAt", "sellerInfoUserId", "postId"]);

/** The post form's values, as plain JSON, ready to save as a draft. */
export function draftSnapshot(state: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(state)) {
    if (typeof v === "function" || NOT_SAVED.has(k)) continue;
    out[k] = v;
  }
  return JSON.parse(JSON.stringify(out));
}
