/**
 * lib/jobs/_types.ts
 *
 * Shared types for the batch job runner.
 * Re-exports JobName and JobRunStatus from the model to avoid duplication.
 */

export type { JobName, JobRunStatus } from "@/models/JobRun";

/** Returned by every job function — passed to _runner.ts for logging */
export interface JobResult {
  alertsProcessed: number;
  matchesFound: number;
  emailsSent: number;
  whatsappSent: number;
  errors: number;
  /** popular-search job only — raw SearchEvent docs aggregated this run */
  eventsProcessed?: number;
  /** popular-search job only — PopularSearch locationKey docs upserted this run */
  locationsUpdated?: number;
  /** dormant-nudge job only — users evaluated as dormancy candidates this run */
  usersProcessed?: number;
  /** draft-cleanup job only — expired post drafts (and their photos) deleted this run */
  draftsDeleted?: number;
}
