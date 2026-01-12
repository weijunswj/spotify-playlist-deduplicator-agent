import { getJobById } from './jobsDb';
import { logError } from './errorLogsDb';

/**
 * Watchdog system to detect jobs that haven't made progress in 5 minutes
 * Logs detailed diagnostics to help identify the root cause
 */

const STUCK_THRESHOLD_MS = 5 * 60 * 1000; // 5 minutes
const CHECK_INTERVAL_MS = 60 * 1000; // Check every minute

interface JobProgress {
  jobId: number;
  lastTrackCount: number;
  lastCheckTime: number;
  stuckCount: number;
}

const progressTracker = new Map<number, JobProgress>();

/**
 * Start monitoring a job for stuck detection
 */
export function startWatchdog(jobId: number) {
  progressTracker.set(jobId, {
    jobId,
    lastTrackCount: 0,
    lastCheckTime: Date.now(),
    stuckCount: 0,
  });
  console.log(`[Watchdog] Started monitoring job ${jobId}`);
}

/**
 * Stop monitoring a job (called when job completes or fails)
 */
export function stopWatchdog(jobId: number) {
  progressTracker.delete(jobId);
  console.log(`[Watchdog] Stopped monitoring job ${jobId}`);
}

/**
 * Update progress for a job (called on each track addition)
 */
export function updateProgress(jobId: number, trackCount: number) {
  const tracker = progressTracker.get(jobId);
  if (tracker) {
    tracker.lastTrackCount = trackCount;
    tracker.lastCheckTime = Date.now();
    tracker.stuckCount = 0; // Reset stuck counter when progress is made
  }
}

/**
 * Check all monitored jobs for stuck status
 * Called periodically by the watchdog timer
 */
async function checkStuckJobs() {
  const now = Date.now();
  
  for (const entry of Array.from(progressTracker.entries())) {
    const [jobId, tracker] = entry;
    const timeSinceLastProgress = now - tracker.lastCheckTime;
    
    if (timeSinceLastProgress > STUCK_THRESHOLD_MS) {
      tracker.stuckCount++;
      
      // Log detailed diagnostics
      console.error(`[Watchdog] Job ${jobId} appears stuck!`);
      console.error(`[Watchdog] - Last track count: ${tracker.lastTrackCount}`);
      console.error(`[Watchdog] - Time since last progress: ${Math.floor(timeSinceLastProgress / 1000)}s`);
      console.error(`[Watchdog] - Stuck count: ${tracker.stuckCount}`);
      
      // Fetch current job state from database
      try {
        const job = await getJobById(jobId);
        if (job) {
          console.error(`[Watchdog] - Current status: ${job.status}`);
          console.error(`[Watchdog] - Current progress: ${job.progress}%`);
          console.error(`[Watchdog] - Current track count: ${job.currentTrackCount}/${job.totalTrackCount}`);
          console.error(`[Watchdog] - Status message: ${job.statusMessage}`);
          console.error(`[Watchdog] - Started at: ${job.startedAt}`);
          
          // Log to error_logs table for persistent tracking
          await logError({
            jobId,
            trackNumber: job.currentTrackCount || 0,
            errorType: 'watchdog_stuck',
            errorMessage: `Job stuck for ${Math.floor(timeSinceLastProgress / 1000)}s at track ${job.currentTrackCount}/${job.totalTrackCount}. Status: ${job.statusMessage}`,
            retryAttempt: tracker.stuckCount,
          });
          
          // If stuck for 10+ minutes, log critical alert
          if (timeSinceLastProgress > 10 * 60 * 1000) {
            console.error(`[Watchdog] CRITICAL: Job ${jobId} stuck for 10+ minutes!`);
            console.error(`[Watchdog] Possible causes:`);
            console.error(`[Watchdog] 1. Token refresh failed silently`);
            console.error(`[Watchdog] 2. Rate limiter blocking indefinitely`);
            console.error(`[Watchdog] 3. Database update loop causing hang`);
            console.error(`[Watchdog] 4. Spotify API not responding`);
          }
        }
      } catch (error) {
        console.error(`[Watchdog] Error checking job ${jobId}:`, error);
      }
    }
  }
}

// Start the watchdog timer
let watchdogInterval: NodeJS.Timeout | null = null;

export function startWatchdogTimer() {
  if (watchdogInterval) {
    return; // Already running
  }
  
  watchdogInterval = setInterval(checkStuckJobs, CHECK_INTERVAL_MS);
  console.log('[Watchdog] Timer started, checking every 60 seconds');
}

export function stopWatchdogTimer() {
  if (watchdogInterval) {
    clearInterval(watchdogInterval);
    watchdogInterval = null;
    console.log('[Watchdog] Timer stopped');
  }
}
