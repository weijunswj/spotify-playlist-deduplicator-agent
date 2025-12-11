/**
 * Scheduled cleanup tasks
 * Runs periodically to clean up stuck jobs and expired data
 */

import { cleanupStuckJobs } from './jobsDb';

// Run cleanup every 6 hours
const CLEANUP_INTERVAL_MS = 6 * 60 * 60 * 1000; // 6 hours

/**
 * Start the scheduled cleanup task
 */
export function startScheduledCleanup() {
  console.log('[Scheduled Cleanup] Starting periodic cleanup (every 6 hours)...');
  
  // Run immediately on startup
  runCleanup();
  
  // Then run every 6 hours
  setInterval(runCleanup, CLEANUP_INTERVAL_MS);
}

async function runCleanup() {
  try {
    console.log('[Scheduled Cleanup] Running cleanup tasks...');
    
    const terminatedCount = await cleanupStuckJobs();
    
    if (terminatedCount > 0) {
      console.log(`[Scheduled Cleanup] Terminated ${terminatedCount} stuck jobs`);
    } else {
      console.log('[Scheduled Cleanup] No stuck jobs found');
    }
  } catch (error) {
    console.error('[Scheduled Cleanup] Error during cleanup:', error);
  }
}
