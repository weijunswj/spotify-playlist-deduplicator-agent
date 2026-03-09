/**
 * Spotify Service
 * Handles Spotify API interactions with rate limiting
 */

import { SpotifyApi } from '@spotify/web-api-ts-sdk';
import { rateLimiter } from './rateLimiter';
import { logError } from './errorLogsDb';

export interface SpotifyTrack {
  id: string;
  name: string;
  artists: string[];
  primaryArtist: string;
  album: string;
  albumType: string;
  addedAt: Date;
  isAvailable: boolean;
}

export interface DuplicateInfo {
  track: SpotifyTrack;
  reason: 'duplicate' | 'unavailable' | 'kept';
  kept: boolean;
  removalDetails?: string;
}

export interface AnalysisResult {
  originalCount: number;
  finalCount: number;
  duplicatesRemoved: number;
  unavailableCount: number;
  tracks: DuplicateInfo[];
  playlistName: string;
}

/**
 * Initialize Spotify API client
 */
export function createSpotifyClient(accessToken: string): SpotifyApi {
  return SpotifyApi.withAccessToken(process.env.SPOTIFY_CLIENT_ID!, {
    access_token: accessToken,
    token_type: 'Bearer',
    expires_in: 3600,
    refresh_token: ''
  });
}

/**
 * Get user's Spotify profile
 */
export async function getUserProfile(accessToken: string) {
  const spotify = createSpotifyClient(accessToken);
  const profile = await spotify.currentUser.profile();
  
  const profileAny = profile as any;
  return {
    id: profile.id,
    displayName: profile.display_name,
    // email, country, product removed from GET /me in March 2026 Dev Mode changes
    email: profileAny.email ?? null,
    imageUrl: profile.images?.[0]?.url || null,
    country: profileAny.country ?? null,
    product: profileAny.product ?? null
  };
}

/**
 * Get user's playlists
 */
export async function getUserPlaylists(accessToken: string) {
  const spotify = createSpotifyClient(accessToken);
  
  // No pre-emptive rate limiting - let Spotify SDK handle it
  // We'll catch and handle rate limit errors if they occur
  
  try {
    const playlists = await spotify.currentUser.playlists.playlists(50);
    rateLimiter.recordCall('spotify');
    
    return playlists.items.map(playlist => ({
      id: playlist.id,
      name: playlist.name,
      trackCount: (playlist as any).items?.total ?? (playlist as any).tracks?.total ?? 0,
      owner: playlist.owner.display_name,
      imageUrl: playlist.images[0]?.url || null
    }));
  } catch (error: any) {
    // Log raw error first
    console.error('[getUserPlaylists] Raw error:', error);
    console.error('[getUserPlaylists] Error type:', typeof error);
    console.error('[getUserPlaylists] Error constructor:', error?.constructor?.name);
    
    // Log structured details
    console.error('[getUserPlaylists] Parsed error:', {
      status: error?.status,
      statusText: error?.statusText,
      message: error?.message,
      retryAfter: error?.headers?.['retry-after'] || error?.response?.headers?.['retry-after'],
      hasResponse: !!error?.response,
      responseStatus: error?.response?.status
    });
    
    // Check if this is a rate limit error
    const isRateLimit = 
      error?.status === 429 || 
      error?.response?.status === 429 ||
      error?.message?.includes('exceeded its rate limits') ||
      error?.message?.includes('Too Many Requests');
    
    if (isRateLimit) {
      const retryAfter = error?.headers?.['retry-after'] || error?.response?.headers?.['retry-after'];
      
      if (retryAfter) {
        const retryAfterSeconds = parseInt(retryAfter, 10);
        if (!isNaN(retryAfterSeconds)) {
          rateLimiter.recordRateLimit('spotify', retryAfterSeconds);
          throw new Error(`Spotify rate limit active. Please wait ${retryAfterSeconds} seconds and try again.`);
        }
      }
      
      // No Retry-After header - default to 30s (Spotify's rolling window period)
      console.warn('[getUserPlaylists] Rate limit without Retry-After header, defaulting to 30s cooldown');
      rateLimiter.recordRateLimit('spotify', 30);
      throw new Error('Spotify rate limit active. Please wait 30 seconds and try again.');
    }
    
    // Not a rate limit - throw descriptive error
    const errorMsg = error?.message || error?.statusText || 'Unknown error';
    throw new Error(`Failed to load playlists: ${errorMsg}`);
  }
}

