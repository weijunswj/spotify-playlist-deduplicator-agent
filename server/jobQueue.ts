/**
 * Database-backed Job Queue
 * Uses database status and createdAt as source of truth
 * Ensures jobs are processed in order: pending jobs by createdAt ASC
 */

class JobQueue {
  private isProcessing = false;
  private processingJobId: number | null = null;
  private processPromise: Promise<void> | null = null;

  /**
   * Start processing jobs from the database
   * Called when a new job is created or when queue needs to resume
   */
  async startProcessing() {
    console.log('[JobQueue] startProcessing called');
    
    // If already processing, skip
    if (this.isProcessing || this.processPromise) {
      console.log('[JobQueue] Already processing, skipping');
      return;
    }

    console.log('[JobQueue] Starting new process loop');
    this.processPromise = this.processLoop();
    this.processPromise.finally(() => {
      this.processPromise = null;
      console.log('[JobQueue] Process promise cleared');
    });
  }

  /**
   * Main processing loop - pulls jobs from database
   */
  private async processLoop() {
    if (this.isProcessing) {
      console.log('[JobQueue] Process already running, skipping');
      return;
    }

    this.isProcessing = true;
    console.log('[JobQueue] Process loop started');

    try {
      while (true) {
        // Check if there are any active jobs (analyzing, creating_playlist)
        const { getDb } = await import('./db');
        const { jobs } = await import('../drizzle/schema');
        const { inArray } = await import('drizzle-orm');
        
        const db = await getDb();
        if (db) {
          const activeJobs = await db
            .select()
            .from(jobs)
            .where(inArray(jobs.status, ['analyzing', 'creating_playlist', 'adding_to_liked']))
            .limit(1);
          
          if (activeJobs.length > 0) {
            console.log(`[JobQueue] Active job ${activeJobs[0].id} still running (status: ${activeJobs[0].status}), waiting...`);
            break; // Exit loop, will be restarted when job completes
          }
        }
        
        // Check for jobs ready to retry
        const { getJobsReadyForRetry, resetJobForRetry } = await import('./jobRetry');
        const retryJobs = await getJobsReadyForRetry();
        
        if (retryJobs.length > 0) {
          console.log(`[JobQueue] Found ${retryJobs.length} jobs ready for retry`);
          for (const job of retryJobs) {
            await resetJobForRetry(job.id);
          }
        }
        
        // Get next pending job from database (ordered by createdAt ASC)
        const nextJob = await this.getNextPendingJob();
        
        if (!nextJob) {
          console.log('[JobQueue] No more pending jobs, exiting loop');
          break;
        }

        this.processingJobId = nextJob.id;
        console.log(`[JobQueue] Processing job ${nextJob.id} (${nextJob.playlistName})`);

        try {
          // Import job processors dynamically to avoid circular dependency
          const { processJob, processLikedSongsMigrationJob } = await import('./routers');
          const { withDbOperation } = await import('./db');
          
          // Update queue positions for remaining pending jobs (async, don't wait)
          this.updateQueuePositions().catch(err => 
            console.error('[JobQueue] Failed to update queue positions:', err)
          );
          
          // Route to the correct processor based on jobType
          const isLikedMigration = nextJob.jobType === 'liked_songs_migration';

          // Process the job with database operation tracking to prevent pool closure
          await withDbOperation(async () => {
            if (isLikedMigration) {
              await processLikedSongsMigrationJob(nextJob.id, {
                playlistUrl: nextJob.playlistUrl,
              }, nextJob.userId);
            } else {
              await processJob(nextJob.id, {
                playlistUrl: nextJob.playlistUrl,
                removeUnavailable: nextJob.removeUnavailable === 1,
                slowMode: nextJob.slowMode === 1,
                delaySeconds: nextJob.delaySeconds || 1
              }, nextJob.userId);
            }
          });
          
          console.log(`[JobQueue] Completed job ${nextJob.id}`);
        } catch (error) {
          const errorMsg = error instanceof Error ? error.message : String(error);
          console.error(`[JobQueue] Error processing job ${nextJob.id}: ${errorMsg}`);
        } finally {
          this.processingJobId = null;
        }
      }
    } catch (outerError) {
      console.error('[JobQueue] OUTER ERROR in process loop:', outerError);
    } finally {
      this.isProcessing = false;
      console.log('[JobQueue] Process loop finished');
    }
  }

