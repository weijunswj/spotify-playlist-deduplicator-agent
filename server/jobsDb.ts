/**
 * Database helpers for playlist cleaning jobs
 */

import { eq, desc, and, inArray, lt } from "drizzle-orm";
import { getDb } from "./db";
import { jobs, tracks, InsertJob, InsertTrack } from "../drizzle/schema";

/**
 * Create a new job
 */
export async function createJob(data: InsertJob) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  const result = await db.insert(jobs).values(data);
  return result[0].insertId;
}

/**
 * Update job status and results
 */
export async function updateJob(
  jobId: number,
  updates: Partial<InsertJob>
) {
  const db = await getDb();
  if (!db) {
    console.error(`[updateJob] Database not available for job ${jobId}`);
    throw new Error("Database not available");
  }
  
  try {
    // Add 5-second timeout to prevent hanging forever
    const updatePromise = db.update(jobs).set(updates).where(eq(jobs.id, jobId));
    const timeoutPromise = new Promise((_, reject) => 
      setTimeout(() => reject(new Error('Database update timeout after 5s')), 5000)
    );
    
    await Promise.race([updatePromise, timeoutPromise]);
  } catch (error) {
    console.error(`[updateJob] Failed to update job ${jobId}:`, error);
    // Don't throw - allow job to continue even if status update fails
    // This prevents the entire job from hanging due to database issues
  }
}

/**
 * Get job by ID
 */
export async function getJobById(jobId: number) {
  const db = await getDb();
  if (!db) return null;
  
  const result = await db.select().from(jobs).where(eq(jobs.id, jobId)).limit(1);
  return result[0] || null;
}

/**
 * Get user's jobs
 */
export async function getUserJobs(userId: number, limit: number = 20) {
  const db = await getDb();
  if (!db) return [];
  
  return await db
    .select()
    .from(jobs)
    .where(eq(jobs.userId, userId))
    .orderBy(desc(jobs.createdAt))
    .limit(limit);
}

/**
 * Save tracks for a job
 * Deletes existing tracks for the job before inserting to prevent duplicates on retry
 */
export async function saveTracks(jobId: number, trackData: InsertTrack[]) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  if (trackData.length === 0) return;
  
  // Delete existing tracks for this job to prevent duplicates on retry
  console.log(`[saveTracks] Deleting existing tracks for job ${jobId}`);
  await db.delete(tracks).where(eq(tracks.jobId, jobId));
  console.log(`[saveTracks] Inserting ${trackData.length} tracks for job ${jobId}`);
  
  // Insert in batches to avoid query size limits
  const batchSize = 100;
  for (let i = 0; i < trackData.length; i += batchSize) {
    const batch = trackData.slice(i, i + batchSize);
    await db.insert(tracks).values(batch);
  }
}

/**
 * Cleanup stuck jobs older than 5 days
 * Marks jobs in 'analyzing' or 'creating_playlist' status as 'failed' if older than 5 days
 */
export async function cleanupStuckJobs() {
  const db = await getDb();
  if (!db) {
    console.warn('[cleanupStuckJobs] Database not available');
    return 0;
  }
  
  const FIVE_DAYS_MS = 5 * 24 * 60 * 60 * 1000;
  const fiveDaysAgo = new Date(Date.now() - FIVE_DAYS_MS);
  
  try {
    // Find stuck jobs
    const stuckJobs = await db
      .select()
      .from(jobs)
      .where(
        and(
          inArray(jobs.status, ['analyzing', 'creating_playlist', 'adding_to_liked']),
          lt(jobs.createdAt, fiveDaysAgo)
        )
      );
    
    if (stuckJobs.length === 0) {
      console.log('[cleanupStuckJobs] No stuck jobs found');
      return 0;
    }
    
    console.log(`[cleanupStuckJobs] Found ${stuckJobs.length} stuck jobs older than 5 days`);
    
    // Mark them as failed
    for (const job of stuckJobs) {
      await db.update(jobs)
        .set({
          status: 'failed',
          errorMessage: 'Job timed out after 5 days',
          statusMessage: 'Job terminated due to 5-day timeout'
        })
        .where(eq(jobs.id, job.id));
      
      console.log(`[cleanupStuckJobs] Terminated job ${job.id} (created ${job.createdAt})`);
    }
    
    return stuckJobs.length;
  } catch (error) {
    console.error('[cleanupStuckJobs] Error:', error);
    return 0;
  }
}

/**
 * Get tracks for a job (ordered by most recently added first)
 */
export async function getJobTracks(jobId: number) {
  const db = await getDb();
  if (!db) return [];
  
  return await db.select().from(tracks).where(eq(tracks.jobId, jobId)).orderBy(desc(tracks.addedAt));
}


/**
 * Cancel a job (mark as failed with cancellation message)
 */
export async function cancelJob(jobId: number, reason: string = 'Cancelled by user') {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  await db.update(jobs).set({
    status: 'failed',
    errorMessage: reason,
    nextRetryAt: null, // Clear retry schedule to prevent auto-retry
    completedAt: new Date(),
  }).where(eq(jobs.id, jobId));
}

/**
 * Update track reason and removal details (used for marking tracks as skipped)
 */
export async function updateTrackReason(jobId: number, trackId: string, reason: string, removalDetails?: string) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  await db.update(tracks)
    .set({
      reason,
      removalDetails: removalDetails || null,
      kept: 0 // Skipped tracks are not kept
    })
    .where(and(eq(tracks.jobId, jobId), eq(tracks.trackId, trackId)));
}
