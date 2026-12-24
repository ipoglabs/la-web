import { getOpenReportAdIds, resolveMyAdStatus } from "@/lib/myAdsStatus";
import { resolvePostId } from "@/lib/mapPostToFeaturedItem";

type EditablePost = Parameters<typeof resolveMyAdStatus>[0] & Parameters<typeof resolvePostId>[0];

/**
 * Whether the seller may edit this ad: the same statuses Manage Ads offers an
 * Edit button for. Saving sends an ad back to review, so without this a seller
 * could use an edit to get a rejected, reported or suspended ad back in.
 */
export async function canSellerEdit(post: EditablePost): Promise<boolean> {
  if (post.status === "deleted") return false;
  const id = resolvePostId(post);
  const status = resolveMyAdStatus(post, (await getOpenReportAdIds([id])).has(id));
  return !["pending", "rejected", "blocked", "under-review"].includes(status);
}
