/**
 * Job Retry Mechanism with 5-Day Timeout
 * 
 * Jobs will retry indefinitely with exponential backoff until:
 * - 5 days have passed since job creation (permanent failure)
 * - User cancels the job
 * 
 * Retry delays (exponential backoff):
 * - Attempt 1: 1 minute
 * - Attempt 2: 5 minutes
 * - Attempt 3: 15 minutes
 * - Attempt 4+: 30 minutes (capped)
 * 
 * Note: Rate limit errors are handled inside the track addition loop
 * with infinite retry and Retry-After header support. This job-level
 * retry is only for catastrophic failures (server crash, DB down, etc.)
 */

import { Job } from '../drizzle/schema';

// Maximum age for a job before permanent failure (5 days in milliseconds)
const MAX_JOB_AGE_MS = 5 * 24 * 60 * 60 * 1000; // 5 days

// Retry delays in milliseconds for each attempt (capped at 30 minutes)
const RETRY_DELAYS = [
  60 * 1000,        // 1 minute
  5 * 60 * 1000,    // 5 minutes
  15 * 60 * 1000,   // 15 minutes
  30 * 60 * 1000,   // 30 minutes (capped)
];

/**
 * Calculate next retry time based on current retry count
 * Returns null if job has exceeded 5-day timeout
 */
export function calculateNextRetryTime(retryCount: number, jobCreatedAt: Date): Date | null {
  const jobAge = Date.now() - jobCreatedAt.getTime();
  
  // Check if job has exceeded 5-day timeout
  if (jobAge >= MAX_JOB_AGE_MS) {
    console.log(`[calculateNextRetryTime] Job exceeded 5-day timeout (age: ${Math.floor(jobAge / (24 * 60 * 60 * 1000))} days)`);
    return null;
  }
  
  // Use exponential backoff, capped at 30 minutes
  const delayIndex = Math.min(retryCount, RETRY_DELAYS.length - 1);
  const delay = RETRY_DELAYS[delayIndex];
  const nextRetryTime = new Date(Date.now() + delay);
  
  // Check if next retry would exceed 5-day timeout
  const nextRetryAge = nextRetryTime.getTime() - jobCreatedAt.getTime();
  if (nextRetryAge >= MAX_JOB_AGE_MS) {
    console.log(`[calculateNextRetryTime] Next retry would exceed 5-day timeout`);
    return null;
  }
  
  return nextRetryTime;
}

/**
 * Check if job should be retried
 */
export function shouldRetryJob(job: Job): boolean {
  // Don't retry if status is not failed
  if (job.status !== 'failed') {
    return false;
  }
  
  // Don't retry if nextRetryAt is not set or is in the future
  if (!job.nextRetryAt || job.nextRetryAt.getTime() > Date.now()) {
    return false;
  }
  
  // Check if job has exceeded 5-day timeout
  const jobAge = Date.now() - job.createdAt.getTime();
  if (jobAge >= MAX_JOB_AGE_MS) {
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
  
  // Check if job has exceeded 5-day timeout
  const jobAge = Date.now() - job.createdAt.getTime();
  const daysOld = Math.floor(jobAge / (24 * 60 * 60 * 1000));
  
  if (jobAge >= MAX_JOB_AGE_MS) {
    return `Failed after ${daysOld} days (timeout)`;
  }
  
  if (!job.nextRetryAt) {
    return 'Failed - No retry scheduled';
  }
  
  const now = Date.now();
  const retryTime = job.nextRetryAt.getTime();
  
  if (retryTime <= now) {
    return 'Retry pending...';
  }
  
  const msUntilRetry = retryTime - now;
  const secondsUntilRetry = Math.ceil(msUntilRetry / 1000);
  const minutesUntilRetry = Math.ceil(secondsUntilRetry / 60);
  const hoursUntilRetry = Math.floor(minutesUntilRetry / 60);
  
  // Show hours for long delays (24-hour rate limits)
  if (hoursUntilRetry >= 1) {
    const remainingMinutes = minutesUntilRetry % 60;
    if (remainingMinutes > 0) {
      return `Will auto-retry in ${hoursUntilRetry}h ${remainingMinutes}m`;
    }
    return `Will auto-retry in ${hoursUntilRetry}h`;
  }
  
  if (minutesUntilRetry < 1) {
    return `Retrying in ${secondsUntilRetry}s (attempt ${job.retryCount + 1})`;
  }
  
  return `Retrying in ${minutesUntilRetry}m (attempt ${job.retryCount + 1})`;
}

/**
 * Prepare job for retry
 * @param customDelayMs - Optional custom delay in milliseconds (for 24-hour rate limits)
 */
export async function scheduleJobRetry(jobId: number, errorMessage: string, customDelayMs?: number): Promise<void> {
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
    
    // Use custom delay if provided (for 24-hour rate limits), otherwise use exponential backoff
    let nextRetryAt: Date | null;
    if (customDelayMs) {
      nextRetryAt = new Date(Date.now() + customDelayMs);
      console.log(`[scheduleJobRetry] Using custom delay: ${customDelayMs}ms (${Math.floor(customDelayMs / 1000 / 60 / 60)}h)`);
    } else {
      nextRetryAt = calculateNextRetryTime(newRetryCount, job.createdAt);
    }
    
    if (!nextRetryAt) {
      const jobAge = Date.now() - job.createdAt.getTime();
      const daysOld = Math.floor(jobAge / (24 * 60 * 60 * 1000));
      console.log(`[scheduleJobRetry] Job ${jobId} has exceeded 5-day timeout (${daysOld} days old)`);
      
      await db.update(jobs)
        .set({
          status: 'failed',
          lastError: `${errorMessage} (exceeded 5-day timeout)`,
          completedAt: new Date(),
          statusMessage: `Failed after ${daysOld} days`,
        })
        .where(eq(jobs.id, jobId));
      return;
    }
    
    console.log(`[scheduleJobRetry] Scheduling retry ${newRetryCount} for job ${jobId} at ${nextRetryAt.toISOString()}`);
    
    await db.update(jobs)
      .set({
        status: 'failed',
        retryCount: newRetryCount,
        nextRetryAt,
        lastError: errorMessage,
        statusMessage: `Failed - Retry ${newRetryCount} scheduled`,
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
    
    // Filter out jobs that have exceeded 5-day timeout
    return result.filter(job => {
      if (!job.nextRetryAt) return false;
      
      const jobAge = Date.now() - job.createdAt.getTime();
      return jobAge < MAX_JOB_AGE_MS;
    });
  } catch (error) {
    console.error('[getJobsReadyForRetry] Error fetching retry jobs:', error);
    return [];
  }
}
