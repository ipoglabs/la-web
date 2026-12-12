/**
 * lib/jobs/draft-cleanup.job.ts
 *
 * Runs every day at 02:15 (15 2 * * *).
 *
 * Deletes post drafts whose 30 days are up (PostDraft.expiresAt), together
 * with their photos in R2. /drafts already hides expired drafts, so this job
 * is only about freeing space — it can run late without anyone seeing an
 * expired draft. (A Mongo TTL index isn't used because it would delete the
 * document but leave the photos orphaned in R2.)
 */

import dbConnect from "@/lib/db";
import PostDraft from "@/models/PostDraft";
import { deleteImageVariants } from "@/lib/media/imageVariants";
import type { JobResult } from "@/lib/jobs/_types";

const BATCH = 100;
const MAX_PER_RUN = 1000;

export async function runDraftCleanupJob(): Promise<JobResult> {
  await dbConnect();

  const result: JobResult = {
    alertsProcessed: 0,
    matchesFound: 0,
    emailsSent: 0,
    whatsappSent: 0,
    errors: 0,
    draftsDeleted: 0,
  };

  while ((result.draftsDeleted ?? 0) < MAX_PER_RUN) {
    const expired = await PostDraft.find({ expiresAt: { $lte: new Date() } })
      .select("images")
      .limit(BATCH)
      .lean<{ _id: unknown; images?: string[] }[]>();
    if (!expired.length) break;

    for (const d of expired) {
      try {
        if (d.images?.length) await deleteImageVariants(d.images);
        await PostDraft.deleteOne({ _id: d._id });
        result.draftsDeleted = (result.draftsDeleted ?? 0) + 1;
      } catch (err) {
        result.errors += 1;
        console.error("[draft-cleanup] failed for a draft:", err);
      }
    }
    // Every failure in a batch would otherwise loop forever on the same rows.
    if (result.errors >= BATCH) break;
  }

  return result;
}
