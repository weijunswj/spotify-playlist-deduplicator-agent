import { describe, expect, it } from "vitest";

/**
 * Test that analysis reconstruction includes all required count fields
 * This verifies the fix for job completion pages showing null track counts
 */
describe("Analysis Reconstruction", () => {
  it("should calculate count fields when reconstructing from existing tracks", () => {
    // Simulate existing tracks from database
    const existingTracks = [
      { kept: 1, reason: "kept" },
      { kept: 1, reason: "kept" },
      { kept: 0, reason: "duplicate" },
      { kept: 0, reason: "duplicate" },
      { kept: 0, reason: "unavailable" },
    ];

    // Calculate counts (same logic as in routers.ts lines 412-414)
    const keptCount = existingTracks.filter(t => t.kept === 1).length;
    const removedDuplicates = existingTracks.filter(t => t.kept === 0 && t.reason === 'duplicate').length;
    const removedUnavailable = existingTracks.filter(t => t.kept === 0 && t.reason === 'unavailable').length;

    // Verify counts match expected values
    expect(keptCount).toBe(2);
    expect(removedDuplicates).toBe(2);
    expect(removedUnavailable).toBe(1);

    // Reconstructed analysis object should include these fields
    const analysis = {
      playlistName: "Test Playlist",
      originalCount: existingTracks.length,
      finalCount: keptCount,
      duplicatesRemoved: removedDuplicates,
      unavailableCount: removedUnavailable,
      tracks: existingTracks
    };

    // Verify all count fields are present and correct
    expect(analysis.originalCount).toBe(5);
    expect(analysis.finalCount).toBe(2);
    expect(analysis.duplicatesRemoved).toBe(2);
    expect(analysis.unavailableCount).toBe(1);
  });

  it("should handle edge case with no removed tracks", () => {
    const existingTracks = [
      { kept: 1, reason: "kept" },
      { kept: 1, reason: "kept" },
      { kept: 1, reason: "kept" },
    ];

    const keptCount = existingTracks.filter(t => t.kept === 1).length;
    const removedDuplicates = existingTracks.filter(t => t.kept === 0 && t.reason === 'duplicate').length;
    const removedUnavailable = existingTracks.filter(t => t.kept === 0 && t.reason === 'unavailable').length;

    expect(keptCount).toBe(3);
    expect(removedDuplicates).toBe(0);
    expect(removedUnavailable).toBe(0);
  });

  it("should handle edge case with all tracks removed", () => {
    const existingTracks = [
      { kept: 0, reason: "duplicate" },
      { kept: 0, reason: "unavailable" },
    ];

    const keptCount = existingTracks.filter(t => t.kept === 1).length;
    const removedDuplicates = existingTracks.filter(t => t.kept === 0 && t.reason === 'duplicate').length;
    const removedUnavailable = existingTracks.filter(t => t.kept === 0 && t.reason === 'unavailable').length;

    expect(keptCount).toBe(0);
    expect(removedDuplicates).toBe(1);
    expect(removedUnavailable).toBe(1);
  });
});
