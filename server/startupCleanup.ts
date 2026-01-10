/**
 * Startup cleanup - resumes pending jobs when server starts
 * Does NOT mark running jobs as failed (they will continue or timeout naturally)
 */

export async function cleanupIncompleteJobs() {
  const { getDb } = await import('./db');
  const { jobs } = await import('../drizzle/schema');
  const { eq } = await import('drizzle-orm');
  
  const db = await getDb();
  if (!db) {
    console.warn('[Startup] Cannot check for pending jobs: database not available');
    return;
  }
  
  try {
    console.log('[Startup] Checking for pending jobs...');
    
    // Find pending jobs and start queue processing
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
  } catch (error) {
    console.error('[Startup] Error checking for pending jobs:', error);
  }
}
