import { Types } from "mongoose";
import connectDB from "@/lib/db";
import Post from "@/models/post";
import { getSession } from "@/lib/auth";

/**
 * The signed-in seller's own post (by `_id` or `adsId`), as stored — including their phone and email,
 * so nothing may read a whole post for the client except through this. Null
 * when the post doesn't exist, was deleted, or belongs to someone else. Posts
 * from before `ownerId` are matched on the contact email, as updatePost does.
 */
export async function getOwnedPost(id: string) {
  if (!id) return null;

  const session = await getSession();
  if (!session?.userId) return null;

  await connectDB();
  const post = Types.ObjectId.isValid(id)
    ? await Post.findById(new Types.ObjectId(id)).lean()
    : await Post.findOne({ adsId: String(id) }).lean();
  if (!post || post.status === "deleted") return null;

  const email = session.email?.trim().toLowerCase();
  const owned = post.ownerId
    ? String(post.ownerId) === String(session.userId)
    : !!email && post.seller_info?.email?.trim().toLowerCase() === email;

  return owned ? post : null;
}
