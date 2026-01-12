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
  
  return {
    id: profile.id,
    displayName: profile.display_name,
    email: profile.email,
    imageUrl: profile.images?.[0]?.url || null,
    country: profile.country,
    product: profile.product
  };
}

/**
 * Get user's playlists
 */
export async function getUserPlaylists(accessToken: string) {
  const spotify = createSpotifyClient(accessToken);
  const playlists = await spotify.currentUser.playlists.playlists(50);
  
  return playlists.items.map(playlist => ({
    id: playlist.id,
    name: playlist.name,
    trackCount: playlist.tracks?.total || 0,
    owner: playlist.owner.display_name,
    imageUrl: playlist.images[0]?.url || null
  }));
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
  
  while (true) {
    const response = await spotify.playlists.getPlaylistItems(playlistId, undefined, undefined, limit, offset);
    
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
    
    if (!response.next) break;
    offset += limit;
  }
  
  const totalDuration = Date.now() - fetchStartTime;
  console.log(`[fetchPlaylistTracks] Fetched ${tracks.length} tracks in ${totalDuration}ms (${(totalDuration/1000).toFixed(1)}s)`);
  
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
  onProgress?: (progress: number) => Promise<void>
): Promise<AnalysisResult> {
  const playlistId = extractPlaylistId(playlistUrl);
  const { tracks, playlistName } = await fetchPlaylistTracks(spotify, playlistId);
  
  const originalCount = tracks.length;
  
  // Detect unavailable tracks
  const unavailableTracks = tracks.filter(t => !t.isAvailable);
  const availableTracks = removeUnavailable ? tracks.filter(t => t.isAvailable) : tracks;
  
  // Report progress: 50% for fetching tracks
  if (onProgress) {
    await onProgress(50);
  }
  
  // Detect duplicates
  const { kept, removed } = detectDuplicates(availableTracks);
  
  // Report progress: 75% for duplicate detection
  if (onProgress) {
    await onProgress(75);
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
  jobId?: number
): Promise<{ id: string; url: string }> {
  let cleanedName = `[CLEAN] ${originalPlaylistName}`;
  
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
  
  const playlist = await spotify.playlists.createPlaylist(userId, {
    name: cleanedName,
    description: `Cleaned version of "${originalPlaylistName}" - duplicates removed`,
    public: false
  });
  
  rateLimiter.recordCall('spotify');
  
  console.log(`[createCleanedPlaylist] Created playlist with ID: ${playlist.id}`);
  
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
  
  console.log(`[createCleanedPlaylist] Adding ${validTrackIds.length} tracks to playlist "${cleanedName}" (slowMode: ${slowMode})`);
  
  if (slowMode) {
    // Slow mode: Add 1 track per API call with custom delay
    console.log(`[createCleanedPlaylist] Slow mode enabled: adding 1 track per call with ${delaySeconds}s delay`);
    for (let i = 0; i < validTrackIds.length; i++) {
      const trackId = validTrackIds[i];
      const uri = `spotify:track:${trackId}`;
      
      let retries = 0;
      let success = false;
      const FIVE_DAYS_MS = 5 * 24 * 60 * 60 * 1000;
      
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
          const waitTime = await rateLimiter.waitIfNeeded('spotify');
          if (waitTime > 1000 && onProgress) {
            // Show rate limit wait message if waiting more than 1 second
            const waitSeconds = Math.ceil(waitTime / 1000);
            await onProgress(i, validTrackIds.length, `Waiting for rate limit (${waitSeconds}s)...`);
          }
          await spotify.playlists.addItemsToPlaylist(playlist.id, [uri]);
          rateLimiter.recordCall('spotify');
          success = true;
          
          if ((i + 1) % 10 === 0) {
            console.log(`[createCleanedPlaylist] Added ${i + 1}/${validTrackIds.length} tracks`);
          }
          
          // Custom delay between tracks (except for last track)
          if (i < validTrackIds.length - 1 && delaySeconds > 0) {
            // Show countdown during delay
            for (let countdown = delaySeconds; countdown > 0; countdown--) {
              if (onProgress) {
                const statusMsg = `Waiting for rate limit (${countdown}s)...`;
                await onProgress(i + 1, validTrackIds.length, statusMsg);
              }
              await new Promise(resolve => setTimeout(resolve, 1000));
            }
          }
          
          // Report progress after adding track
          if (onProgress) {
            const statusMsg = `Adding track ${i + 2}/${validTrackIds.length}...`;
            await onProgress(i + 1, validTrackIds.length, statusMsg);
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
                  await onProgress(i, validTrackIds.length, 'Token expired, refreshing...');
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
          
          // Handle rate limiting - use standard 2-minute retry like other errors
          // (Rate limits typically recover within minutes, so 2-min retry is appropriate)
          if (errorMsg.includes('rate limit') || errorMsg.includes('Too Many Requests') || error?.status === 429) {
            console.log(`[createCleanedPlaylist] Rate limit hit (retry ${retries + 1}), waiting 2 minutes...`);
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
          
          // Always retry with 2-minute delay (no max attempts)
          const retryDelayMs = 120000; // 2 minutes
          
          // Show countdown during 2-minute retry delay (update every second)
          for (let countdown = 120; countdown > 0; countdown--) {
            if (onProgress) {
              const minutes = Math.floor(countdown / 60);
              const seconds = countdown % 60;
              const timeStr = minutes > 0 ? `${minutes}m ${seconds}s` : `${seconds}s`;
              const statusMsg = `Retrying in ${timeStr}...`;
              await onProgress(i, validTrackIds.length, statusMsg);
            }
            await new Promise(resolve => setTimeout(resolve, 1000)); // Update every second
          }
        }
      }
    }
    console.log(`[createCleanedPlaylist] Slow mode complete: ${validTrackIds.length} tracks added`);
  } else {
    // Fast mode: Add tracks in batches of 100
    const batchSize = 100;
    for (let i = 0; i < validTrackIds.length; i += batchSize) {
      const batch = validTrackIds.slice(i, i + batchSize);
      const uris = batch.map(id => `spotify:track:${id}`);
      
      const batchNum = Math.floor(i / batchSize) + 1;
      console.log(`[createCleanedPlaylist] Adding batch ${batchNum} (${batch.length} tracks)`);
      
      try {
        await rateLimiter.waitIfNeeded('spotify');
        await spotify.playlists.addItemsToPlaylist(playlist.id, uris);
        rateLimiter.recordCall('spotify');
        
        // Report progress
        if (onProgress) {
          const tracksAdded = Math.min(i + batchSize, validTrackIds.length);
          const statusMsg = `Adding tracks in batch mode: ${tracksAdded}/${validTrackIds.length}...`;
          await onProgress(tracksAdded, validTrackIds.length, statusMsg);
        }
        
        console.log(`[createCleanedPlaylist] Batch ${batchNum} added successfully`);
      } catch (error) {
        console.error(`[createCleanedPlaylist] Error adding batch ${batchNum}:`, error);
        throw error;
      }
    }
  }
  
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
