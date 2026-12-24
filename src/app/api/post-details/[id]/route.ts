import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { getOwnedPost } from "@/lib/getOwnedPost";

// The whole post, seller contacts included, for its owner only (the
// congratulation page). Never cached: a shared cache would hand one seller's
// response to the next caller.
const NO_STORE = { "Cache-Control": "private, no-store" };

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getSession();
    if (!session?.userId) {
      return NextResponse.json({ success: false, error: "Sign in required" }, { status: 401, headers: NO_STORE });
    }

    const { id } = await params;
    const post = await getOwnedPost(id);
    if (!post) {
      // Someone else's post looks the same as a missing one.
      return NextResponse.json({ success: false, error: "Post not found" }, { status: 404, headers: NO_STORE });
    }

    return NextResponse.json({ success: true, data: post }, { headers: NO_STORE });
  } catch (error) {
    console.error("Post fetch error:", error);
    return NextResponse.json({ success: false, error: "Server error" }, { status: 500, headers: NO_STORE });
  }
}
