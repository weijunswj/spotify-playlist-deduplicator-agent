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
      const body = err?.message ?? '';
      if (body.includes('403') || body.includes('Insufficient client scope')) {
        const scopeError = new Error(
          'SCOPE_ERROR: Missing user-library-read permission. ' +
          'Go to https://www.spotify.com/account/apps/ and remove this app, then reconnect.'
        );
        (scopeError as any).nonRetryable = true;
        throw scopeError;
      }
      console.warn(`[checkTracksLiked] Batch check failed, skipping batch: ${err?.message}`);
    }

    if (i + BATCH_SIZE < trackIds.length) {
      await sleep(RATE_LIMIT_DELAY_MS);
    }
  }

  return alreadyLiked;
}

/**
 * Fetch all track IDs currently in the user's Liked Songs library (for deletion).
 * Returns an array of track IDs.
 */
export async function fetchAllLikedTrackIds(accessToken: string): Promise<string[]> {
  const allIds: string[] = [];
  let offset = 0;

  while (true) {
    const response = await fetch(`https://api.spotify.com/v1/me/tracks?limit=50&offset=${offset}`, {
      headers: { 'Authorization': `Bearer ${accessToken}` },
    });
    if (!response.ok) {
      const body = await response.text();
      throw new Error(`Failed to fetch liked tracks: ${response.status}. Body: ${body}`);
    }
    const data = await response.json() as { items: Array<{ track: { id: string } | null }>, next: string | null };
    for (const item of data.items) {
      if (item.track?.id) allIds.push(item.track.id);
    }
    if (!data.next) break;
    offset += 50;
    await sleep(RATE_LIMIT_DELAY_MS);
  }

  return allIds;
}

/**
 * Remove all tracks from the user's Liked Songs library.
 * Uses DELETE /me/tracks in batches of 50.
 */
export async function clearAllLikedSongs(
  accessToken: string,
  onProgress?: (removed: number, total: number) => void
): Promise<number> {
  console.log('[clearAllLikedSongs] Fetching all liked track IDs...');
  const allIds = await fetchAllLikedTrackIds(accessToken);
  const total = allIds.length;
  console.log(`[clearAllLikedSongs] Found ${total} liked tracks to remove`);

  let removed = 0;
  for (let i = 0; i < allIds.length; i += BATCH_SIZE) {
    const batch = allIds.slice(i, i + BATCH_SIZE);
    const response = await fetch('https://api.spotify.com/v1/me/tracks', {
      method: 'DELETE',
      headers: {
        'Authorization': `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ ids: batch }),
    });
    if (!response.ok) {
      const body = await response.text();
      throw new Error(`Failed to remove liked tracks: ${response.status}. Body: ${body}`);
    }
    removed += batch.length;
    onProgress?.(removed, total);
    if (i + BATCH_SIZE < allIds.length) {
      await sleep(RATE_LIMIT_DELAY_MS);
    }
  }

  console.log(`[clearAllLikedSongs] Removed ${removed} tracks from Liked Songs`);
  return removed;
}

/**
 * Save a batch of track IDs to Liked Songs using PUT /me/tracks.
 *
 * NOTE: The Spotify Web API SDK's saveTracks() sends the array as a bare JSON body,
 * but the API requires { "ids": [...] }. We bypass the SDK and call fetch directly.
 */
export async function saveTracksToLiked(
  accessToken: string,
  trackIds: string[]
): Promise<void> {
  if (trackIds.length === 0) return;

  // PUT /me/tracks accepts up to 50 IDs per request
  for (let i = 0; i < trackIds.length; i += BATCH_SIZE) {
    const batch = trackIds.slice(i, i + BATCH_SIZE).filter(id => id && id.length > 0);
    if (batch.length === 0) continue;

    const response = await fetch('https://api.spotify.com/v1/me/tracks', {
      method: 'PUT',
      headers: {
        'Authorization': `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ ids: batch }),
    });

    if (!response.ok) {
      const body = await response.text();
      throw new Error(`Unrecognised response code: ${response.status} - ${response.statusText}. Body: ${body}`);
    }

    if (i + BATCH_SIZE < trackIds.length) {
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
  resumeFromIndex: number = 0,
  accessToken: string = '',
  clearBeforeMigrate: boolean = false,
  getAccessToken?: () => Promise<string>
): Promise<LikedSongsMigrationResult> {
  // Helper: get a fresh token if a refresher is provided, otherwise use the static one
  const freshToken = async (): Promise<string> => {
    if (getAccessToken) {
      const t = await getAccessToken();
      if (!t) throw new Error('Spotify token expired and could not be refreshed.');
      return t;
    }
    return accessToken;
  };
  // Step 0: Validate required scopes by doing a lightweight probe
  try {
    await (spotify as any).currentUser.tracks.hasSavedTracks(['4uLU6hMCjMI75M1A2tKUQC']);
  } catch (err: any) {
    const body = err?.message ?? '';
    if (body.includes('403') || body.includes('Insufficient client scope')) {
      // Mark as non-retryable scope error
      const scopeError = new Error(
        'SCOPE_ERROR: Missing user-library-read or user-library-modify permission. ' +
        'Go to https://www.spotify.com/account/apps/ and remove this app, then reconnect.'
      );
      (scopeError as any).nonRetryable = true;
      throw scopeError;
    }
    // Other errors (network etc) — let them propagate normally
    throw err;
  }

  // Step 0b: Clear all existing Liked Songs if requested
  if (clearBeforeMigrate) {
    await onProgress({
      currentTrack: 0,
      totalTracks: 0,
      addedCount: 0,
      skippedCount: 0,
      statusMessage: 'Clearing existing Liked Songs...'
    });
    // Use a fresh token for the clear phase (it can take many minutes for large libraries)
    const clearToken = await freshToken();
    const removedCount = await clearAllLikedSongs(clearToken, (removed, total) => {
      console.log(`[likedSongsMigration] Cleared ${removed}/${total} liked tracks`);
    });
    console.log(`[likedSongsMigration] Cleared ${removedCount} existing liked tracks`);
    await onProgress({
      currentTrack: 0,
      totalTracks: 0,
      addedCount: 0,
      skippedCount: 0,
      statusMessage: `Cleared ${removedCount} existing Liked Songs. Now fetching playlist...`
    });
  }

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
  // Skip this check when clearBeforeMigrate=true — the library was just emptied,
  // so Spotify's hasSavedTracks endpoint returns stale cached data and incorrectly
  // reports all tracks as already liked. Since we cleared everything, just add all.
  let alreadyLiked: Set<string>;
  let toAdd: typeof validTracks;
  let skippedCount: number;

  if (clearBeforeMigrate) {
    console.log('[likedSongsMigration] clearBeforeMigrate=true — skipping liked check (library was just cleared)');
    alreadyLiked = new Set<string>();
    toAdd = validTracks;
    skippedCount = 0;
  } else {
    await onProgress({
      currentTrack: 0,
      totalTracks,
      addedCount: 0,
      skippedCount: 0,
      statusMessage: `Checking ${validTracks.length} tracks against your Liked Songs...`
    });
    alreadyLiked = await checkTracksLiked(spotify, validTracks.map(t => t.id));
    toAdd = validTracks.filter(t => !alreadyLiked.has(t.id));
    skippedCount = alreadyLiked.size;
  }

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
    const trackIds = batch.map(t => t.id);

    try {
      // Always get a fresh token before each batch to handle token expiry during long jobs
      const batchToken = await freshToken();
      await saveTracksToLiked(batchToken, trackIds);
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
