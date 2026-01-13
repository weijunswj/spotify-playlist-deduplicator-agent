/**
 * Startup cleanup - resumes pending jobs and resets stuck jobs when server starts
 */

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
    
    // Reset stuck jobs (analyzing/creating_playlist) to pending
    // Only reset jobs that haven't been updated in 10+ minutes (truly stuck)
    // This prevents resetting active jobs when server wakes from hibernation
    const { lt } = await import('drizzle-orm');
    const tenMinutesAgo = new Date(Date.now() - 10 * 60 * 1000);
    
    const stuckJobs = await db
      .select()
      .from(jobs)
      .where(
        inArray(jobs.status, ['analyzing', 'creating_playlist'])
      );
    
    // Filter for jobs that haven't been updated in 10+ minutes
    const trulyStuckJobs = stuckJobs.filter(job => {
      const lastUpdate = job.startedAt || job.createdAt;
      return lastUpdate < tenMinutesAgo;
    });
    
    if (trulyStuckJobs.length > 0) {
      console.log(`[Startup] Found ${trulyStuckJobs.length} truly stuck jobs (no activity for 10+ minutes), resetting to pending...`);
      
      for (const job of trulyStuckJobs) {
        await db
          .update(jobs)
          .set({ 
            status: 'pending',
            statusMessage: 'Restarting after interruption...',
            progress: 5
          })
          .where(eq(jobs.id, job.id));
        
        console.log(`[Startup] Reset job ${job.id} (last activity: ${job.startedAt || job.createdAt})`);
      }
    } else if (stuckJobs.length > 0) {
      console.log(`[Startup] Found ${stuckJobs.length} active jobs (analyzing/creating_playlist), leaving them running`);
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
  } catch (error) {
    console.error('[Startup] Error checking for pending jobs:', error);
  }
}
