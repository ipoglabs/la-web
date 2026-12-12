import mongoose from "mongoose";

/**
 * PostDraft — an unfinished ad saved from the post Review page ("Save as
 * draft"). Kept in its own collection (not `posts`) so drafts can never show
 * up in search, listings, My Ads counts or the back office.
 *
 * `postId` is the id the post form generated up front: it names the R2 photo
 * folder and becomes the real post's _id when the ad is finally submitted, so
 * a draft's photos carry straight over. One draft per (user, postId).
 *
 * Deleted 30 days after the last save by the daily `draft-cleanup` job
 * (lib/jobs/draft-cleanup.job.ts), which also removes the photos from R2 — a
 * Mongo TTL index would drop the document but leave the photos orphaned.
 */
const PostDraftSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    postId: { type: String, required: true },

    // Denormalised for the /drafts list.
    title: { type: String, default: "" },
    category: { type: String, default: "" },
    subcategory: { type: String, default: "" },
    country: { type: String, default: "" },

    /** The post form's values (usePostFormStore minus photos / functions). */
    data: { type: mongoose.Schema.Types.Mixed, default: {} },
    /** Uploaded R2 photo URLs, in order. */
    images: { type: [String], default: [] },

    expiresAt: { type: Date, required: true, index: true },
  },
  { timestamps: true },
);

PostDraftSchema.index({ userId: 1, postId: 1 }, { unique: true });

export default mongoose.models.PostDraft || mongoose.model("PostDraft", PostDraftSchema);
