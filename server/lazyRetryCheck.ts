/**
 * Lazy retry checker - checks for overdue retry jobs on first request after hibernation
 * This ensures retry jobs resume even when sandbox hibernates and setInterval pauses
 */

let lastCheckTime = Date.now();
let isChecking = false;

/**
 * Check for overdue retry jobs if enough time has passed since last check
 * Call this from tRPC middleware on every request
 */
export async function lazyCheckRetryJobs(): Promise<void> {
  const now = Date.now();
  const timeSinceLastCheck = now - lastCheckTime;
  
  // Only check if:
  // 1. More than 5 minutes have passed since last check (avoid spam)
  // 2. Not already checking (avoid concurrent checks)
  if (timeSinceLastCheck < 5 * 60 * 1000 || isChecking) {
    return;
  }
  
  isChecking = true;
  lastCheckTime = now;
  
  try {
    console.log('[Lazy Retry Check] Checking for overdue retry jobs...');
    
    const { getJobsReadyForRetry, resetJobForRetry } = await import('./jobRetry');
    const retryJobs = await getJobsReadyForRetry();
    
    if (retryJobs.length > 0) {
      console.log(`[Lazy Retry Check] Found ${retryJobs.length} jobs ready for retry`);
      for (const job of retryJobs) {
        console.log(`[Lazy Retry Check] Resetting job ${job.id} for retry (nextRetryAt: ${job.nextRetryAt})`);
        await resetJobForRetry(job.id);
      }
      
      // Start queue processing
      const { jobQueue } = await import('./jobQueue');
      await jobQueue.startProcessing();
      console.log('[Lazy Retry Check] Queue processing started for retry jobs');
    } else {
      console.log('[Lazy Retry Check] No overdue retry jobs found');
    }
  } catch (error) {
    console.error('[Lazy Retry Check] Error checking for retry jobs:', error);
  } finally {
    isChecking = false;
  }
}
