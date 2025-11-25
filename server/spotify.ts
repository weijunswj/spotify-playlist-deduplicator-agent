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
  
  return { tracks, playlistName: playlist.name };
}

/**
 * Normalize string for comparison (lowercase, remove special chars)
 */
function normalizeString(str: string): string {
  return str.toLowerCase().replace(/[^a-z0-9]/g, '');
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
  const isLive = /\blive\b|live from|live at|live in|live session/i.test(track.name);
  const isRemix = /\bremix\b|remaster/i.test(track.name);
  // Featured: must have feat./ft. in name OR multiple artists (but prioritize name check)
  const isFeatured = /\bfeat\.?\b|\bft\.?\b|\bwith\b/i.test(track.name);
  const isStudio = !isLive && !isRemix && !isFeatured;
  
  return { isLive, isRemix, isFeatured, isStudio };
}

/**
 * Detect duplicates and decide which to keep based on user preferences
 */
function detectDuplicates(
  tracks: SpotifyTrack[],
  options: {
    keepLive: boolean;
    keepFeatured: boolean;
    keepRemix: boolean;
  }
): { kept: Array<SpotifyTrack & { removalDetails?: string }>, removed: Array<SpotifyTrack & { removalDetails: string }> } {
  // Group tracks by normalized name + primary artist
  const groups = new Map<string, SpotifyTrack[]>();
  
  for (const track of tracks) {
    // Normalize track name: remove parentheses/brackets content, live/remix/featured indicators
    let baseName = track.name;
    // Remove content in parentheses and brackets
    baseName = baseName.replace(/\s*[\(\[].*?[\)\]]/g, '');
    // Remove everything after / (collaborations like "Numb / Encore")
    baseName = baseName.replace(/\s*\/\s*.*$/i, '');
    // Remove dash followed by text containing remix/live/feat keywords
    if (/\s*-\s*.*\b(live|remix|remaster|feat|ft|with|featuring)\b/i.test(baseName)) {
      baseName = baseName.replace(/\s*-\s*.*$/i, '');
    }
    baseName = baseName.trim();
    
    const baseKey = normalizeString(baseName) + '|' + normalizeString(track.primaryArtist);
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
    
    // Sort by added_at (oldest first)
    const sorted = [...groupTracks].sort((a, b) => a.addedAt.getTime() - b.addedAt.getTime());
    
    // Categorize tracks
    const studios: SpotifyTrack[] = [];
    const lives: SpotifyTrack[] = [];
    const remixes: SpotifyTrack[] = [];
    const featureds: SpotifyTrack[] = [];
    
    for (const track of sorted) {
      const type = detectTrackType(track);
      if (type.isLive) lives.push(track);
      else if (type.isRemix) remixes.push(track);
      else if (type.isFeatured) featureds.push(track);
      else studios.push(track);
    }
    
    // Always keep 1 studio version (oldest)
    if (studios.length > 0) {
      kept.push(studios[0]);
      for (let i = 1; i < studios.length; i++) {
        (studios[i] as any).removalDetails = `Duplicate studio version, kept oldest (added ${studios[0].addedAt.toLocaleDateString()})`;
        removed.push(studios[i] as any);
      }
    } else if (groupTracks.length > 0) {
      // No studio version, keep oldest overall
      kept.push(sorted[0]);
    }
    
    // Keep 1 live version if option enabled
    if (options.keepLive && lives.length > 0) {
      kept.push(lives[0]);
      for (let i = 1; i < lives.length; i++) {
        (lives[i] as any).removalDetails = `Duplicate live version, kept oldest live (added ${lives[0].addedAt.toLocaleDateString()})`;
        removed.push(lives[i] as any);
      }
    } else {
      for (const live of lives) {
        (live as any).removalDetails = `Live version removed (keep live versions not enabled)`;
        removed.push(live as any);
      }
    }
    
    // Keep 1 featured version if option enabled
    if (options.keepFeatured && featureds.length > 0) {
      kept.push(featureds[0]);
      for (let i = 1; i < featureds.length; i++) {
        (featureds[i] as any).removalDetails = `Duplicate featured version, kept oldest featured (added ${featureds[0].addedAt.toLocaleDateString()})`;
        removed.push(featureds[i] as any);
      }
    } else {
      for (const featured of featureds) {
        (featured as any).removalDetails = `Featured collaboration removed (keep featured not enabled)`;
        removed.push(featured as any);
      }
    }
    
    // Keep 1 remix if option enabled
    if (options.keepRemix && remixes.length > 0) {
      kept.push(remixes[0]);
      for (let i = 1; i < remixes.length; i++) {
        (remixes[i] as any).removalDetails = `Duplicate remix, kept oldest remix (added ${remixes[0].addedAt.toLocaleDateString()})`;
        removed.push(remixes[i] as any);
      }
    } else {
      for (const remix of remixes) {
        (remix as any).removalDetails = `Remix removed (keep remixes not enabled)`;
        removed.push(remix as any);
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
  options: {
    keepLive: boolean;
    keepFeatured: boolean;
    keepRemix: boolean;
  } = { keepLive: false, keepFeatured: false, keepRemix: false }
): Promise<AnalysisResult> {
  const playlistId = extractPlaylistId(playlistUrl);
  const { tracks, playlistName } = await fetchPlaylistTracks(spotify, playlistId);
  
  const originalCount = tracks.length;
  
  // Detect unavailable tracks
  const unavailableTracks = tracks.filter(t => !t.isAvailable);
  const availableTracks = removeUnavailable ? tracks.filter(t => t.isAvailable) : tracks;
  
  // Detect duplicates with user options
  const { kept, removed } = detectDuplicates(availableTracks, options);
  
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
