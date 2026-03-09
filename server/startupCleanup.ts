/**
 * Startup cleanup - resumes pending jobs and resets stuck jobs when server starts
 */

let retryPollingInterval: NodeJS.Timeout | null = null;
let dbKeepAliveInterval: NodeJS.Timeout | null = null;

/**
 * Keep the TiDB connection warm by pinging every 30s.
 * Without this, idle connections go cold and each DB write pays a reconnect penalty
 * (~200-500ms), which multiplies across thousands of tracks when the browser is closed.
 */
function startDbKeepAlive() {
  if (dbKeepAliveInterval) return;

  const KEEP_ALIVE_INTERVAL_MS = 30 * 1000; // 30 seconds

  dbKeepAliveInterval = setInterval(async () => {
    try {
      const { getDb } = await import('./db');
      const db = await getDb();
      if (db) {
        // Lightweight ping — just enough to keep the TCP connection alive
        await (db as any).execute('SELECT 1');
      }
    } catch {
      // Silently ignore — the pool will reconnect on next real query
    }
  }, KEEP_ALIVE_INTERVAL_MS);

  console.log('[DB KeepAlive] Started 30s ping to keep TiDB connection warm');
}

/**
 * Start hourly polling to check for overdue retry jobs
 */
function startRetryPolling() {
  if (retryPollingInterval) {
    console.log('[Retry Polling] Already running');
    return;
  }
  
  const POLLING_INTERVAL_MS = 60 * 60 * 1000; // 1 hour
  
  retryPollingInterval = setInterval(async () => {
    try {
      console.log('[Retry Polling] Checking for overdue retry jobs...');
      
      const { getJobsReadyForRetry, resetJobForRetry } = await import('./jobRetry');
      const retryJobs = await getJobsReadyForRetry();
      
      if (retryJobs.length > 0) {
        console.log(`[Retry Polling] Found ${retryJobs.length} jobs ready for retry`);
        for (const job of retryJobs) {
          console.log(`[Retry Polling] Resetting job ${job.id} for retry (nextRetryAt: ${job.nextRetryAt})`);
          await resetJobForRetry(job.id);
        }
        
        // Start queue processing
        const { jobQueue } = await import('./jobQueue');
        await jobQueue.startProcessing();
        console.log('[Retry Polling] Queue processing started for retry jobs');
      } else {
        console.log('[Retry Polling] No overdue retry jobs found');
      }
    } catch (error) {
      console.error('[Retry Polling] Error checking for retry jobs:', error);
    }
  }, POLLING_INTERVAL_MS);
  
  console.log(`[Retry Polling] Started hourly polling (every ${POLLING_INTERVAL_MS / 1000 / 60} minutes)`);
}

export async function cleanupIncompleteJobs() {
  const { getDb } = await import('./db');
  const { jobs } = await import('../drizzle/schema');
  const { eq, inArray } = await import('drizzle-orm');
  
  const db = await getDb();
  if (!db) {
    console.warn('[Startup] Cannot check for incomplete jobs: database not available');
    return;
  }
  
  try {
    console.log('[Startup] Checking for incomplete jobs...');
    
    // Check for failed jobs with past nextRetryAt (overdue retries)
    const { getJobsReadyForRetry, resetJobForRetry } = await import('./jobRetry');
    const retryJobs = await getJobsReadyForRetry();
    
    if (retryJobs.length > 0) {
      console.log(`[Startup] Found ${retryJobs.length} jobs ready for retry`);
      for (const job of retryJobs) {
        console.log(`[Startup] Resetting job ${job.id} for retry (nextRetryAt: ${job.nextRetryAt})`);
        await resetJobForRetry(job.id);
      }
    }
    
    // Check for active jobs (analyzing/creating_playlist)
    // These jobs will resume automatically when queue processing starts
    // No reset needed - jobs use resume mechanism with checkpoints
    const activeJobs = await db
      .select()
      .from(jobs)
      .where(
        inArray(jobs.status, ['analyzing', 'creating_playlist', 'adding_to_liked'])
      );
    
    // Reset active jobs (analyzing/creating_playlist/adding_to_liked) to pending
    // When server hibernates, the in-memory process dies but DB status stays active
    // Reset to pending so they can be properly resumed
    if (activeJobs.length > 0) {
      console.log(`[Startup] Found ${activeJobs.length} active jobs (analyzing/creating_playlist/adding_to_liked)`);
      console.log(`[Startup] Resetting to pending for proper resume...`);
      
      for (const job of activeJobs) {
        await db
          .update(jobs)
          .set({ 
            status: 'pending',
            statusMessage: 'Resuming after server restart...'
          })
          .where(eq(jobs.id, job.id));
        
        console.log(`[Startup] Reset job ${job.id} to pending for resume`);
      }
    }
    
    // Find all pending jobs (including newly reset ones)
    const pendingJobs = await db
      .select()
      .from(jobs)
      .where(eq(jobs.status, 'pending'));
    
    if (pendingJobs.length > 0) {
      console.log(`[Startup] Found ${pendingJobs.length} pending jobs, starting queue processing...`);
      
      // Initialize queue positions for all pending jobs
      const { asc } = await import('drizzle-orm');
      const sortedPendingJobs = await db
        .select()
        .from(jobs)
        .where(eq(jobs.status, 'pending'))
        .orderBy(asc(jobs.createdAt));
      
      for (let i = 0; i < sortedPendingJobs.length; i++) {
        const job = sortedPendingJobs[i];
        const position = i + 1;
        const message = position === 1 
          ? 'Next in queue...'
          : `Waiting in queue... (position ${position})`;
        
        await db
          .update(jobs)
          .set({ statusMessage: message })
          .where(eq(jobs.id, job.id));
      }
      
      console.log(`[Startup] Initialized queue positions for ${sortedPendingJobs.length} pending jobs`);
      
      // Import jobQueue and start processing
      const { jobQueue } = await import('./jobQueue');
      
      try {
        await jobQueue.startProcessing();
        console.log('[Startup] Queue processing started for pending jobs');
      } catch (error) {
        console.error('[Startup] Error starting queue processing:', error);
      }
    } else {
      console.log('[Startup] No pending jobs to process');
    }
    
    console.log('[Startup] Startup check complete');
    
    // Start hourly polling to check for overdue retry jobs
    startRetryPolling();
    // Keep TiDB connection warm so DB writes don't pay reconnect penalty
    startDbKeepAlive();
  } catch (error) {
    console.error('[Startup] Error checking for pending jobs:', error);
  }
}
