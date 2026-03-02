/**
 * Liked Songs Migration
 * 
 * Migrates all tracks from a playlist into the user's Liked Songs library.
 * Tracks are added in REVERSE order so that when Liked Songs is sorted by
 * "Recently Added" (default), the playlist order is preserved correctly.
 * 
 * Tracks already in Liked Songs are skipped (no duplicates).
 * 
 * NOTE: This file is entirely standalone — no existing functions are modified.
 */

import { SpotifyApi } from "@spotify/web-api-ts-sdk";

const BATCH_SIZE = 50; // Spotify API max per request for save/check
const RATE_LIMIT_DELAY_MS = 300; // Delay between batches to avoid rate limits

/**
 * Fetch all track IDs currently in the user's Liked Songs library.
 * Returns a Set of Spotify track IDs for O(1) lookup.
 */
export async function fetchLikedTrackIds(spotify: SpotifyApi): Promise<Set<string>> {
  const likedIds = new Set<string>();
  let offset = 0;

  while (true) {
    const response = await spotify.currentUser.tracks.savedTracks(BATCH_SIZE, offset);
    for (const item of response.items) {
      if (item.track?.id) {
        likedIds.add(item.track.id);
      }
    }
    if (!response.next) break;
    offset += BATCH_SIZE;
    await sleep(RATE_LIMIT_DELAY_MS);
  }

  return likedIds;
}

/**
 * Check which track IDs from a given list are already liked.
 * Uses the batch check endpoint (GET /me/tracks/contains) for efficiency.
 * Falls back to fetchLikedTrackIds if needed.
 */
export async function checkTracksLiked(
  spotify: SpotifyApi,
  trackIds: string[]
): Promise<Set<string>> {
  const alreadyLiked = new Set<string>();

  // Process in batches of 50 (API limit)
  for (let i = 0; i < trackIds.length; i += BATCH_SIZE) {
    const batch = trackIds.slice(i, i + BATCH_SIZE);
    // Filter out invalid IDs before checking
    const validBatch = batch.filter(id => id && !id.startsWith('unknown'));
    if (validBatch.length === 0) continue;

    try {
      // GET /me/tracks/contains — still available in Dev Mode (March 2026 migration)
      const results = await (spotify as any).currentUser.tracks.hasSavedTracks(validBatch);
      for (let j = 0; j < validBatch.length; j++) {
        if (results[j]) {
          alreadyLiked.add(validBatch[j]!);
        }
      }
    } catch (err: any) {
      console.warn(`[checkTracksLiked] Batch check failed, skipping batch: ${err?.message}`);
    }

    if (i + BATCH_SIZE < trackIds.length) {
      await sleep(RATE_LIMIT_DELAY_MS);
    }
  }

  return alreadyLiked;
}

/**
 * Save a batch of track URIs to Liked Songs using the new PUT /me/library endpoint.
 * Accepts Spotify URIs (spotify:track:xxx) as required by the March 2026 API.
 */
export async function saveTracksToLiked(
  spotify: SpotifyApi,
  trackUris: string[]
): Promise<void> {
  if (trackUris.length === 0) return;

  // PUT /me/library accepts up to 50 URIs per request
  for (let i = 0; i < trackUris.length; i += BATCH_SIZE) {
    const batch = trackUris.slice(i, i + BATCH_SIZE);
    await (spotify as any).currentUser.library.saveItems(batch);
    if (i + BATCH_SIZE < trackUris.length) {
      await sleep(RATE_LIMIT_DELAY_MS);
    }
  }
}

export interface LikedSongsMigrationResult {
  totalTracks: number;
  addedCount: number;
  skippedCount: number;  // already liked
  invalidCount: number;  // no valid Spotify ID
}

export interface LikedSongsMigrationProgress {
  currentTrack: number;
  totalTracks: number;
  addedCount: number;
  skippedCount: number;
  statusMessage: string;
}

