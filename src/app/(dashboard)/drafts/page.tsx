/**
 * /drafts — unfinished ads the seller saved from the post Review page
 * ("Save as draft"). Each is kept for 30 days after its last save. The page
 * owns auth + the data fetch; DraftsClient.tsx renders the list and resumes
 * a draft back into the post form.
 */
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { listMyDrafts } from "@/app/actions/drafts";
import { DRAFT_TTL_DAYS } from "@/lib/drafts";
import DraftsClient from "./DraftsClient";

export const dynamic = "force-dynamic";

export default async function DraftsPage() {
  const session = await getSession();
  if (!session) redirect("/login?redirect=/drafts");

  const drafts = await listMyDrafts();

  return (
    <div className="container-app py-6 sm:py-8">
      <h1 className="mb-1 text-2xl font-semibold text-slate-900">Drafts</h1>
      <p className="mb-6 text-base text-slate-700">
        Ads you started but haven&apos;t posted. We keep each draft for {DRAFT_TTL_DAYS} days after you last saved it.
      </p>
      <DraftsClient initialDrafts={drafts} />
    </div>
  );
}