/**
 * Extract playlist ID from URL or return as-is if already an ID
 */
export function extractPlaylistId(urlOrId: string): string {
  // Handle full URLs
  const urlMatch = urlOrId.match(/playlist[\/:]([a-zA-Z0-9]+)/);
  if (urlMatch) {
    return urlMatch[1]!;
  }
  
  // Already an ID
  return urlOrId;
}

/**
 * Fetch all tracks from a playlist
 */
export async function fetchPlaylistTracks(
  spotify: SpotifyApi,
  playlistId: string
): Promise<{ tracks: SpotifyTrack[]; playlistName: string }> {
  const fetchStartTime = Date.now();
  const playlist = await spotify.playlists.getPlaylist(playlistId);
  console.log(`[fetchPlaylistTracks] Got playlist info in ${Date.now() - fetchStartTime}ms`);
  
  const tracks: SpotifyTrack[] = [];
  let offset = 0;
  const limit = 50; // Max allowed by SDK
  
  const playlistTotal = (playlist as any).items?.total ?? (playlist as any).tracks?.total ?? 0;
  console.log(`[fetchPlaylistTracks] Starting fetch loop, playlist total: ${playlistTotal}`);
  
  while (true) {
    console.log(`[fetchPlaylistTracks] Fetching batch: offset=${offset}, limit=${limit}`);
    const response = await spotify.playlists.getPlaylistItems(playlistId, undefined, undefined, limit, offset);
    console.log(`[fetchPlaylistTracks] Received ${response.items.length} items, next=${response.next ? 'yes' : 'no'}, total so far=${tracks.length + response.items.length}`);
    
    for (const item of response.items) {
      if (!item.track || item.track.type !== 'track') continue;
      
      const track = item.track;
      const artists = track.artists.map(a => a.name);
      
      // Some tracks may not have an ID (regional restrictions, deleted tracks, etc.)
      // Generate a fallback ID based on track name and artist
      const trackId = track.id || `unknown-${track.name}-${artists[0]}`.replace(/[^a-zA-Z0-9]/g, '').substring(0, 64);
      
      if (!track.id) {
        console.warn(`[Spotify] Track without ID: "${track.name}" by ${artists[0]}`);
      }
      
      tracks.push({
        id: trackId,
        name: track.name,
        artists,
        primaryArtist: artists[0] || 'Unknown',
        album: track.album.name,
        albumType: track.album.album_type,
        addedAt: new Date(item.added_at),
        isAvailable: track.is_playable !== false
      });
    }
    
    if (!response.next) {
      console.log(`[fetchPlaylistTracks] No more pages, stopping at ${tracks.length} tracks`);
      break;
    }
    offset += limit;
  }
  
  const totalDuration = Date.now() - fetchStartTime;
  console.log(`[fetchPlaylistTracks] Fetched ${tracks.length} tracks in ${totalDuration}ms (${(totalDuration/1000).toFixed(1)}s)`);
  
  // Validate we got all tracks
  const expectedTotal = (playlist as any).items?.total ?? (playlist as any).tracks?.total ?? 0;
  if (tracks.length < expectedTotal) {
    const errorMsg = `[fetchPlaylistTracks] ERROR: Only fetched ${tracks.length}/${expectedTotal} tracks! Pagination stopped early.`;
    console.error(errorMsg);
    throw new Error(`Incomplete playlist fetch: got ${tracks.length} of ${expectedTotal} tracks. This may be due to Spotify API issues, network interruption, or database connection problems. Please retry the job.`);
  }
  
  console.log(`[fetchPlaylistTracks] ✓ Successfully fetched all ${tracks.length}/${expectedTotal} tracks`);
  
  return { tracks, playlistName: playlist.name };
}

/**
 * Normalize string for comparison (case-insensitive only, preserve all characters)
 */
function normalizeString(str: string): string {
  // Normalize Unicode to handle combining characters (é vs e+´)
  // Then lowercase for case-insensitive comparison
  // Preserve ALL characters including Chinese, Japanese, punctuation, etc.
  return str.normalize('NFC').toLowerCase().trim();
}/**
 * Detect track type (studio/live/remix/featured)
 */
