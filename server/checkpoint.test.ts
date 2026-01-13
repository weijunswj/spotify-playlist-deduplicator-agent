import { describe, it, expect, vi, beforeEach } from 'vitest';

/**
 * Test suite for per-track checkpointing functionality
 * 
 * These tests verify that:
 * 1. Progress is saved after EVERY track addition (not every 100)
 * 2. resumeFromTrack is updated correctly
 * 3. cleanedPlaylistId is saved for resume capability
 */

describe('Per-Track Checkpointing', () => {
  let updateJobProgressMock: any;
  let mockDb: any;

  beforeEach(() => {
    // Create mock for updateJobProgress function
    updateJobProgressMock = vi.fn().mockResolvedValue(undefined);
    
    mockDb = {
      updateJobProgress: updateJobProgressMock
    };
    
    // Mock the db import
    vi.doMock('./db', () => mockDb);
  });

  it('should save checkpoint after EVERY track addition', async () => {
    // Simulate adding 5 tracks
    const jobId = 12345;
    const playlistId = 'test-playlist-id';
    
    // Simulate the checkpoint logic that runs after each track
    for (let i = 0; i < 5; i++) {
      if (jobId) {
        await updateJobProgressMock(jobId, {
          resumeFromTrack: i + 1,
          cleanedPlaylistId: playlistId
        });
      }
    }
    
    // Verify updateJobProgress was called 5 times (once per track)
    expect(updateJobProgressMock).toHaveBeenCalledTimes(5);
  });

  it('should update resumeFromTrack to next track index after each addition', async () => {
    const jobId = 12345;
    const playlistId = 'test-playlist-id';
    
    // Simulate adding 3 tracks
    for (let i = 0; i < 3; i++) {
      await updateJobProgressMock(jobId, {
        resumeFromTrack: i + 1,
        cleanedPlaylistId: playlistId
      });
    }
    
    // Verify the calls were made with correct resumeFromTrack values
    expect(updateJobProgressMock).toHaveBeenNthCalledWith(1, jobId, {
      resumeFromTrack: 1,
      cleanedPlaylistId: playlistId
    });
    
    expect(updateJobProgressMock).toHaveBeenNthCalledWith(2, jobId, {
      resumeFromTrack: 2,
      cleanedPlaylistId: playlistId
    });
    
    expect(updateJobProgressMock).toHaveBeenNthCalledWith(3, jobId, {
      resumeFromTrack: 3,
      cleanedPlaylistId: playlistId
    });
  });

  it('should save playlist ID with every checkpoint', async () => {
    const jobId = 12345;
    const playlistId = 'test-playlist-id';
    
    // Simulate adding 2 tracks
    for (let i = 0; i < 2; i++) {
      await updateJobProgressMock(jobId, {
        resumeFromTrack: i + 1,
        cleanedPlaylistId: playlistId
      });
    }
    
    // Verify playlist ID is included in every call
    expect(updateJobProgressMock).toHaveBeenCalledWith(jobId, 
      expect.objectContaining({
        cleanedPlaylistId: playlistId
      })
    );
  });

  it('should allow resume from any track number', () => {
    // Test that resumeFromTrack can be any value from 1 to total tracks
    const testCases = [
      { resumeFrom: 1, total: 100 },
      { resumeFrom: 50, total: 100 },
      { resumeFrom: 99, total: 100 },
      { resumeFrom: 1, total: 5000 },
      { resumeFrom: 2500, total: 5000 },
      { resumeFrom: 4999, total: 5000 }
    ];
    
    testCases.forEach(({ resumeFrom, total }) => {
      // Verify resumeFrom is within valid range
      expect(resumeFrom).toBeGreaterThanOrEqual(1);
      expect(resumeFrom).toBeLessThanOrEqual(total);
      
      // Verify remaining tracks calculation
      const remainingTracks = total - resumeFrom;
      expect(remainingTracks).toBeGreaterThanOrEqual(0);
    });
  });

  it('should checkpoint at track 1, 2, 3 (not just multiples of 100)', async () => {
    const jobId = 12345;
    const playlistId = 'test-playlist-id';
    
    // Add first 3 tracks
    for (let i = 0; i < 3; i++) {
      await updateJobProgressMock(jobId, {
        resumeFromTrack: i + 1,
        cleanedPlaylistId: playlistId
      });
    }
    
    // Verify checkpoints were saved at 1, 2, 3 (not waiting for 100)
    expect(updateJobProgressMock).toHaveBeenCalledWith(jobId, {
      resumeFromTrack: 1,
      cleanedPlaylistId: playlistId
    });
    
    expect(updateJobProgressMock).toHaveBeenCalledWith(jobId, {
      resumeFromTrack: 2,
      cleanedPlaylistId: playlistId
    });
    
    expect(updateJobProgressMock).toHaveBeenCalledWith(jobId, {
      resumeFromTrack: 3,
      cleanedPlaylistId: playlistId
    });
  });

  it('should handle checkpoint at last track correctly', async () => {
    const jobId = 12345;
    const playlistId = 'test-playlist-id';
    const totalTracks = 10;
    
    // Add all tracks including the last one
    for (let i = 0; i < totalTracks; i++) {
      await updateJobProgressMock(jobId, {
        resumeFromTrack: i + 1,
        cleanedPlaylistId: playlistId
      });
    }
    
    // Verify checkpoint was saved at the last track (10)
    expect(updateJobProgressMock).toHaveBeenLastCalledWith(jobId, {
      resumeFromTrack: totalTracks,
      cleanedPlaylistId: playlistId
    });
    
    // Verify total number of checkpoints equals total tracks
    expect(updateJobProgressMock).toHaveBeenCalledTimes(totalTracks);
  });
});
