// src/app/actions/getPostById.ts
"use server";

import { getOwnedPost } from "@/lib/getOwnedPost";
import { canSellerEdit } from "@/lib/canSellerEdit";
import { toClientPost } from "@/lib/serialize";

/** The post being edited. A server action is callable by anyone, so it only
 *  ever returns the caller's own post. */
export async function getPostById(id: string) {
  const post = await getOwnedPost(id);
  if (!post || !(await canSellerEdit(post))) return null;
  // The form saves against `id`; a lean document only has `_id`.
  return toClientPost({ ...post, id: String(post._id) });
}
