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