function detectTrackType(track: SpotifyTrack): {
  isLive: boolean;
  isRemix: boolean;
  isFeatured: boolean;
  isStudio: boolean;
} {
  const nameLower = track.name.toLowerCase();
  const albumLower = track.album.toLowerCase();
  
  // Check both track name AND album name for live indicators
  const isLive = /\blive\b|live from|live at|live in|live session/i.test(track.name) ||
                 /\blive\b|live from|live at|live in|live session/i.test(track.album);
  
  // Check both track name AND album name for remix/alternate version indicators
  // Remix includes: remix, remaster, acoustic, orchestra, rock mix, redial, radio edit, etc.
  const isRemix = /\bremix\b|remaster|acoustic|orchestra|\brock mix\b|redial|radio edit|\bmix\b|\bversion\b/i.test(track.name) ||
                  /acoustic versions?|\bremix\b|remaster|deluxe/i.test(track.album);
  
  // Featured: must have feat./ft. in name
  const isFeatured = /\bfeat\.?\b|\bft\.?\b|\bwith\b/i.test(track.name);
  const isStudio = !isLive && !isRemix && !isFeatured;
  
  return { isLive, isRemix, isFeatured, isStudio };
}

/**
 * Detect duplicates and decide which to keep based on user preferences
 */
function detectDuplicates(
  tracks: SpotifyTrack[]
): { kept: Array<SpotifyTrack & { removalDetails?: string }>, removed: Array<SpotifyTrack & { removalDetails: string }> } {
  // Group tracks by normalized name + primary artist
  const groups = new Map<string, SpotifyTrack[]>();
  
  for (const track of tracks) {
    // Determine album type - only differentiate actual different VERSIONS of the song
    // Acoustic/Live/Remix = different versions (keep both)
    // Deluxe/Expanded/Anniversary = same version, just different album edition (remove duplicate)
    const isSpecialVersion = /acoustic|live|remix|remaster/i.test(track.album);
    const albumType = isSpecialVersion ? 'special' : 'studio';
    
    // Group by: track name + artist + album type
    // This treats "China" from "What If" and "China" from "Acoustic Versions" as DIFFERENT songs
    // But treats "Scream Aim Fire" from regular album and "Scream Aim Fire" from deluxe as SAME song
    const baseKey = normalizeString(track.name) + '|' + normalizeString(track.primaryArtist) + '|' + albumType;
    
    // Debug logging for specific tracks
    if (track.name.toLowerCase().includes('na na na') || track.name.toLowerCase().includes('planetary')) {
      console.log(`[DEBUG] Track: "${track.name}" | Artist: "${track.primaryArtist}" | Album: "${track.album}"`);
      console.log(`[DEBUG] Normalized name: "${normalizeString(track.name)}"`);
      console.log(`[DEBUG] Normalized artist: "${normalizeString(track.primaryArtist)}"`);
      console.log(`[DEBUG] Album type: "${albumType}"`);
      console.log(`[DEBUG] Grouping key: "${baseKey}"`);
      console.log('---');
    }
    
    if (!groups.has(baseKey)) {
      groups.set(baseKey, []);
    }
    groups.get(baseKey)!.push(track);
  }
  
  const kept: SpotifyTrack[] = [];
  const removed: SpotifyTrack[] = [];
  
  // Process each group
  for (const [baseKey, groupTracks] of Array.from(groups.entries())) {
    if (groupTracks.length === 1) {
      // No duplicates
      kept.push(groupTracks[0]);
      continue;
    }
    
    // Sort by oldest added date (preserve timeline)
    const sorted = [...groupTracks].sort((a, b) => {
      return a.addedAt.getTime() - b.addedAt.getTime();
    });
    
    // Keep first (oldest), remove all others
    kept.push(sorted[0]);
    for (let i = 1; i < sorted.length; i++) {
      (sorted[i] as any).removalDetails = `Duplicate track, kept oldest (added ${sorted[0].addedAt.toLocaleDateString()})`;
      removed.push(sorted[i] as any);
    }
  }
  
  return { 
    kept: kept as Array<SpotifyTrack & { removalDetails?: string }>, 
    removed: removed as Array<SpotifyTrack & { removalDetails: string }> 
  };
}

/**
 * Analyze playlist for duplicates and unavailable tracks
 */
