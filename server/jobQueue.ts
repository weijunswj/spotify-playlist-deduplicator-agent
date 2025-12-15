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

  async enqueue(jobId: number, fn: () => Promise<void>) {
    this.queue.push({ jobId, fn });
    const queueSize = this.queue.length;
    console.log(`[JobQueue] Enqueued job ${jobId}, queue size: ${queueSize}`);
    
    // If job is not first in queue, it will wait
    if (queueSize > 1) {
      console.log(`[JobQueue] Job ${jobId} is waiting in queue (position ${queueSize})`);
    }
    
    this.process();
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
    if (this.isProcessing || this.queue.length === 0) {
      return;
    }

    this.isProcessing = true;

    while (this.queue.length > 0) {
      const task = this.queue.shift();
      if (!task) break;

      this.processingJobId = task.jobId;
      try {
        console.log(`[JobQueue] Processing job ${task.jobId}, remaining in queue: ${this.queue.length}`);
        await task.fn();
        console.log(`[JobQueue] Completed job ${task.jobId}`);
      } catch (error) {
        console.error(`[JobQueue] Error processing job ${task.jobId}:`, error);
      } finally {
        this.processingJobId = null;
      }
    }

    this.isProcessing = false;
    console.log('[JobQueue] All jobs processed');
  }
}

export const jobQueue = new JobQueue();
