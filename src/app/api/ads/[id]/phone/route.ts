/**
 * app/api/ads/[id]/phone/route.ts
 *
 * GET /api/ads/{adsId or Mongo id}/phone — the phone numbers a seller chose to
 * show buyers on one ad (Review page → Contact: "Show my number" and each extra
 * contact's own switch). Numbers are never in the public listing payload; this
 * is the only way to read them.
 *
 * Needs a signed-in caller with a verified email or phone (same bar as chat),
 * and is rate-limited per account so the numbers can't be scraped in bulk.
 *
 * Responses:
 *   200 { contacts: [{ name, phone }] }   — may be empty (seller shows none)
 *   401 { error: "sign_in" }              — not signed in
 *   403 { error: "not_verified" }         — caller has no verified email/phone
 *   404 { error: "not_found" }            — no live ad with that id
 *   429                                   — too many reveals
 */
import { NextResponse } from "next/server";
import mongoose from "mongoose";
import { getSession } from "@/lib/auth";
import dbConnect from "@/lib/db";
import Post from "@/models/post";
import { publicPostFilter } from "@/lib/postVisibility";
import { getVerificationStatus } from "@/lib/verification";
import { checkRateLimit, rateLimitResponse } from "@/lib/rate-limit";
import type { AdContact } from "@/lib/adContacts";

const RATE_LIMIT = 30;
const RATE_WINDOW_MS = 60 * 60_000;

type Seller = { name?: string; phone?: string; showPhone?: boolean; extraContacts?: AdContact[] };

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  if (!session?.userId) return NextResponse.json({ error: "sign_in" }, { status: 401 });

  if (!checkRateLimit(`ad-phone:${session.userId}`, RATE_LIMIT, RATE_WINDOW_MS)) {
    return rateLimitResponse(600);
  }

  const { id } = await params;
  await dbConnect();

  const verification = await getVerificationStatus(session.userId);
  if (!verification?.hasVerifiedContact) {
    return NextResponse.json({ error: "not_verified" }, { status: 403 });
  }

  const post = await Post.findOne({
    ...(mongoose.isValidObjectId(id) ? { $or: [{ adsId: id }, { _id: id }] } : { adsId: id }),
    ...publicPostFilter(),
  })
    .select("seller_info ownerId")
    .lean<{ seller_info?: Seller; ownerId?: mongoose.Types.ObjectId } | null>();
  if (!post) return NextResponse.json({ error: "not_found" }, { status: 404 });

  const info = post.seller_info ?? {};
  const contacts: { name: string; phone: string }[] = [];
  if (info.showPhone && info.phone) contacts.push({ name: info.name || "Seller", phone: info.phone });
  for (const c of info.extraContacts ?? []) {
    if (c.showPhone && c.phone) contacts.push({ name: c.name || "Contact", phone: c.phone });
  }

  return NextResponse.json({ contacts }, { headers: { "cache-control": "private, no-store" } });
}