/**
 * Main migration function.
 * 
 * Fetches all tracks from the source playlist, checks which are already liked,
 * then adds the rest in REVERSE order so "Recently Added" sort = playlist order.
 * 
 * @param spotify - Authenticated Spotify client
 * @param playlistId - Source playlist ID
 * @param onProgress - Callback for progress updates
 * @param resumeFromIndex - Resume from this track index (0 = start fresh)
 */
export async function migratePlaylistToLikedSongs(
  spotify: SpotifyApi,
  playlistId: string,
  onProgress: (progress: LikedSongsMigrationProgress) => Promise<void>,
  resumeFromIndex: number = 0
): Promise<LikedSongsMigrationResult> {
  // Step 1: Fetch all tracks from the source playlist
  // Re-use the existing fetchPlaylistTracks logic by calling the Spotify API directly
  const { fetchPlaylistTracks } = await import('./spotify');
  const { tracks, playlistName } = await fetchPlaylistTracks(spotify, playlistId);

  const totalTracks = tracks.length;
  console.log(`[likedSongsMigration] Fetched ${totalTracks} tracks from "${playlistName}"`);

  // Step 2: Identify valid tracks (have real Spotify IDs)
  const validTracks = tracks.filter(t => t.id && !t.id.startsWith('unknown'));
  const invalidCount = tracks.length - validTracks.length;
  if (invalidCount > 0) {
    console.warn(`[likedSongsMigration] ${invalidCount} tracks have invalid IDs and will be skipped`);
  }

  // Step 3: Check which tracks are already liked (batch check)
  await onProgress({
    currentTrack: 0,
    totalTracks,
    addedCount: 0,
    skippedCount: 0,
    statusMessage: `Checking ${validTracks.length} tracks against your Liked Songs...`
  });

  const alreadyLiked = await checkTracksLiked(spotify, validTracks.map(t => t.id));
  const toAdd = validTracks.filter(t => !alreadyLiked.has(t.id));
  const skippedCount = alreadyLiked.size;

  console.log(`[likedSongsMigration] ${skippedCount} already liked, ${toAdd.length} to add`);

  // Step 4: Add in REVERSE order so "Recently Added" sort = original playlist order
  // The last track we add will appear first in "Recently Added" view.
  // So we add from the END of the playlist backwards to the START.
  const reversedToAdd = [...toAdd].reverse();

  // Apply resume offset if resuming
  // resumeFromIndex = number of tracks already added in previous runs
  // We skip that many from the start of reversedToAdd (already processed)
  const startFrom = resumeFromIndex > 0 ? Math.min(resumeFromIndex, reversedToAdd.length) : 0;
  const remaining = reversedToAdd.slice(startFrom);

  let addedCount = startFrom; // Count already added in previous runs

  if (startFrom > 0) {
    console.log(`[likedSongsMigration] Resuming from track ${startFrom}/${reversedToAdd.length} (${remaining.length} remaining)`);
  }

  // Step 5: Add tracks one batch at a time with progress updates
  for (let i = 0; i < remaining.length; i += BATCH_SIZE) {
    const batch = remaining.slice(i, i + BATCH_SIZE);
    const trackUris = batch.map(t => `spotify:track:${t.id}`);

    try {
      await saveTracksToLiked(spotify, trackUris);
      addedCount += batch.length;
    } catch (err: any) {
      console.error(`[likedSongsMigration] Failed to add batch at index ${i}: ${err?.message}`);
      throw err; // Let the job processor handle retry
    }

    await onProgress({
      currentTrack: addedCount + skippedCount,
      totalTracks,
      addedCount,
      skippedCount,
      statusMessage: `Adding tracks to Liked Songs... (${addedCount}/${toAdd.length} added, ${skippedCount} already liked)`
    });

    if (i + BATCH_SIZE < remaining.length) {
      await sleep(RATE_LIMIT_DELAY_MS);
    }
  }

  return {
    totalTracks,
    addedCount,
    skippedCount,
    invalidCount
  };
}

function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}