export async function analyzePlaylist(
  spotify: SpotifyApi,
  playlistUrl: string,
  removeUnavailable: boolean,
  onProgress?: (progress: number, statusMessage?: string) => Promise<void>
): Promise<AnalysisResult> {
  const playlistId = extractPlaylistId(playlistUrl);
  
  // Report: Starting analysis
  if (onProgress) {
    await onProgress(10, 'Fetching playlist tracks...');
  }
  
  const { tracks, playlistName } = await fetchPlaylistTracks(spotify, playlistId);
  
  const originalCount = tracks.length;
  
  // Report: Tracks fetched
  if (onProgress) {
    await onProgress(30, `Analyzing ${originalCount} tracks...`);
  }
  
  // Detect unavailable tracks
  const unavailableTracks = tracks.filter(t => !t.isAvailable);
  const availableTracks = removeUnavailable ? tracks.filter(t => t.isAvailable) : tracks;
  
  // Report: Detecting duplicates
  if (onProgress) {
    await onProgress(45, 'Detecting duplicates...');
  }
  
  // Detect duplicates
  const { kept, removed } = detectDuplicates(availableTracks);
  
  // Report: Analysis complete
  if (onProgress) {
    await onProgress(60, `Found ${removed.length} duplicates and ${unavailableTracks.length} unavailable tracks`);
  }
  
  // Build result with reasons
  const trackInfo: DuplicateInfo[] = [];
  
  // Create sets for faster lookup using unique key (id + addedAt)
  const getTrackKey = (t: SpotifyTrack) => `${t.id}-${t.addedAt.getTime()}`;
  const keptKeys = new Set(kept.map(getTrackKey));
  const removedMap = new Map(removed.map(r => [getTrackKey(r), r]));
  
  for (const track of tracks) {
    if (!track.isAvailable && removeUnavailable) {
      trackInfo.push({
        track,
        reason: 'unavailable',
        kept: false
      });
    } else {
      const trackKey = getTrackKey(track);
      const removedTrack = removedMap.get(trackKey);
      if (removedTrack) {
        trackInfo.push({
          track,
          reason: 'duplicate',
          kept: false,
          removalDetails: removedTrack.removalDetails
        });
      } else {
        trackInfo.push({
          track,
          reason: 'kept',
          kept: true
        });
      }
    }
  }
  
  return {
    originalCount,
    finalCount: kept.length,
    duplicatesRemoved: removed.length,
    unavailableCount: unavailableTracks.length,
    tracks: trackInfo,
    playlistName
  };
}

/**
 * Create a cleaned playlist
 */
