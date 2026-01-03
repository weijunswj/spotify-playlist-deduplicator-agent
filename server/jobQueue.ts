/**
 * Job Queue - Ensures jobs are processed one at a time to prevent race conditions
 * and rate limit conflicts
 */

type JobTask = {
  jobId: number;
  fn: () => Promise<void>;
};

class JobQueue {
  private queue: JobTask[] = [];
  private isProcessing = false;
  private processingJobId: number | null = null;
  private processPromise: Promise<void> | null = null;

  async enqueue(jobId: number, fn: () => Promise<void>) {
    this.queue.push({ jobId, fn });
    const queueSize = this.queue.length;
    console.log(`[JobQueue] Enqueued job ${jobId}, queue size: ${queueSize}`);
    
    // If job is not first in queue, it will wait
    if (queueSize > 1) {
      console.log(`[JobQueue] Job ${jobId} is waiting in queue (position ${queueSize})`);
    }
    
    // Start processing if not already running
    // Wait for any existing process to complete before starting a new one
    if (!this.isProcessing) {
      this.processPromise = this.process();
    }
  }

  /**
   * Get the current queue status for a job
   */
  getQueueStatus(jobId: number): { isProcessing: boolean; queuePosition: number } {
    if (this.processingJobId === jobId) {
      return { isProcessing: true, queuePosition: 0 };
    }
    
    const position = this.queue.findIndex(task => task.jobId === jobId);
    return { isProcessing: false, queuePosition: position >= 0 ? position + 1 : -1 };
  }

  private async process() {
    // Prevent concurrent processing
    if (this.isProcessing) {
      console.log('[JobQueue] Process already running, skipping');
      return;
    }

    this.isProcessing = true;
    console.log('[JobQueue] Starting process loop');

    try {
      while (this.queue.length > 0) {
        const task = this.queue.shift();
        if (!task) {
          console.log('[JobQueue] Task is null, breaking');
          break;
        }

        this.processingJobId = task.jobId;
        console.log(`[JobQueue] Processing job ${task.jobId}, remaining in queue: ${this.queue.length}`);
        
        try {
          await task.fn();
          console.log(`[JobQueue] Completed job ${task.jobId}`);
        } catch (error) {
          console.error(`[JobQueue] Error processing job ${task.jobId}:`, error);
        } finally {
          this.processingJobId = null;
        }
      }
    } finally {
      this.isProcessing = false;
      console.log('[JobQueue] Process loop finished, isProcessing = false');
    }
  }
}

export const jobQueue = new JobQueue();
