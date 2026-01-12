import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { calculateNextRetryTime, shouldRetryJob, getRetryStatusMessage } from './jobRetry';
import { Job } from '../drizzle/schema';

describe('Job Retry Mechanism', () => {
  describe('calculateNextRetryTime', () => {
    it('should return 1 minute for first retry', () => {
      const jobCreatedAt = new Date();
      const nextRetry = calculateNextRetryTime(0, jobCreatedAt);
      expect(nextRetry).toBeTruthy();
      
      const now = Date.now();
      const retryTime = nextRetry!.getTime();
      const diff = retryTime - now;
      
      // Should be approximately 1 minute (60000ms), allow 100ms tolerance
      expect(diff).toBeGreaterThan(59900);
      expect(diff).toBeLessThan(60100);
    });
    
    it('should return 5 minutes for second retry', () => {
      const jobCreatedAt = new Date();
      const nextRetry = calculateNextRetryTime(1, jobCreatedAt);
      expect(nextRetry).toBeTruthy();
      
      const now = Date.now();
      const retryTime = nextRetry!.getTime();
      const diff = retryTime - now;
      
      // Should be approximately 5 minutes (300000ms)
      expect(diff).toBeGreaterThan(299900);
      expect(diff).toBeLessThan(300100);
    });
    
    it('should return 15 minutes for third retry', () => {
      const jobCreatedAt = new Date();
      const nextRetry = calculateNextRetryTime(2, jobCreatedAt);
      expect(nextRetry).toBeTruthy();
      
      const now = Date.now();
      const retryTime = nextRetry!.getTime();
      const diff = retryTime - now;
      
      // Should be approximately 15 minutes (900000ms)
      expect(diff).toBeGreaterThan(899900);
      expect(diff).toBeLessThan(900100);
    });
    
    it('should return 30 minutes for fourth+ retry (capped)', () => {
      const jobCreatedAt = new Date();
      const nextRetry = calculateNextRetryTime(3, jobCreatedAt);
      expect(nextRetry).toBeTruthy();
      
      const now = Date.now();
      const retryTime = nextRetry!.getTime();
      const diff = retryTime - now;
      
      // Should be approximately 30 minutes (1800000ms)
      expect(diff).toBeGreaterThan(1799900);
      expect(diff).toBeLessThan(1800100);
    });
    
    it('should return null after 5-day timeout', () => {
      // Job created 6 days ago
      const jobCreatedAt = new Date(Date.now() - 6 * 24 * 60 * 60 * 1000);
      const nextRetry = calculateNextRetryTime(0, jobCreatedAt);
      expect(nextRetry).toBeNull();
    });
    
    it('should return null if next retry would exceed 5-day timeout', () => {
      // Job created 4 days and 23.5 hours ago (next retry of 30 min would exceed 5 days)
      const jobCreatedAt = new Date(Date.now() - (4 * 24 * 60 * 60 * 1000 + 23.5 * 60 * 60 * 1000));
      const nextRetry = calculateNextRetryTime(3, jobCreatedAt); // 30 minute retry
      expect(nextRetry).toBeNull();
    });
  });
  
  describe('shouldRetryJob', () => {
    const baseJob: Job = {
      id: 1,
      userId: 1,
      playlistUrl: 'test',
      playlistName: 'Test',
      status: 'failed',
      progress: 0,
      removeUnavailable: 0,
      slowMode: 0,
      delaySeconds: 1,
      currentTrackCount: 0,
      totalTrackCount: 0,
      statusMessage: null,
      originalCount: null,
      finalCount: null,
      duplicatesRemoved: null,
      unavailableCount: null,
      cleanedPlaylistUrl: null,
      cleanedPlaylistId: null,
      errorMessage: 'Test error',
      retryCount: 0,
      maxRetries: 3,
      nextRetryAt: new Date(Date.now() - 1000), // 1 second ago (ready for retry)
      lastError: 'Test error',
      createdAt: new Date(),
      startedAt: null,
      completedAt: null,
      resumeFromTrack: 0,
      tracksAddedSoFar: null,
    };
    
    it('should return true for failed job with past retry time', () => {
      expect(shouldRetryJob(baseJob)).toBe(true);
    });
    
    it('should return false if job exceeded 5-day timeout', () => {
      const job = { ...baseJob, createdAt: new Date(Date.now() - 6 * 24 * 60 * 60 * 1000) };
      expect(shouldRetryJob(job)).toBe(false);
    });
    
    it('should return false if status is not failed', () => {
      const job = { ...baseJob, status: 'pending' as const };
      expect(shouldRetryJob(job)).toBe(false);
    });
    
    it('should return false if nextRetryAt is in the future', () => {
      const job = { ...baseJob, nextRetryAt: new Date(Date.now() + 60000) }; // 1 minute in future
      expect(shouldRetryJob(job)).toBe(false);
    });
    
    it('should return false if nextRetryAt is null', () => {
      const job = { ...baseJob, nextRetryAt: null };
      expect(shouldRetryJob(job)).toBe(false);
    });
  });
  
  describe('getRetryStatusMessage', () => {
    const baseJob: Job = {
      id: 1,
      userId: 1,
      playlistUrl: 'test',
      playlistName: 'Test',
      status: 'failed',
      progress: 0,
      removeUnavailable: 0,
      slowMode: 0,
      delaySeconds: 1,
      currentTrackCount: 0,
      totalTrackCount: 0,
      statusMessage: null,
      originalCount: null,
      finalCount: null,
      duplicatesRemoved: null,
      unavailableCount: null,
      cleanedPlaylistUrl: null,
      cleanedPlaylistId: null,
      errorMessage: 'Test error',
      retryCount: 1,
      maxRetries: 3,
      nextRetryAt: new Date(Date.now() + 60000), // 1 minute in future
      lastError: 'Test error',
      createdAt: new Date(),
      startedAt: null,
      completedAt: null,
      resumeFromTrack: 0,
      tracksAddedSoFar: null,
    };
    
    it('should return null for non-failed jobs', () => {
      const job = { ...baseJob, status: 'completed' as const };
      expect(getRetryStatusMessage(job)).toBeNull();
    });
    
    it('should return retry countdown message for scheduled retry', () => {
      const message = getRetryStatusMessage(baseJob);
      expect(message).toContain('Retrying in');
      expect(message).toContain('attempt 2'); // No longer shows max attempts
    });
    
    it('should return 5-day timeout message when exceeded', () => {
      const job = { 
        ...baseJob, 
        retryCount: 10, 
        nextRetryAt: null,
        createdAt: new Date(Date.now() - 6 * 24 * 60 * 60 * 1000) // 6 days ago
      };
      const message = getRetryStatusMessage(job);
      expect(message).toContain('Failed after');
      expect(message).toContain('days');
      expect(message).toContain('timeout');
    });
    
    it('should return retry pending for past retry time', () => {
      const job = { ...baseJob, nextRetryAt: new Date(Date.now() - 1000) };
      const message = getRetryStatusMessage(job);
      expect(message).toBe('Retry pending...');
    });
  });
});