export async function createCleanedPlaylist(
  spotify: SpotifyApi,
  originalPlaylistName: string,
  trackIds: string[],
  userId: string,
  slowMode: boolean = false,
  delaySeconds: number = 3,
  onProgress?: (current: number, total: number, statusMessage: string) => Promise<void>,
  onTokenRefresh?: () => Promise<SpotifyApi>,
  jobCreatedAt?: Date,
  jobId?: number,
  resumeFromTrack?: number,
  existingPlaylistId?: string
): Promise<{ id: string; url: string }> {
  let cleanedName = `[CLEAN] ${originalPlaylistName}`;
  let playlist: any;
  
  // Resume case: use existing playlist
  if (existingPlaylistId && resumeFromTrack && resumeFromTrack > 0) {
    console.log(`[createCleanedPlaylist] Resuming job from track ${resumeFromTrack}, using existing playlist ${existingPlaylistId}`);
    await rateLimiter.waitIfNeeded('spotify');
    try {
      playlist = await spotify.playlists.getPlaylist(existingPlaylistId);
      rateLimiter.recordCall('spotify');
    } catch (fetchErr: any) {
      console.warn(`[createCleanedPlaylist] Failed to fetch existing playlist, retrying with fresh token:`, fetchErr?.message);
      // Retry once with a fresh token
      if (onTokenRefresh) {
        spotify = await onTokenRefresh();
      }
      await new Promise(r => setTimeout(r, 2000));
      playlist = await spotify.playlists.getPlaylist(existingPlaylistId);
      rateLimiter.recordCall('spotify');
    }
  } else {
    // New job: create new playlist
    // Check if playlist with this name already exists
    await rateLimiter.waitIfNeeded('spotify');
    const existingPlaylists = await spotify.currentUser.playlists.playlists(50);
    rateLimiter.recordCall('spotify');
    
    const existingNames = new Set(existingPlaylists.items.map(p => p.name));
    
    // If name exists, append a number
    if (existingNames.has(cleanedName)) {
      let counter = 2;
      while (existingNames.has(`${cleanedName} (${counter})`)) {
        counter++;
      }
      cleanedName = `${cleanedName} (${counter})`;
    }
    
    await rateLimiter.waitIfNeeded('spotify');
    
    playlist = await spotify.playlists.createPlaylist(userId, {
      name: cleanedName,
      description: `Cleaned version of "${originalPlaylistName}" - duplicates removed`,
      public: false
    });
    
    rateLimiter.recordCall('spotify');
    
    console.log(`[createCleanedPlaylist] Created new playlist with ID: ${playlist.id}`);
  }
  
  // Validate track IDs one more time before creating URIs
  const isValidSpotifyId = (id: string): boolean => {
    if (!id || typeof id !== 'string') return false;
    // Catch fallback IDs: "unknown-..." becomes "unknown..." after regex replace
    if (id.toLowerCase().startsWith('unknown')) return false;
    if (!/^[a-zA-Z0-9]+$/.test(id)) return false;
    if (id.length < 10 || id.length > 30) return false;
    return true;
  };
  
  const validTrackIds = trackIds.filter(id => {
    const valid = isValidSpotifyId(id);
    if (!valid) {
      console.error(`[createCleanedPlaylist] Invalid track ID detected: "${id}" (type: ${typeof id}, length: ${id?.length || 0})`);
    }
    return valid;
  });
  
  if (validTrackIds.length < trackIds.length) {
    console.warn(`[createCleanedPlaylist] Filtered out ${trackIds.length - validTrackIds.length} invalid track IDs`);
  }
  
  if (validTrackIds.length === 0) {
    throw new Error('No valid track IDs to add to playlist');
  }
  
  // Determine starting point for resume
  let startIndex = (resumeFromTrack && resumeFromTrack > 0) ? resumeFromTrack : 0;
  
  // CRITICAL: Verify actual playlist track count to prevent duplicates
  if (startIndex > 0) {
    try {
      const playlistDetails = await spotify.playlists.getPlaylist(playlist.id);
      const actualTrackCount = (playlistDetails as any).items?.total ?? (playlistDetails as any).tracks?.total ?? 0;
      
      console.log(`[createCleanedPlaylist] Resume checkpoint says ${startIndex} tracks added, playlist actually has ${actualTrackCount} tracks`);
      
      // Use the actual playlist track count as the true resume point
      if (actualTrackCount !== startIndex) {
        console.warn(`[createCleanedPlaylist] Mismatch detected! Adjusting startIndex from ${startIndex} to ${actualTrackCount}`);
        startIndex = actualTrackCount;
      }
      
      // SMART RECOVERY: Verify and fix playlist state if needed
      if (actualTrackCount > 0 && actualTrackCount <= validTrackIds.length) {
        try {
          // Fetch last N tracks to scan for mismatches (up to 100)
          const scanCount = Math.min(actualTrackCount, 100);
          const scanOffset = actualTrackCount - scanCount;
          
          console.log(`[createCleanedPlaylist] Fetching last ${scanCount} tracks for verification...`);
          const playlistItems = await spotify.playlists.getPlaylistItems(
            playlist.id,
            undefined,
            undefined,
            Math.min(scanCount, 50) as 50, // API limit is 50
            scanOffset
          );
          
          // Extract track IDs from playlist
          const actualTracks = playlistItems.items
            .map(item => item.track?.id)
            .filter(id => id) as string[];
          
          // Compare with expected tracks
          let lastMatchIndex = -1;
          for (let i = actualTracks.length - 1; i >= 0; i--) {
            const actualTrackId = actualTracks[i];
            const expectedIndex = scanOffset + i;
            const expectedTrackId = validTrackIds[expectedIndex];
            
            if (actualTrackId === expectedTrackId) {
              lastMatchIndex = expectedIndex;
              console.log(`[createCleanedPlaylist] ✓ Found matching track at position ${lastMatchIndex + 1}`);
              break;
            }
          }
          
          // Check if we need to delete mismatched tracks
          if (lastMatchIndex === actualTrackCount - 1) {
            // All tracks match - perfect!
            console.log(`[createCleanedPlaylist] ✓ Verification passed: All tracks match`);
          } else if (lastMatchIndex >= 0) {
            // Found mismatch - delete tracks after last match
            const deleteCount = actualTrackCount - lastMatchIndex - 1;
            console.warn(`[createCleanedPlaylist] ✗ Verification FAILED: ${deleteCount} mismatched tracks detected`);
            console.log(`[createCleanedPlaylist] Smart recovery: Deleting tracks ${lastMatchIndex + 2} to ${actualTrackCount}`);
            
            // Delete mismatched tracks
            const tracksToDelete = [];
            for (let i = lastMatchIndex + 1; i < actualTrackCount; i++) {
              const trackUri = `spotify:track:${actualTracks[i - scanOffset]}`;
              tracksToDelete.push({ uri: trackUri });
            }
            
            if (tracksToDelete.length > 0) {
              await spotify.playlists.removeItemsFromPlaylist(playlist.id, { tracks: tracksToDelete } as any);
              console.log(`[createCleanedPlaylist] ✓ Deleted ${tracksToDelete.length} mismatched tracks`);
              
              // Update startIndex to resume from last match + 1
              startIndex = lastMatchIndex + 1;
              console.log(`[createCleanedPlaylist] Resuming from track ${startIndex + 1}`);
            }
          } else {
            // No matching tracks found in scan window - this is bad
            console.error(`[createCleanedPlaylist] ✗ CRITICAL: No matching tracks found in last ${scanCount} tracks`);
            console.error(`[createCleanedPlaylist] Playlist may have been completely modified. Continuing from actualTrackCount.`);
            // Continue anyway - actualTrackCount is still the safest guess
          }
        } catch (verifyError) {
          console.warn(`[createCleanedPlaylist] Smart recovery failed:`, verifyError);
          console.log(`[createCleanedPlaylist] Continuing with actualTrackCount: ${actualTrackCount}`);
          // CRITICAL: Use actualTrackCount as startIndex when verification fails
          startIndex = actualTrackCount;
          console.log(`[createCleanedPlaylist] Updated startIndex to ${startIndex}`);
        }
      }
      
      console.log(`[createCleanedPlaylist] Resuming from track ${startIndex}/${validTrackIds.length}`);
    } catch (error) {
      console.error(`[createCleanedPlaylist] Failed to verify playlist track count:`, error);
      console.log(`[createCleanedPlaylist] Continuing with checkpoint value: ${startIndex}`);
    }
  } else {
    console.log(`[createCleanedPlaylist] Adding ${validTrackIds.length} tracks to playlist "${cleanedName}"`);
  }
  
  // Add tracks one-by-one as fast as possible, only pause on actual rate limit errors
    for (let i = startIndex; i < validTrackIds.length; i++) {
      const trackId = validTrackIds[i];
      const uri = `spotify:track:${trackId}`;
      
      let retries = 0;
      let success = false;
      const FIVE_DAYS_MS = 5 * 24 * 60 * 60 * 1000;
      const trackStart = Date.now();
      
      // Infinite retry until success or 5-day timeout
      while (!success) {
        // Check if job has exceeded 5-day timeout
        if (jobCreatedAt) {
          const jobAge = Date.now() - jobCreatedAt.getTime();
          if (jobAge > FIVE_DAYS_MS) {
            throw new Error('Job timed out after 5 days');
          }
        }
        try {
          // No proactive rate limiting - add track immediately
          const apiStart = Date.now();
          await spotify.playlists.addItemsToPlaylist(playlist.id, [uri]);
          const apiMs = Date.now() - apiStart;
          success = true;
          
          if ((i + 1) % 100 === 0 || (i + 1) === validTrackIds.length) {
            console.log(`[createCleanedPlaylist] Added ${i + 1}/${validTrackIds.length} tracks (api=${apiMs}ms, total_per_track=${Date.now()-trackStart}ms)`);
          } else if (apiMs > 2000) {
            console.warn(`[createCleanedPlaylist] SLOW API call track ${i + 1}: ${apiMs}ms`);
          }
          
          // Add delay after successful track addition (if slowMode enabled)
          if (slowMode && delaySeconds > 0 && i < validTrackIds.length - 1) {
            await new Promise(resolve => setTimeout(resolve, delaySeconds * 1000));
          }
          
          // Save checkpoint every 100 tracks (optimized for performance)
          // On resume, we verify actual playlist state, so larger intervals are safe
          if (jobId && ((i + 1) % 100 === 0 || (i + 1) === validTrackIds.length)) {
            const { updateJobProgress } = await import('./db');
            const dbStart = Date.now();
            // Retry checkpoint write once on failure (handles transient DB connection drops)
            let checkpointSaved = false;
            for (let attempt = 0; attempt < 2; attempt++) {
              try {
                await updateJobProgress(jobId, {
                  resumeFromTrack: i + 1,
                  cleanedPlaylistId: playlist.id
                });
                checkpointSaved = true;
                break;
              } catch (dbErr: any) {
                if (attempt === 0) {
                  console.warn(`[createCleanedPlaylist] Checkpoint write failed at track ${i + 1}, retrying... (${dbErr?.message})`);
                  await new Promise(r => setTimeout(r, 1000));
                } else {
                  console.error(`[createCleanedPlaylist] Checkpoint write failed permanently at track ${i + 1}: ${dbErr?.message}`);
                }
              }
            }
            const dbMs = Date.now() - dbStart;
            if (checkpointSaved) {
              console.log(`[createCleanedPlaylist] Checkpoint saved at track ${i + 1} (db=${dbMs}ms)`);
            }
          }
          
          // Report progress after adding track
          if (onProgress) {
            const statusMsg = `Adding track ${i + 1}/${validTrackIds.length}...`;
            const progressStart = Date.now();
            await onProgress(i + 1, validTrackIds.length, statusMsg);
            const progressMs = Date.now() - progressStart;
            if (progressMs > 1000) {
              console.warn(`[createCleanedPlaylist] SLOW onProgress track ${i + 1}: ${progressMs}ms (total_per_track=${Date.now()-trackStart}ms)`);
            }
          }
        } catch (error: any) {
          retries++;
          const errorMsg = error?.message || String(error);
          
          // Handle token expiration - try to refresh and retry immediately
          if (errorMsg.includes('expired token') || errorMsg.includes('Bad or expired token')) {
            console.log(`[createCleanedPlaylist] Token expired (attempt ${retries + 1}), attempting refresh...`);
            
            // Log token expiration error
            if (jobId) {
              await logError({
                jobId,
                trackNumber: i + 1,
                errorType: 'token_expired',
                errorMessage: errorMsg,
                retryAttempt: retries,
              });
            }
            
            if (onTokenRefresh) {
              try {
                if (onProgress) {
                  await onProgress(i + 1, validTrackIds.length, 'Token expired, refreshing...');
                }
                spotify = await onTokenRefresh();
                console.log(`[createCleanedPlaylist] Token refreshed successfully, retrying track ${i + 1} immediately`);
                // Reset retry counter after successful token refresh
                retries = 0;
                // Retry immediately without delay
                continue;
              } catch (refreshError) {
                console.error(`[createCleanedPlaylist] Token refresh failed:`, refreshError);
                // Don't throw - fall through to 2-minute retry delay
              }
            }
            // If refresh failed or not available, fall through to 2-minute retry
          }
          
          // Handle rate limiting - exponential backoff
          if (errorMsg.includes('rate limit') || errorMsg.includes('Too Many Requests') || error?.status === 429) {
            // Exponential backoff: 1s, 2s, 4s, 8s, 16s, 32s, 60s (max)
            const backoffSeconds = Math.min(Math.pow(2, retries), 60);
            console.log(`[createCleanedPlaylist] Rate limit hit (retry ${retries + 1}), waiting ${backoffSeconds}s...`);
            console.log(`[createCleanedPlaylist] Track ${i + 1}/${validTrackIds.length}: Rate limit exceeded`);
            
            // Log rate limit error
            if (jobId) {
              await logError({
                jobId,
                trackNumber: i + 1,
                errorType: 'rate_limit',
                errorMessage: errorMsg,
                retryAttempt: retries,
              });
            }
            // Fall through to standard 2-minute retry below
          }
          
          console.error(`[createCleanedPlaylist] Error adding track ${i + 1} (attempt ${retries + 1}):`, error);
          console.error(`[createCleanedPlaylist] Failed URI: ${uri}`);
          
          // Log general API error
          if (jobId) {
            await logError({
              jobId,
              trackNumber: i + 1,
              errorType: 'api_error',
              errorMessage: errorMsg,
              retryAttempt: retries,
            });
          }
          
          // Calculate retry delay based on error type
          let retryDelaySeconds = 30; // Default 30s for general errors
          
          // Use exponential backoff for rate limits, but respect Retry-After header if present
          if (errorMsg.includes('rate limit') || errorMsg.includes('Too Many Requests') || error?.status === 429) {
            // Check if Spotify provided a Retry-After header
            const retryAfter = error?.headers?.['retry-after'] || error?.response?.headers?.['retry-after'];
            
            if (retryAfter) {
              // Retry-After can be either seconds (number) or HTTP date (string)
              const retryAfterSeconds = parseInt(retryAfter, 10);
              if (!isNaN(retryAfterSeconds)) {
                retryDelaySeconds = retryAfterSeconds;
                console.log(`[createCleanedPlaylist] Spotify Retry-After header: ${retryAfterSeconds}s`);
                
                // Record rate limit in rate limiter for status tracking
                const { rateLimiter } = await import('./rateLimiter');
                rateLimiter.recordRateLimit('spotify', retryAfterSeconds);
              }
            } else {
              // Detect 24-hour rate limit timeout
              // If we've retried multiple times and still hitting rate limits, assume 24-hour timeout
              if (retries >= 5) {
                console.log(`[createCleanedPlaylist] Detected 24-hour rate limit timeout after ${retries} retries.`);
                
                // Record 24-hour cooldown for status tracking
                const { rateLimiter } = await import('./rateLimiter');
                rateLimiter.recordRateLimit('spotify', 24 * 60 * 60);
                
                // Throw special error to trigger job-level retry with 24-hour delay
                throw new Error('RATE_LIMIT_24H: Spotify 24-hour rate limit detected. Job will auto-retry in 24 hours.');
              } else {
                // Fallback to exponential backoff if no Retry-After header
                retryDelaySeconds = Math.min(Math.pow(2, retries), 60);
                console.log(`[createCleanedPlaylist] No Retry-After header, using exponential backoff: ${retryDelaySeconds}s`);
              }
            }
          }
          
          const retryDelayMs = retryDelaySeconds * 1000;
          
          // Format time string and status message
          let timeStr: string;
          let statusMsg: string;
          
          if (retryDelaySeconds >= 24 * 60 * 60) {
            // 24-hour timeout - show exact resume time
            const resumeTime = new Date(Date.now() + retryDelayMs);
            const resumeTimeStr = resumeTime.toLocaleString('en-US', {
              month: 'short',
              day: 'numeric',
              hour: 'numeric',
              minute: '2-digit',
              hour12: true
            });
            timeStr = '24 hours';
            statusMsg = `24-hour rate limit detected. Will auto-resume at ${resumeTimeStr}`;
            console.log(`[createCleanedPlaylist] Job will auto-resume at ${resumeTimeStr}`);
          } else {
            // Short retry - show countdown
            const minutes = Math.floor(retryDelaySeconds / 60);
            const seconds = retryDelaySeconds % 60;
            timeStr = minutes > 0 ? `${minutes}m ${seconds}s` : `${seconds}s`;
            statusMsg = `Retrying in ${timeStr}...`;
          }
          
          // Show retry message once (client will handle countdown for short retries)
          if (onProgress) {
            await onProgress(i + 1, validTrackIds.length, statusMsg);
          }
          
          console.log(`[createCleanedPlaylist] Waiting ${timeStr} before retry...`);
          await new Promise(resolve => setTimeout(resolve, retryDelayMs));
        }
      }
    }
    console.log(`[createCleanedPlaylist] Complete: ${validTrackIds.length} tracks added`);
  
  return {
    id: playlist.id,
    url: playlist.external_urls.spotify
  };
}

/**
 * Get current user's Spotify ID
 */
export async function getCurrentUserId(spotify: SpotifyApi): Promise<string> {
  await rateLimiter.waitIfNeeded('spotify');
  const user = await spotify.currentUser.profile();
  rateLimiter.recordCall('spotify');
  return user.id;
}
