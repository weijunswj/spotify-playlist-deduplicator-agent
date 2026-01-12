/**
 * Job Retry Mechanism with Exponential Backoff
 * 
 * Retry delays:
 * - Attempt 1: 1 minute
 * - Attempt 2: 5 minutes
 * - Attempt 3: 15 minutes
 * - After 3 attempts: Mark as permanently failed
 */

import { Job } from '../drizzle/schema';

// Retry delays in milliseconds for each attempt
const RETRY_DELAYS = [
  60 * 1000,      // 1 minute
  5 * 60 * 1000,  // 5 minutes
  15 * 60 * 1000, // 15 minutes
];

/**
 * Calculate next retry time based on current retry count
 */
export function calculateNextRetryTime(retryCount: number): Date | null {
  if (retryCount >= RETRY_DELAYS.length) {
    return null; // No more retries
  }
  
  const delay = RETRY_DELAYS[retryCount];
  return new Date(Date.now() + delay);
}

/**
 * Check if job should be retried
 */
export function shouldRetryJob(job: Job): boolean {
  // Don't retry if already at max retries
  if (job.retryCount >= job.maxRetries) {
    return false;
  }
  
  // Don't retry if status is not failed
  if (job.status !== 'failed') {
    return false;
  }
  
  // Don't retry if nextRetryAt is not set or is in the future
  if (!job.nextRetryAt || job.nextRetryAt.getTime() > Date.now()) {
    return false;
  }
  
  return true;
}

/**
 * Get human-readable retry status message
 */
export function getRetryStatusMessage(job: Job): string | null {
  if (job.status !== 'failed') {
    return null;
  }
  
  if (!job.nextRetryAt) {
    if (job.retryCount >= job.maxRetries) {
      return `Failed after ${job.retryCount} retry attempts`;
    }
    return 'Failed - No retry scheduled';
  }
  
  const now = Date.now();
  const retryTime = job.nextRetryAt.getTime();
  
  if (retryTime <= now) {
    return 'Retry pending...';
  }
  
  const secondsUntilRetry = Math.ceil((retryTime - now) / 1000);
  const minutesUntilRetry = Math.ceil(secondsUntilRetry / 60);
  
  if (minutesUntilRetry < 1) {
    return `Retrying in ${secondsUntilRetry}s (attempt ${job.retryCount + 1}/${job.maxRetries})`;
  }
  
  return `Retrying in ${minutesUntilRetry}m (attempt ${job.retryCount + 1}/${job.maxRetries})`;
}

/**
 * Prepare job for retry
 */
export async function scheduleJobRetry(jobId: number, errorMessage: string): Promise<void> {
  const { getDb } = await import('./db');
  const { jobs } = await import('../drizzle/schema');
  const { eq } = await import('drizzle-orm');
  
  const db = await getDb();
  if (!db) {
    console.error('[scheduleJobRetry] Database not available');
    return;
  }
  
  try {
    // Get current job
    const result = await db.select().from(jobs).where(eq(jobs.id, jobId)).limit(1);
    const job = result[0];
    
    if (!job) {
      console.error(`[scheduleJobRetry] Job ${jobId} not found`);
      return;
    }
    
    const newRetryCount = job.retryCount + 1;
    const nextRetryAt = calculateNextRetryTime(newRetryCount);
    
    if (!nextRetryAt) {
      console.log(`[scheduleJobRetry] Job ${jobId} has reached max retries (${job.maxRetries})`);
      await db.update(jobs)
        .set({
          status: 'failed',
          lastError: errorMessage,
          completedAt: new Date(),
        })
        .where(eq(jobs.id, jobId));
      return;
    }
    
    console.log(`[scheduleJobRetry] Scheduling retry ${newRetryCount}/${job.maxRetries} for job ${jobId} at ${nextRetryAt.toISOString()}`);
    
    await db.update(jobs)
      .set({
        status: 'failed',
        retryCount: newRetryCount,
        nextRetryAt,
        lastError: errorMessage,
        statusMessage: `Failed - Retry ${newRetryCount}/${job.maxRetries} scheduled`,
      })
      .where(eq(jobs.id, jobId));
      
  } catch (error) {
    console.error(`[scheduleJobRetry] Error scheduling retry for job ${jobId}:`, error);
  }
}

/**
 * Reset job to pending status for retry
 */
export async function resetJobForRetry(jobId: number): Promise<void> {
  const { getDb } = await import('./db');
  const { jobs } = await import('../drizzle/schema');
  const { eq } = await import('drizzle-orm');
  
  const db = await getDb();
  if (!db) {
    console.error('[resetJobForRetry] Database not available');
    return;
  }
  
  try {
    console.log(`[resetJobForRetry] Resetting job ${jobId} to pending for retry`);
    
    await db.update(jobs)
      .set({
        status: 'pending',
        nextRetryAt: null,
        statusMessage: 'Retrying...',
        // Keep retryCount, lastError for tracking
        // Reset progress tracking
        currentTrackCount: 0,
        progress: 0,
        startedAt: null,
        completedAt: null,
      })
      .where(eq(jobs.id, jobId));
      
  } catch (error) {
    console.error(`[resetJobForRetry] Error resetting job ${jobId}:`, error);
  }
}

/**
 * Get all jobs that are ready for retry
 */
export async function getJobsReadyForRetry(): Promise<Job[]> {
  const { getDb } = await import('./db');
  const { jobs } = await import('../drizzle/schema');
  const { and, eq, lte } = await import('drizzle-orm');
  
  const db = await getDb();
  if (!db) {
    return [];
  }
  
  try {
    const now = new Date();
    const result = await db
      .select()
      .from(jobs)
      .where(
        and(
          eq(jobs.status, 'failed'),
          lte(jobs.nextRetryAt, now)
        )
      );
    
    return result.filter(job => job.nextRetryAt !== null);
  } catch (error) {
    console.error('[getJobsReadyForRetry] Error fetching retry jobs:', error);
    return [];
  }
}
