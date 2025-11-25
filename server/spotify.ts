/**
 * Spotify Service
 * Handles Spotify API interactions with rate limiting
 */

import { SpotifyApi } from '@spotify/web-api-ts-sdk';
import { rateLimiter } from './rateLimiter';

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
  await rateLimiter.waitIfNeeded('spotify');
  
  const playlist = await spotify.playlists.getPlaylist(playlistId);
  rateLimiter.recordCall('spotify');
  
  const tracks: SpotifyTrack[] = [];
  let offset = 0;
  const limit = 50; // Max allowed by SDK
  
  while (true) {
    await rateLimiter.waitIfNeeded('spotify');
    
    const response = await spotify.playlists.getPlaylistItems(playlistId, undefined, undefined, limit, offset);
    rateLimiter.recordCall('spotify');
    
    for (const item of response.items) {
      if (!item.track || item.track.type !== 'track') continue;
      
      const track = item.track;
      const artists = track.artists.map(a => a.name);
      
      tracks.push({
        id: track.id,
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
  
  return { tracks, playlistName: playlist.name };
}

/**
 * Normalize string for comparison (lowercase, remove special chars)
 */
function normalizeString(str: string): string {
  return str.toLowerCase().replace(/[^a-z0-9]/g, '');
}

/**
 * Detect duplicate tracks with customizable preference
 */
export function detectDuplicates(
  tracks: SpotifyTrack[], 
  preference: 'featured' | 'solo' | 'album' = 'featured'
): {
  kept: Array<SpotifyTrack & { removalDetails?: string }>;
  removed: Array<SpotifyTrack & { removalDetails: string }>;
} {
  const seen = new Map<string, SpotifyTrack>();
  const kept: SpotifyTrack[] = [];
  const removed: SpotifyTrack[] = [];
  
  // Sort by added_at (oldest first)
  const sorted = [...tracks].sort((a, b) => a.addedAt.getTime() - b.addedAt.getTime());
  
  for (const track of sorted) {
    const key = normalizeString(track.name) + '|' + normalizeString(track.primaryArtist);
    const existing = seen.get(key);
    
    if (!existing) {
      // First occurrence
      seen.set(key, track);
      kept.push(track);
    } else {
      // Duplicate found - apply preference logic
      let shouldReplace = false;
      let removalReason = '';
      
      if (preference === 'featured') {
        // Prefer more artists (featured versions)
        if (track.artists.length > existing.artists.length) {
          shouldReplace = true;
          removalReason = `Solo version (${existing.artists.length} artist), kept featured with ${track.artists.length} artists`;
        } else if (track.artists.length < existing.artists.length) {
          removalReason = `Solo version (${track.artists.length} artist), kept featured with ${existing.artists.length} artists`;
        } else if (track.albumType === 'album' && existing.albumType === 'single') {
          shouldReplace = true;
          removalReason = `Single version, kept album version`;
        } else {
          removalReason = `Duplicate, kept older version (added ${existing.addedAt.toLocaleDateString()})`;
        }
      } else if (preference === 'solo') {
        // Prefer fewer artists (solo versions)
        if (track.artists.length < existing.artists.length) {
          shouldReplace = true;
          removalReason = `Featured version (${existing.artists.length} artists), kept solo version`;
        } else if (track.artists.length > existing.artists.length) {
          removalReason = `Featured version (${track.artists.length} artists), kept solo version`;
        } else if (track.albumType === 'album' && existing.albumType === 'single') {
          shouldReplace = true;
          removalReason = `Single version, kept album version`;
        } else {
          removalReason = `Duplicate, kept older version (added ${existing.addedAt.toLocaleDateString()})`;
        }
      } else { // 'album'
        // Prefer album versions
        if (track.albumType === 'album' && existing.albumType === 'single') {
          shouldReplace = true;
          removalReason = `Single version, kept album version`;
        } else if (track.albumType === 'single' && existing.albumType === 'album') {
          removalReason = `Single version, kept album version`;
        } else {
          removalReason = `Duplicate, kept older version (added ${existing.addedAt.toLocaleDateString()})`;
        }
      }
      
      if (shouldReplace) {
        // Replace existing with new track
        const index = kept.indexOf(existing);
        if (index !== -1) {
          kept[index] = track;
          (existing as any).removalDetails = removalReason;
          removed.push(existing as any);
          seen.set(key, track);
        }
      } else {
        // Keep existing
        (track as any).removalDetails = removalReason;
        removed.push(track as any);
      }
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
  duplicatePreference: 'featured' | 'solo' | 'album' = 'featured'
): Promise<AnalysisResult> {
  const playlistId = extractPlaylistId(playlistUrl);
  const { tracks, playlistName } = await fetchPlaylistTracks(spotify, playlistId);
  
  const originalCount = tracks.length;
  
  // Detect unavailable tracks
  const unavailableTracks = tracks.filter(t => !t.isAvailable);
  const availableTracks = removeUnavailable ? tracks.filter(t => t.isAvailable) : tracks;
  
  // Detect duplicates with user preference
  const { kept, removed } = detectDuplicates(availableTracks, duplicatePreference);
  
  // Build result with reasons
  const trackInfo: DuplicateInfo[] = [];
  
  for (const track of tracks) {
    if (!track.isAvailable && removeUnavailable) {
      trackInfo.push({
        track,
        reason: 'unavailable',
        kept: false
      });
    } else {
      const removedTrack = removed.find(r => r.id === track.id);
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
  userId: string
): Promise<{ id: string; url: string }> {
  const cleanedName = `[CLEAN] ${originalPlaylistName}`;
  
  await rateLimiter.waitIfNeeded('spotify');
  
  const playlist = await spotify.playlists.createPlaylist(userId, {
    name: cleanedName,
    description: `Cleaned version of "${originalPlaylistName}" - duplicates removed`,
    public: false
  });
  
  rateLimiter.recordCall('spotify');
  
  // Add tracks in batches of 100
  const batchSize = 100;
  for (let i = 0; i < trackIds.length; i += batchSize) {
    const batch = trackIds.slice(i, i + batchSize);
    const uris = batch.map(id => `spotify:track:${id}`);
    
    await rateLimiter.waitIfNeeded('spotify');
    await spotify.playlists.addItemsToPlaylist(playlist.id, uris);
    rateLimiter.recordCall('spotify');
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
