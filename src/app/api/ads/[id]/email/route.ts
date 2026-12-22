/**
 * app/api/ads/[id]/email/route.ts
 *
 * POST /api/ads/{adsId or Mongo id}/email { message } — a buyer's "Email seller".
 *
 * The seller's address is never revealed and neither is the buyer's: the
 * message is saved as a message in a LokalAds chat about the ad (found or
 * created, same as ChitChat), and the seller gets a LISTING_INQUIRY email with
 * a button that opens that chat. Replying happens in chat, so the seller's
 * inbox never carries the buyer's address.
 *
 * Needs a signed-in caller with a verified email or phone (same bar as chat),
 * not the ad's owner. Rate-limited per account and per account+ad.
 *
 * Responses:
 *   201 { conversationId, emailed }   — saved in chat; `emailed` is false when
 *                                       the seller has no verified email (chat only)
 *   400 { error }                      — message too short / too long
 *   401 { error: "sign_in" }
 *   403 { error: "not_verified" | "own_ad" | "blocked" | "seller_deleted" }
 *   404 { error: "not_found" }
 *   429                                — too many messages
 */
import { NextResponse } from "next/server";
import mongoose from "mongoose";
import { getSession } from "@/lib/auth";
import dbConnect from "@/lib/db";
import Post from "@/models/post";
import User from "@/models/user";
import Conversation from "@/models/Conversation";
import Message from "@/models/Message";
import { publicPostFilter } from "@/lib/postVisibility";
import { getVerificationStatus } from "@/lib/verification";
import { checkRateLimit, rateLimitResponse } from "@/lib/rate-limit";
import { filterChatChars } from "@/lib/chatValidation";
import { resolvePrice, resolvePostId, type LeanPost } from "@/lib/mapPostToFeaturedItem";
import { sendEmail } from "@/lib/email";
import { logActivity } from "@/lib/activityLog";

const MIN_LENGTH = 5;
const MAX_LENGTH = 1000;
const HOUR = 60 * 60_000;

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await getSession();
    if (!session?.userId) return NextResponse.json({ error: "sign_in" }, { status: 401 });

    const { id } = await params;
    if (
      !checkRateLimit(`ad-email:${session.userId}`, 10, HOUR) ||
      !checkRateLimit(`ad-email:${session.userId}:${id}`, 3, HOUR)
    ) {
      return rateLimitResponse(600);
    }

    const body = (await req.json().catch(() => ({}))) as { message?: unknown };
    const message = filterChatChars(typeof body.message === "string" ? body.message : "").trim();
    if (message.length < MIN_LENGTH) {
      return NextResponse.json({ error: `Write at least ${MIN_LENGTH} characters.` }, { status: 400 });
    }
    if (message.length > MAX_LENGTH) {
      return NextResponse.json({ error: `Keep it under ${MAX_LENGTH} characters.` }, { status: 400 });
    }

    await dbConnect();
    const verification = await getVerificationStatus(session.userId);
    if (!verification?.hasVerifiedContact) {
      return NextResponse.json({ error: "not_verified" }, { status: 403 });
    }

    const post = await Post.findOne({
      ...(mongoose.isValidObjectId(id) ? { $or: [{ adsId: id }, { _id: id }] } : { adsId: id }),
      ...publicPostFilter(),
    }).lean<(LeanPost & { ownerId?: mongoose.Types.ObjectId }) | null>();
    if (!post || !post.ownerId) return NextResponse.json({ error: "not_found" }, { status: 404 });

    if (String(post.ownerId) === session.userId) {
      return NextResponse.json({ error: "own_ad" }, { status: 403 });
    }

    const [owner, buyer] = await Promise.all([
      User.findById(post.ownerId)
        .select("email isEmailVerified isDeleted")
        .lean<{ email?: string; isEmailVerified?: boolean; isDeleted?: boolean } | null>(),
      User.findById(session.userId).select("fullName").lean<{ fullName?: string } | null>(),
    ]);
    if (!owner || owner.isDeleted) return NextResponse.json({ error: "seller_deleted" }, { status: 403 });

    // Chat first — the same find-or-create ChitChat does.
    const buyerId = new mongoose.Types.ObjectId(session.userId);
    const adId = resolvePostId(post);
    let conv = await Conversation.findOne({ participants: { $all: [buyerId, post.ownerId] }, adId });
    if (conv && conv.blockedBy.length > 0) return NextResponse.json({ error: "blocked" }, { status: 403 });
    if (!conv) {
      conv = await Conversation.create({
        participants: [buyerId, post.ownerId],
        adId,
        adTitle: post.name,
        adPrice: resolvePrice(post).priceLabel,
        adImage: post.images?.[0] ?? "",
        createdBy: buyerId,
      });
    }

    await Message.create({ conversationId: conv._id, senderId: buyerId, text: message, readBy: [buyerId] });
    await Conversation.findByIdAndUpdate(conv._id, {
      lastMessage: message.length > 80 ? `${message.slice(0, 80)}…` : message,
      lastMessageAt: new Date(),
    });
    await logActivity(buyerId, "MESSAGE_SENT", { conversationId: String(conv._id), via: "email-seller" });

    // Then the nudge. The ad's own contact email if it has one (addPost only
    // keeps it when verified), else the account's verified address.
    const to = post.seller_info?.email || (owner.isEmailVerified ? owner.email : "");
    let emailed = false;
    if (to) {
      const result = await sendEmail({
        type: "LISTING_INQUIRY",
        to,
        data: {
          listingTitle: post.name,
          listingId: adId,
          buyerName: buyer?.fullName || "A buyer",
          message,
          replyUrl: `/chat?conv=${String(conv._id)}`,
        },
      });
      emailed = result.success;
      if (!result.success) console.error("[POST /api/ads/[id]/email] email failed:", result.error);
    }

    return NextResponse.json({ conversationId: String(conv._id), emailed }, { status: 201 });
  } catch (err) {
    console.error("[POST /api/ads/[id]/email]", err);
    return NextResponse.json({ error: "Something went wrong" }, { status: 500 });
  }
}
