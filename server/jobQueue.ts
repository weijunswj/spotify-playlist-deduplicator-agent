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

  async enqueue(jobId: number, fn: () => Promise<void>) {
    this.queue.push({ jobId, fn });
    console.log(`[JobQueue] Enqueued job ${jobId}, queue size: ${this.queue.length}`);
    this.process();
  }

  private async process() {
    if (this.isProcessing || this.queue.length === 0) {
      return;
    }

    this.isProcessing = true;

    while (this.queue.length > 0) {
      const task = this.queue.shift();
      if (!task) break;

      try {
        console.log(`[JobQueue] Processing job ${task.jobId}, remaining: ${this.queue.length}`);
        await task.fn();
        console.log(`[JobQueue] Completed job ${task.jobId}`);
      } catch (error) {
        console.error(`[JobQueue] Error processing job ${task.jobId}:`, error);
      }
    }

    this.isProcessing = false;
    console.log('[JobQueue] All jobs processed');
  }
}

export const jobQueue = new JobQueue();
