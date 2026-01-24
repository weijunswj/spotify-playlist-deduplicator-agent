import { describe, expect, it } from "vitest";
import { generateTracksCSV, type TrackData } from "./csvExport";

describe("Skipped Tracks Feature", () => {
  it("should mark tracks with reason='skipped' as 'Skipped' status in CSV", () => {
    const tracks: TrackData[] = [
      {
        name: "Valid Track",
        artist: "Artist 1",
        album: "Album 1",
        addedAt: new Date("2024-01-01"),
        kept: true,
        reason: "kept"
      },
      {
        name: "Duplicate Track",
        artist: "Artist 2",
        album: "Album 2",
        addedAt: new Date("2024-01-02"),
        kept: false,
        reason: "duplicate"
      },
      {
        name: "Skipped Track",
        artist: "Artist 3",
        album: "Album 3",
        addedAt: new Date("2024-01-03"),
        kept: false,
        reason: "skipped"
      }
    ];

    const csv = generateTracksCSV(tracks);
    
    // Check that CSV contains all three status types
    expect(csv).toContain("Kept");
    expect(csv).toContain("Removed");
    expect(csv).toContain("Skipped");
    
    // Verify structure
    const lines = csv.split('\n');
    expect(lines[0]).toContain('Track Name,Artist,Album,Added At,Status,Reason');
    
    // Check that skipped track has correct status
    const skippedLine = lines.find(line => line.includes('Skipped Track'));
    expect(skippedLine).toBeDefined();
    expect(skippedLine).toContain('Skipped');
    expect(skippedLine).toContain('skipped');
  });

  it("should distinguish between removed and skipped tracks", () => {
    const tracks: TrackData[] = [
      {
        name: "Removed Track",
        artist: "Artist 1",
        album: "Album 1",
        addedAt: new Date("2024-01-01"),
        kept: false,
        reason: "duplicate"
      },
      {
        name: "Skipped Track",
        artist: "Artist 2",
        album: "Album 2",
        addedAt: new Date("2024-01-02"),
        kept: false,
        reason: "skipped"
      }
    ];

    const csv = generateTracksCSV(tracks);
    const lines = csv.split('\n');
    
    const removedLine = lines.find(line => line.includes('Removed Track'));
    const skippedLine = lines.find(line => line.includes('Skipped Track'));
    
    expect(removedLine).toContain('Removed');
    expect(skippedLine).toContain('Skipped');
    
    // Ensure they're different statuses
    expect(removedLine).not.toContain('Skipped');
    expect(skippedLine).not.toContain('Removed');
  });

  it("should handle tracks with kept=true and reason='kept'", () => {
    const tracks: TrackData[] = [
      {
        name: "Kept Track",
        artist: "Artist 1",
        album: "Album 1",
        addedAt: new Date("2024-01-01"),
        kept: true,
        reason: "kept"
      }
    ];

    const csv = generateTracksCSV(tracks);
    const lines = csv.split('\n');
    
    const keptLine = lines.find(line => line.includes('Kept Track'));
    expect(keptLine).toContain('Kept');
    expect(keptLine).toContain('kept');
  });
});