  /**
   * Get the next pending job from database (ordered by createdAt)
   */
  private async getNextPendingJob() {
    const { getDb } = await import('./db');
    const { jobs } = await import('../drizzle/schema');
    const { eq, asc } = await import('drizzle-orm');

    const db = await getDb();
    if (!db) {
      console.warn('[JobQueue] Database not available');
      return null;
    }

    // Get oldest pending job
    const pendingJobs = await db
      .select()
      .from(jobs)
      .where(eq(jobs.status, 'pending'))
      .orderBy(asc(jobs.createdAt))
      .limit(1);

    return pendingJobs.length > 0 ? pendingJobs[0] : null;
  }

  /**
   * Get queue status for a specific job
   */
  async getQueueStatus(jobId: number): Promise<{ isProcessing: boolean; queuePosition: number }> {
    if (this.processingJobId === jobId) {
      return { isProcessing: true, queuePosition: 0 };
    }

    const { getDb } = await import('./db');
    const { jobs } = await import('../drizzle/schema');
    const { eq, and, lt, or, inArray } = await import('drizzle-orm');

    const db = await getDb();
    if (!db) {
      return { isProcessing: false, queuePosition: -1 };
    }

    // Check if job is pending
    const job = await db
      .select()
      .from(jobs)
      .where(eq(jobs.id, jobId))
      .limit(1);

    if (job.length === 0 || job[0].status !== 'pending') {
      return { isProcessing: false, queuePosition: -1 };
    }
    
    // Check if there are any active jobs (analyzing, creating_playlist)
    const activeJobs = await db
      .select()
      .from(jobs)
      .where(inArray(jobs.status, ['analyzing', 'creating_playlist', 'adding_to_liked']))
      .limit(1);
    
    // If there's an active job, this job is waiting
    const hasActiveJob = activeJobs.length > 0;

    // Count how many pending jobs are ahead of this one (by createdAt)
    const jobCreatedAt = job[0].createdAt;
    const jobsAhead = await db
      .select()
      .from(jobs)
      .where(
        and(
          eq(jobs.status, 'pending'),
          lt(jobs.createdAt, jobCreatedAt)
        )
      );

    // If there's an active job, add 1 to position (active job is ahead)
    const position = jobsAhead.length + 1 + (hasActiveJob ? 1 : 0);
    return { isProcessing: false, queuePosition: position };
  }

  /**
   * Update statusMessage for all pending jobs to show their current queue position
   */
  private async updateQueuePositions() {
    const { getDb } = await import('./db');
    const { jobs } = await import('../drizzle/schema');
    const { eq, asc } = await import('drizzle-orm');

    const db = await getDb();
    if (!db) {
      console.warn('[JobQueue] Database not available for updating queue positions');
      return;
    }

    // Get all pending jobs ordered by createdAt
    const pendingJobs = await db
      .select()
      .from(jobs)
      .where(eq(jobs.status, 'pending'))
      .orderBy(asc(jobs.createdAt));

    // Update each job's statusMessage with its current position
    for (let i = 0; i < pendingJobs.length; i++) {
      const job = pendingJobs[i];
      const position = i + 1;
      const message = position === 1 
        ? 'Next in queue...'
        : `Waiting in queue... (position ${position})`;
      
      await db
        .update(jobs)
        .set({ statusMessage: message })
        .where(eq(jobs.id, job.id));
    }

    console.log(`[JobQueue] Updated queue positions for ${pendingJobs.length} pending jobs`);
  }
}

export const jobQueue = new JobQueue();
