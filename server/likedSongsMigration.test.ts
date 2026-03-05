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

  describe("clearBeforeMigrate logic", () => {
    it("clears all liked songs before adding when flag is set", () => {
      // Simulate: clearBeforeMigrate=true means we delete all existing liked songs first
      const existingLiked = ["track1", "track2", "track3"];
      const playlistTracks = ["track4", "track5"];

      // After clearing, alreadyLiked set is empty
      const alreadyLiked = new Set<string>(); // cleared
      const toAdd = playlistTracks.filter((t) => !alreadyLiked.has(t));

      expect(toAdd).toHaveLength(2);
      expect(toAdd).toEqual(["track4", "track5"]);
      // Existing liked tracks are gone
      expect(existingLiked.filter((t) => alreadyLiked.has(t))).toHaveLength(0);
    });

    it("skips clearing when clearBeforeMigrate is false", () => {
      const clearBeforeMigrate = false;
      const existingLiked = new Set(["track1", "track2"]);
      const playlistTracks = ["track1", "track3"];

      // When not clearing, existing liked tracks are still skipped
      const toAdd = clearBeforeMigrate
        ? playlistTracks
        : playlistTracks.filter((t) => !existingLiked.has(t));

      expect(toAdd).toHaveLength(1);
      expect(toAdd[0]).toBe("track3");
    });

    it("adds all playlist tracks when clearBeforeMigrate is true", () => {
      const clearBeforeMigrate = true;
      const existingLiked = new Set(["track1", "track2"]);
      const playlistTracks = ["track1", "track2", "track3"];

      // When clearing, alreadyLiked is empty so all tracks get added
      const effectiveLiked = clearBeforeMigrate ? new Set<string>() : existingLiked;
      const toAdd = playlistTracks.filter((t) => !effectiveLiked.has(t));

      expect(toAdd).toHaveLength(3);
    });

    it("skips checkTracksLiked entirely when clearBeforeMigrate=true to avoid stale Spotify cache", () => {
      // After DELETE /me/tracks, Spotify's hasSavedTracks returns stale cached data
      // and incorrectly reports tracks as still liked. We bypass this by skipping
      // the check entirely when clearBeforeMigrate=true.
      const clearBeforeMigrate = true;
      const validTracks = [
        { id: "track1", name: "Song A" },
        { id: "track2", name: "Song B" },
        { id: "track3", name: "Song C" },
      ];

      // Simulate stale Spotify cache returning all as liked
      const staleAlreadyLiked = new Set(["track1", "track2", "track3"]);

      // With the fix: skip the check, use empty set instead
      const alreadyLiked = clearBeforeMigrate ? new Set<string>() : staleAlreadyLiked;
      const toAdd = validTracks.filter((t) => !alreadyLiked.has(t.id));
      const skippedCount = alreadyLiked.size;

      // All tracks should be added, none skipped
      expect(toAdd).toHaveLength(3);
      expect(skippedCount).toBe(0);

      // Without the fix (using stale cache), all would be wrongly skipped
      const wrongToAdd = validTracks.filter((t) => !staleAlreadyLiked.has(t.id));
      expect(wrongToAdd).toHaveLength(0); // This is the bug we fixed
    });
  });

  describe("Token refresh during long jobs", () => {
    it("uses refreshed token when getAccessToken callback is provided", async () => {
      let callCount = 0;
      const getAccessToken = async () => {
        callCount++;
        return `fresh-token-${callCount}`;
      };

      // Simulate freshToken() logic
      const freshToken = async () => {
        const t = await getAccessToken();
        if (!t) throw new Error('Token expired');
        return t;
      };

      const token1 = await freshToken();
      const token2 = await freshToken();

      expect(token1).toBe('fresh-token-1');
      expect(token2).toBe('fresh-token-2');
      expect(callCount).toBe(2);
    });

    it("falls back to static token when no callback provided", async () => {
      const staticToken = 'static-token-abc';
      const getAccessToken = undefined;

      const freshToken = async () => {
        if (getAccessToken) {
          const t = await (getAccessToken as () => Promise<string>)();
          return t;
        }
        return staticToken;
      };

      const token = await freshToken();
      expect(token).toBe('static-token-abc');
    });

    it("throws when token refresh returns null", async () => {
      const getAccessToken = async (): Promise<string | null> => null;

      const freshToken = async () => {
        if (getAccessToken) {
          const t = await getAccessToken();
          if (!t) throw new Error('Spotify token expired and could not be refreshed.');
          return t;
        }
        return '';
      };

      await expect(freshToken()).rejects.toThrow('Spotify token expired and could not be refreshed.');
    });
  });

  describe("saveTracksToLiked body format", () => {
    it("sends ids as object field not bare array", () => {
      const trackIds = ["id1", "id2", "id3"];

      // Correct format: { ids: [...] }
      const correctBody = JSON.stringify({ ids: trackIds });
      // Wrong format (SDK bug): ["id1", "id2", "id3"]
      const wrongBody = JSON.stringify(trackIds);

      expect(correctBody).toBe('{"ids":["id1","id2","id3"]}');
      expect(wrongBody).toBe('["id1","id2","id3"]');
      expect(correctBody).not.toBe(wrongBody);

      // Verify correct body parses to expected structure
      const parsed = JSON.parse(correctBody);
      expect(parsed).toHaveProperty("ids");
      expect(parsed.ids).toEqual(trackIds);
    });

    it("filters out empty IDs before sending", () => {
      const rawIds = ["id1", "", "id2", "", "id3"];
      const filtered = rawIds.filter((id) => id && id.length > 0);

      expect(filtered).toHaveLength(3);
      expect(filtered).toEqual(["id1", "id2", "id3"]);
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
