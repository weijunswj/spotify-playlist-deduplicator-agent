/**
 * Rate Limiter with Hard Caps
 * Ensures API usage never exceeds free tier limits to prevent any charges
 */

import fs from 'fs';
import path from 'path';

interface RateLimitStats {
  used: number;
  remaining: number;
  limit: number | 'Unlimited';
  percentage: string;
}

interface CallCounts {
  [key: string]: number;
}

interface CacheData {
  date: string;
  counts: CallCounts;
}

/**
 * Rate limiter with hard caps to prevent exceeding free tier limits
 * 
 * Hard Caps (per 24 hours):
 * - Ticketmaster: 4,500 calls (buffer below 5,000 limit)
 * - Spotify: Unlimited (but we track for monitoring)
 * - Bandsintown: Unlimited (but we track for monitoring)
 */
export class RateLimiter {
  private static instance: RateLimiter;
  
  // Hard caps (conservative, below actual limits)
  private readonly HARD_CAPS: Record<string, number> = {
    ticketmaster: 4500,  // Actual limit: 5000/day
    spotify: 999999,     // Unlimited, but track for monitoring
    bandsintown: 999999  // Unlimited, but track for monitoring
  };
  
  // Rate limits (requests per second)
  private readonly RATE_LIMITS: Record<string, number> = {
    ticketmaster: 4,     // Actual limit: 5/second
    spotify: 25,         // Spotify limit: 30/second, use 25 for safety
    bandsintown: 2       // Conservative
  };
  
  // Sliding window for Spotify's 30-second rate limit (180 requests/30s)
  private spotifyCallTimestamps: number[] = [];
  
  // Track when we're in cooldown due to 429 errors
  private cooldownUntil: Record<string, number> = {}; // apiName -> timestamp when cooldown ends
  
  private cacheFile: string;
  private callCounts: CallCounts = {};
  private lastCallTime: Record<string, number> = {};
  
  private constructor() {
    this.cacheFile = path.join(process.cwd(), '.rate_limits.json');
    this.callCounts = this.loadCache();
  }
  
  static getInstance(): RateLimiter {
    if (!RateLimiter.instance) {
      RateLimiter.instance = new RateLimiter();
    }
    return RateLimiter.instance;
  }
  
  private loadCache(): CallCounts {
    try {
      if (fs.existsSync(this.cacheFile)) {
        const data: CacheData = JSON.parse(fs.readFileSync(this.cacheFile, 'utf-8'));
        const today = new Date().toISOString().split('T')[0];
        
        if (data.date === today) {
          return data.counts || {};
        }
      }
    } catch (error) {
      console.warn('[RateLimiter] Failed to load cache:', error);
    }
    return {};
  }
  
  private saveCache(): void {
    try {
      const data: CacheData = {
        date: new Date().toISOString().split('T')[0],
        counts: this.callCounts
      };
      fs.writeFileSync(this.cacheFile, JSON.stringify(data, null, 2));
    } catch (error) {
      console.warn('[RateLimiter] Failed to save cache:', error);
    }
  }
  
  /**
   * Check if a call can be made without exceeding limits
   */
  canMakeCall(apiName: string): { allowed: boolean; reason: string } {
    const normalizedName = apiName.toLowerCase();
    
    // Check hard cap
    const currentCount = this.callCounts[normalizedName] || 0;
    const hardCap = this.HARD_CAPS[normalizedName] || 999999;
    
    if (currentCount >= hardCap) {
      return {
        allowed: false,
        reason: `Daily limit reached for ${apiName} (${hardCap} calls/day). Resets at midnight.`
      };
    }
    
    // Check rate limit
    const rateLimit = this.RATE_LIMITS[normalizedName] || 1;
    const minInterval = 1000 / rateLimit; // Convert to milliseconds
    
    const lastCall = this.lastCallTime[normalizedName] || 0;
    const timeSinceLastCall = Date.now() - lastCall;
    
    if (timeSinceLastCall < minInterval) {
      const waitTime = (minInterval - timeSinceLastCall) / 1000;
      return {
        allowed: false,
        reason: `Rate limit: wait ${waitTime.toFixed(2)}s before next ${apiName} call`
      };
    }
    
    return { allowed: true, reason: 'OK' };
  }
  
