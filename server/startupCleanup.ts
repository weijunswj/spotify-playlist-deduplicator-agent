/**
 * Startup cleanup - marks incomplete jobs as failed when server restarts
 * and re-enqueues pending jobs so they resume processing
 */

export async function cleanupIncompleteJobs() {
  const { getDb } = await import('./db');
  const { jobs } = await import('../drizzle/schema');
  const { eq, or } = await import('drizzle-orm');
  
  const db = await getDb();
  if (!db) {
    console.warn('[Startup] Cannot cleanup incomplete jobs: database not available');
    return;
  }
  
  try {
    // Find jobs that were in progress when server stopped
    const incompleteJobs = await db
      .select()
      .from(jobs)
      .where(
        or(
          eq(jobs.status, 'analyzing'),
          eq(jobs.status, 'creating_playlist')
        )
      );
    
    if (incompleteJobs.length === 0) {
      console.log('[Startup] No incomplete jobs to cleanup');
    } else {
      console.log(`[Startup] Found ${incompleteJobs.length} incomplete jobs, marking as failed`);
      
      // Mark them as failed
      for (const job of incompleteJobs) {
        await db
          .update(jobs)
          .set({
            status: 'failed',
            errorMessage: 'Job interrupted by server restart',
            statusMessage: 'Job was interrupted when server restarted'
          })
          .where(eq(jobs.id, job.id));
        
        console.log(`[Startup] Marked job ${job.id} (${job.playlistName}) as failed`);
      }
    }
    
    // Find pending jobs and re-enqueue them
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
    
    console.log('[Startup] Cleanup complete');
  } catch (error) {
    console.error('[Startup] Error cleaning up incomplete jobs:', error);
  }
}
