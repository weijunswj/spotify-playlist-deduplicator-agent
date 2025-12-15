import { describe, it, expect, beforeEach, vi } from "vitest";

/**
 * Mock implementation of JobQueue for testing
 */
class MockJobQueue {
  private queue: Array<{ jobId: number; fn: () => Promise<void> }> = [];
  private isProcessing = false;
  private processingJobId: number | null = null;

  async enqueue(jobId: number, fn: () => Promise<void>) {
    this.queue.push({ jobId, fn });
    const queueSize = this.queue.length;
    
    if (queueSize > 1) {
      console.log(`[JobQueue] Job ${jobId} is waiting in queue (position ${queueSize})`);
    }
    
    this.process();
  }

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
        await task.fn();
      } catch (error) {
        console.error(`[JobQueue] Error processing job ${task.jobId}:`, error);
      } finally {
        this.processingJobId = null;
      }
    }

    this.isProcessing = false;
  }
}

describe("JobQueue", () => {
  let queue: MockJobQueue;

  beforeEach(() => {
    queue = new MockJobQueue();
  });

  it("should track queue position for waiting jobs", async () => {
    const job1Fn = vi.fn(async () => {
      await new Promise(resolve => setTimeout(resolve, 50));
    });
    const job2Fn = vi.fn(async () => {});
    const job3Fn = vi.fn(async () => {});

    // Enqueue three jobs
    await queue.enqueue(1, job1Fn);
    await queue.enqueue(2, job2Fn);
    await queue.enqueue(3, job3Fn);

    // Job 1 should be processing
    const status1 = queue.getQueueStatus(1);
    expect(status1.isProcessing).toBe(true);
    expect(status1.queuePosition).toBe(0);

    // Job 2 should be in queue at position 1 (first waiting)
    const status2 = queue.getQueueStatus(2);
    expect(status2.isProcessing).toBe(false);
    expect(status2.queuePosition).toBe(1);

    // Job 3 should be in queue at position 2 (second waiting)
    const status3 = queue.getQueueStatus(3);
    expect(status3.isProcessing).toBe(false);
    expect(status3.queuePosition).toBe(2);
  });

  it("should return -1 for jobs not in queue", () => {
    const status = queue.getQueueStatus(999);
    expect(status.isProcessing).toBe(false);
    expect(status.queuePosition).toBe(-1);
  });

  it("should process jobs sequentially", async () => {
    const executionOrder: number[] = [];
    
    const job1 = vi.fn(async () => {
      executionOrder.push(1);
      await new Promise(resolve => setTimeout(resolve, 10));
    });
    
    const job2 = vi.fn(async () => {
      executionOrder.push(2);
    });
    
    const job3 = vi.fn(async () => {
      executionOrder.push(3);
    });

    await queue.enqueue(1, job1);
    await queue.enqueue(2, job2);
    await queue.enqueue(3, job3);

    // Wait for all jobs to complete
    await new Promise(resolve => setTimeout(resolve, 100));

    expect(executionOrder).toEqual([1, 2, 3]);
    expect(job1).toHaveBeenCalled();
    expect(job2).toHaveBeenCalled();
    expect(job3).toHaveBeenCalled();
  });
});

describe("Queue Status Messages", () => {
  it("should detect 'Waiting in queue' message", () => {
    const message = "Waiting in queue... (position 2)";
    const isWaiting = message.toLowerCase().includes("waiting in queue");
    expect(isWaiting).toBe(true);
  });

  it("should detect rate limit countdown in status message", () => {
    const messages = [
      "Rate limit reached, retrying in 2m 15s...",
      "Retrying in 1m 30s (attempt 3/5)...",
      "Pausing for 30s due to rate limit",
    ];

    messages.forEach(message => {
      // Use proper regex without double escaping in test
      const countdownMatch = message.match(/(\d+)\s*m(?:\s*(\d+)\s*s)?|(\d+)\s*s/);
      expect(countdownMatch).not.toBeNull();
    });
  });

  it("should extract countdown time from status message", () => {
    const testCases = [
      { message: "Rate limit reached, retrying in 2m 15s...", expected: "2m 15s" },
      { message: "Pausing for 30s due to rate limit", expected: "30s" },
      { message: "Retrying in 1m 0s (attempt 2/5)...", expected: "1m 0s" },
    ];

    testCases.forEach(({ message, expected }) => {
      const countdownMatch = message.match(/(\d+)\s*m(?:\s*(\d+)\s*s)?|(\d+)\s*s/);
      if (countdownMatch) {
        let countdown = "";
        if (countdownMatch[1]) {
          const mins = parseInt(countdownMatch[1]);
          const secs = countdownMatch[2] ? parseInt(countdownMatch[2]) : 0;
          countdown = `${mins}m ${secs}s`;
        } else if (countdownMatch[3]) {
          countdown = `${countdownMatch[3]}s`;
        }
        expect(countdown).toBe(expected);
      }
    });
  });
});