  /**
   * Wait if needed to respect rate limits
   * Returns the wait time in milliseconds (0 if no wait needed)
   */
  async waitIfNeeded(apiName: string): Promise<number> {
    const normalizedName = apiName.toLowerCase();
    
    // Check hard cap first
    const currentCount = this.callCounts[normalizedName] || 0;
    const hardCap = this.HARD_CAPS[normalizedName] || 999999;
    
    if (currentCount >= hardCap) {
      throw new Error(`Daily limit reached for ${apiName} (${hardCap} calls/day). Resets at midnight.`);
    }
    
    let totalWaitTime = 0;
    
    // For Spotify, check 30-second sliding window (180 requests/30s)
    if (normalizedName === 'spotify') {
      const now = Date.now();
      const thirtySecondsAgo = now - 30000;
      const recentCalls = this.spotifyCallTimestamps.filter(t => t > thirtySecondsAgo);
      
      // If we're at or near the 30-second limit, wait
      if (recentCalls.length >= 175) { // Use 175 instead of 180 for safety
        const oldestCall = recentCalls[0];
        const waitTimeNeeded = 30000 - (now - oldestCall) + 100; // Add 100ms buffer
        
        if (waitTimeNeeded > 0) {
          console.log(`[RateLimiter] Spotify 30s window: ${recentCalls.length}/180 calls, waiting ${(waitTimeNeeded/1000).toFixed(1)}s`);
          totalWaitTime += waitTimeNeeded;
          await new Promise(resolve => setTimeout(resolve, waitTimeNeeded));
        }
      }
    }
    
    // Wait for per-second rate limit
    const rateLimit = this.RATE_LIMITS[normalizedName] || 1;
    const minInterval = 1000 / rateLimit;
    
    const lastCall = this.lastCallTime[normalizedName] || 0;
    const timeSinceLastCall = Date.now() - lastCall;
    
    if (timeSinceLastCall < minInterval) {
      const waitTimeNeeded = minInterval - timeSinceLastCall;
      totalWaitTime += waitTimeNeeded;
      await new Promise(resolve => setTimeout(resolve, waitTimeNeeded));
    }
    
    return totalWaitTime;
  }
  
  /**
   * Record that an API call was made
   */
  recordCall(apiName: string): void {
    const normalizedName = apiName.toLowerCase();
    
    // Increment count
    this.callCounts[normalizedName] = (this.callCounts[normalizedName] || 0) + 1;
    
    // Record time
    const now = Date.now();
    this.lastCallTime[normalizedName] = now;
    
    // Track Spotify calls in sliding window for 30-second rate limit
    if (normalizedName === 'spotify') {
      this.spotifyCallTimestamps.push(now);
      // Keep only last 30 seconds of calls
      const thirtySecondsAgo = now - 30000;
      this.spotifyCallTimestamps = this.spotifyCallTimestamps.filter(t => t > thirtySecondsAgo);
    }
    
    // Save to cache
    this.saveCache();
  }
  
  /**
   * Get remaining calls for today
   */
  getRemainingCalls(apiName: string): number {
    const normalizedName = apiName.toLowerCase();
    const currentCount = this.callCounts[normalizedName] || 0;
    const hardCap = this.HARD_CAPS[normalizedName] || 999999;
    return Math.max(0, hardCap - currentCount);
  }
  
  /**
   * Record that we hit a rate limit (429 error) and need to cool down
   */
  recordRateLimit(apiName: string, retryAfterSeconds: number): void {
    const normalizedName = apiName.toLowerCase();
    const cooldownEnds = Date.now() + (retryAfterSeconds * 1000);
    this.cooldownUntil[normalizedName] = cooldownEnds;
    console.log(`[RateLimiter] ${apiName} rate limited, cooling down for ${retryAfterSeconds}s until ${new Date(cooldownEnds).toISOString()}`);
  }
  
  /**
   * Check if we're currently in cooldown
   */
  isInCooldown(apiName: string): { cooling: boolean; remainingSeconds: number } {
    const normalizedName = apiName.toLowerCase();
    const cooldownEnd = this.cooldownUntil[normalizedName] || 0;
    const now = Date.now();
    
    if (cooldownEnd > now) {
      const remainingMs = cooldownEnd - now;
      return {
        cooling: true,
        remainingSeconds: Math.ceil(remainingMs / 1000)
      };
    }
    
    return { cooling: false, remainingSeconds: 0 };
  }
  
  /**
   * Get usage statistics for all APIs
   */
  getUsageStats(): Record<string, RateLimitStats> {
    const stats: Record<string, RateLimitStats> = {};
    
    for (const [apiName, hardCap] of Object.entries(this.HARD_CAPS)) {
      const current = this.callCounts[apiName] || 0;
      const remaining = Math.max(0, hardCap - current);
      const percentage = hardCap < 999999 ? (current / hardCap * 100) : 0;
      
      stats[apiName] = {
        used: current,
        remaining,
        limit: hardCap < 999999 ? hardCap : 'Unlimited',
        percentage: hardCap < 999999 ? `${percentage.toFixed(1)}%` : 'N/A'
      };
    }
    
    return stats;
  }
  
  /**
   * Estimate API calls needed for a job
   */
  estimateCallsNeeded(params: {
    numArtists: number;
    useTicketmaster: boolean;
    useGoogleSheets: boolean;
  }): {
    estimates: Record<string, number>;
    canProceed: boolean;
    warnings: string[];
  } {
    const estimates: Record<string, number> = {
      spotify: 5,  // Playlist fetch + creation
      bandsintown: params.numArtists,
      ticketmaster: params.useTicketmaster ? params.numArtists : 0,
      google_sheets: params.useGoogleSheets ? 3 : 0
    };
    
    const warnings: string[] = [];
    let canProceed = true;
    
    for (const [apiName, needed] of Object.entries(estimates)) {
      if (needed > 0) {
        const remaining = this.getRemainingCalls(apiName);
        if (needed > remaining) {
          canProceed = false;
          warnings.push(`${apiName}: need ${needed}, only ${remaining} remaining`);
        }
      }
    }
    
    return { estimates, canProceed, warnings };
  }
  
  /**
   * Reset all counts (for testing or manual reset)
   */
  resetCounts(): void {
    this.callCounts = {};
    this.saveCache();
  }
}

// Export singleton instance
export const rateLimiter = RateLimiter.getInstance();
