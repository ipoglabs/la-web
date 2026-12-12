"use server";

import mongoose from "mongoose";
import connectDB from "@/lib/db";
import PostDraft from "@/models/PostDraft";
import { getSession } from "@/lib/auth";
import { deleteImageVariants } from "@/lib/media/imageVariants";
import { cookies } from "next/headers";
import { COUNTRY_COOKIE, isAllowedCountry } from "@/lib/country-context";
import { getConfigByIso } from "@/config";
import { getDraftLimit } from "@/lib/draftLimits";
import {
  DAY_MS,
  DRAFT_TTL_DAYS,
  MAX_DRAFT_JSON_CHARS,
  type DraftFull,
  type DraftSummary,
} from "@/lib/drafts";

const POST_ID = /^[a-f0-9]{24}$/;
const MAX_PHOTOS = 15;

/** The market the form was filled in for ("market" from the page, else the country cookie), upper case. */
async function resolveCountry(market: string): Promise<string | null> {
  const m = (market ?? "").toUpperCase();
  if (isAllowedCountry(m)) return m;
  const c = ((await cookies()).get(COUNTRY_COOKIE)?.value ?? "").toUpperCase();
  return isAllowedCountry(c) ? c : null;
}

async function requireUserId(): Promise<mongoose.Types.ObjectId | null> {
  const session = await getSession();
  if (!session?.userId || !mongoose.Types.ObjectId.isValid(session.userId)) return null;
  return new mongoose.Types.ObjectId(session.userId);
}

/** Only photos that live in our own R2 bucket are kept. */
function ownPhotos(urls: unknown): string[] {
  const base = process.env.R2_PUBLIC_URL || "";
  if (!Array.isArray(urls)) return [];
  return urls
    .filter((u): u is string => typeof u === "string" && u.startsWith("http") && (!base || u.startsWith(base)))
    .slice(0, MAX_PHOTOS);
}

type DraftDoc = {
  postId: string;
  name?: string;
  title?: string;
  category?: string;
  subcategory?: string;
  country?: string;
  images?: string[];
  updatedAt?: Date;
  expiresAt?: Date;
  data?: Record<string, unknown>;
};

function toSummary(d: DraftDoc): DraftSummary {
  return {
    postId: d.postId,
    title: d.title ?? "",
    category: d.category ?? "",
    subcategory: d.subcategory ?? "",
    country: d.country ?? "",
    image: d.images?.[0] ?? null,
    updatedAt: (d.updatedAt ?? new Date()).toISOString(),
    expiresAt: (d.expiresAt ?? new Date()).toISOString(),
  };
}

/** Save (create or overwrite) the signed-in seller's draft for this post id. Resets the 30-day clock. */
export async function saveDraft(input: {
  postId: string;
  data: Record<string, unknown>;
  images: string[];
  country: string;
}): Promise<{ ok: true; postId: string; expiresAt: string } | { ok: false; error: string }> {
  try {
    const userId = await requireUserId();
    if (!userId) return { ok: false, error: "Please sign in to save a draft." };
    if (!POST_ID.test(input.postId)) return { ok: false, error: "Invalid draft id." };

    const data = input.data && typeof input.data === "object" ? input.data : {};
    if (JSON.stringify(data).length > MAX_DRAFT_JSON_CHARS) {
      return { ok: false, error: "This draft is too large to save." };
    }

    const country = await resolveCountry(input.country);
    if (!country) return { ok: false, error: "Pick your country first." };

    await connectDB();

    // The limit is per country and set in the back office. A draft already
    // saved can always be updated; only a NEW one is refused at the limit.
    const limit = await getDraftLimit(country);
    const existing = await PostDraft.exists({ userId, postId: input.postId });
    if (!existing) {
      const countryName = getConfigByIso(country)?.config.displayName ?? country;
      if (limit === 0) return { ok: false, error: `Saving drafts isn't available in ${countryName} right now.` };
      const count = await PostDraft.countDocuments({ userId, country: country.toLowerCase(), expiresAt: { $gt: new Date() } });
      if (count >= limit) {
        return {
          ok: false,
          error: `You can keep ${limit} draft${limit === 1 ? "" : "s"} in ${countryName}. Delete one from Drafts to save another.`,
        };
      }
    }

    const str = (v: unknown) => (typeof v === "string" ? v.trim().slice(0, 200) : "");
    const expiresAt = new Date(Date.now() + DRAFT_TTL_DAYS * DAY_MS);

    await PostDraft.findOneAndUpdate(
      { userId, postId: input.postId },
      {
        $set: {
          title: str(data.name),
          category: str(data.category),
          subcategory: str(data.subcategory),
          country: country.toLowerCase(),
          data,
          images: ownPhotos(input.images),
          expiresAt,
        },
      },
      { upsert: true, setDefaultsOnInsert: true },
    );

    return { ok: true, postId: input.postId, expiresAt: expiresAt.toISOString() };
  } catch (err) {
    console.error("saveDraft failed:", err);
    return { ok: false, error: "Couldn't save the draft. Please try again." };
  }
}

/** The signed-in seller's live drafts, newest first. */
export async function listMyDrafts(): Promise<DraftSummary[]> {
  const userId = await requireUserId();
  if (!userId) return [];
  await connectDB();
  const docs = await PostDraft.find({ userId, expiresAt: { $gt: new Date() } })
    .select("-data")
    .sort({ updatedAt: -1 })
    .limit(50)
    .lean<DraftDoc[]>();
  return docs.map(toSummary);
}

/** One draft with its form values, to put back into the post form. */
export async function getDraft(postId: string): Promise<DraftFull | null> {
  const userId = await requireUserId();
  if (!userId || !POST_ID.test(postId)) return null;
  await connectDB();
  const d = await PostDraft.findOne({ userId, postId, expiresAt: { $gt: new Date() } }).lean<DraftDoc>();
  if (!d) return null;
  return { ...toSummary(d), data: d.data ?? {}, images: d.images ?? [] };
}

/** The seller deleted a draft: remove it and its photos. */
export async function deleteDraft(postId: string): Promise<{ ok: boolean }> {
  const userId = await requireUserId();
  if (!userId || !POST_ID.test(postId)) return { ok: false };
  await connectDB();
  const d = await PostDraft.findOneAndDelete({ userId, postId }).lean<DraftDoc>();
  if (d?.images?.length) {
    await deleteImageVariants(d.images).catch((e) => console.error("draft photo cleanup failed:", e));
  }
  return { ok: true };
}

/** The ad was published: drop the draft record but KEEP its photos (they're the live ad's now). */
export async function discardDraftRecord(postId: string): Promise<void> {
  const userId = await requireUserId();
  if (!userId || !POST_ID.test(postId)) return;
  await connectDB();
  await PostDraft.deleteOne({ userId, postId });
}

/** For the Review page: how many drafts this seller may keep in the market, and how many they hold. */
export async function getDraftAllowance(
  market: string,
  postId: string,
): Promise<{ limit: number; used: number; hasThisDraft: boolean }> {
  const userId = await requireUserId();
  const country = await resolveCountry(market);
  if (!userId || !country) return { limit: 0, used: 0, hasThisDraft: false };
  await connectDB();
  const limit = await getDraftLimit(country);
  const used = await PostDraft.countDocuments({ userId, country: country.toLowerCase(), expiresAt: { $gt: new Date() } });
  const hasThisDraft = POST_ID.test(postId) && !!(await PostDraft.exists({ userId, postId }));
  return { limit, used, hasThisDraft };
}
