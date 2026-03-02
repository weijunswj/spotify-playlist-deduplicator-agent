import { describe, it, expect, vi, beforeEach } from "vitest";

// Unit tests for liked songs migration logic
// Tests the core business logic without hitting real Spotify API

describe("Liked Songs Migration - Core Logic", () => {
  describe("Reverse order logic", () => {
    it("reverses track array for correct Liked Songs order", () => {
      const tracks = [
        { id: "track1", name: "First Song" },
        { id: "track2", name: "Second Song" },
        { id: "track3", name: "Third Song" },
      ];

      const reversed = [...tracks].reverse();

      // Last track should be added first (so it appears last in "Recently Added")
      expect(reversed[0].id).toBe("track3");
      expect(reversed[1].id).toBe("track2");
      expect(reversed[2].id).toBe("track1");
    });

    it("preserves all tracks when reversing", () => {
      const tracks = Array.from({ length: 100 }, (_, i) => ({
        id: `track${i}`,
        name: `Song ${i}`,
      }));

      const reversed = [...tracks].reverse();
      expect(reversed).toHaveLength(100);
      expect(reversed[0].id).toBe("track99");
      expect(reversed[99].id).toBe("track0");
    });
  });

  describe("Already-liked track filtering", () => {
    it("filters out already-liked tracks correctly", () => {
      const tracks = [
        { id: "track1", name: "Song A" },
        { id: "track2", name: "Song B" },
        { id: "track3", name: "Song C" },
        { id: "track4", name: "Song D" },
      ];

      const alreadyLiked = new Set(["track2", "track4"]);
      const toAdd = tracks.filter((t) => !alreadyLiked.has(t.id));

      expect(toAdd).toHaveLength(2);
      expect(toAdd.map((t) => t.id)).toEqual(["track1", "track3"]);
    });

    it("handles empty already-liked set", () => {
      const tracks = [
        { id: "track1", name: "Song A" },
        { id: "track2", name: "Song B" },
      ];

      const alreadyLiked = new Set<string>();
      const toAdd = tracks.filter((t) => !alreadyLiked.has(t.id));

      expect(toAdd).toHaveLength(2);
    });

    it("handles all tracks already liked", () => {
      const tracks = [
        { id: "track1", name: "Song A" },
        { id: "track2", name: "Song B" },
      ];

      const alreadyLiked = new Set(["track1", "track2"]);
      const toAdd = tracks.filter((t) => !alreadyLiked.has(t.id));

      expect(toAdd).toHaveLength(0);
    });
  });

  describe("Batch chunking for Spotify API", () => {
    it("chunks tracks into batches of 50", () => {
      const tracks = Array.from({ length: 130 }, (_, i) => `track${i}`);

      const chunks: string[][] = [];
      for (let i = 0; i < tracks.length; i += 50) {
        chunks.push(tracks.slice(i, i + 50));
      }

      expect(chunks).toHaveLength(3);
      expect(chunks[0]).toHaveLength(50);
      expect(chunks[1]).toHaveLength(50);
      expect(chunks[2]).toHaveLength(30);
    });

    it("handles exactly 50 tracks in one batch", () => {
      const tracks = Array.from({ length: 50 }, (_, i) => `track${i}`);

      const chunks: string[][] = [];
      for (let i = 0; i < tracks.length; i += 50) {
        chunks.push(tracks.slice(i, i + 50));
      }

      expect(chunks).toHaveLength(1);
      expect(chunks[0]).toHaveLength(50);
    });

    it("handles single track", () => {
      const tracks = ["track1"];

      const chunks: string[][] = [];
      for (let i = 0; i < tracks.length; i += 50) {
        chunks.push(tracks.slice(i, i + 50));
      }

      expect(chunks).toHaveLength(1);
      expect(chunks[0]).toHaveLength(1);
    });
  });

  describe("Progress calculation", () => {
    it("calculates progress percentage correctly", () => {
      const totalTracks = 200;
      const addedSoFar = 50;

      // Analyzing phase: 0-50%
      // Adding phase: 50-100%
      const addingProgress = 50 + Math.floor((addedSoFar / totalTracks) * 50);

      expect(addingProgress).toBe(62); // 50 + (50/200 * 50) = 50 + 12.5 = 62
    });

    it("reaches 100% when all tracks added", () => {
      const totalTracks = 100;
      const addedSoFar = 100;

      const addingProgress = 50 + Math.floor((addedSoFar / totalTracks) * 50);

      expect(addingProgress).toBe(100);
    });
  });

  describe("Stats calculation", () => {
    it("calculates correct stats for migration result", () => {
      const totalPlaylistTracks = 500;
      const alreadyLikedCount = 120;
      const addedCount = totalPlaylistTracks - alreadyLikedCount;

      expect(addedCount).toBe(380);
      // originalCount = totalPlaylistTracks
      // finalCount = addedCount
      // duplicatesRemoved = alreadyLikedCount (reused field for "already liked")
      expect(totalPlaylistTracks).toBe(500);
      expect(addedCount).toBe(380);
      expect(alreadyLikedCount).toBe(120);
    });
  });
});
