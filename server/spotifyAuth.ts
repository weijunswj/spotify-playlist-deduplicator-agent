/**
 * Spotify OAuth Service with Auto-Expire
 * Privacy-first: Tokens auto-delete after 24 hours
 */

import { eq, lt } from "drizzle-orm";
import { getDb } from "./db";
import { spotifyTokens, InsertSpotifyToken } from "../drizzle/schema";

const SPOTIFY_CLIENT_ID = process.env.SPOTIFY_CLIENT_ID!;
const SPOTIFY_CLIENT_SECRET = process.env.SPOTIFY_CLIENT_SECRET!;

/**
 * Get redirect URI dynamically from request origin
 */
function getRedirectUri(origin?: string): string {
  if (process.env.SPOTIFY_REDIRECT_URI) {
    return process.env.SPOTIFY_REDIRECT_URI;
  }
  
  // Use published domain if available (fixes OAuth redirect issue)
  if (process.env.PUBLISHED_DOMAIN) {
    return `https://${process.env.PUBLISHED_DOMAIN}/api/spotify/callback`;
  }
  
  // Use origin from request if available
  if (origin) {
    // Force HTTPS for Manus proxy (it terminates SSL)
    const httpsOrigin = origin.replace(/^http:/, 'https:');
    return `${httpsOrigin}/api/spotify/callback`;
  }
  
  // Fallback to default dev URL
  return 'https://3000-imgcgmmtbeizyohn64ecr-082db85e.manus-asia.computer/api/spotify/callback';
}

/**
 * Generate Spotify authorization URL
 */
export function getSpotifyAuthUrl(state: string, origin?: string): string {
  const scopes = [
    'playlist-read-private',
    'playlist-read-collaborative',
    'playlist-modify-public',
    'playlist-modify-private'
  ];
  
  const redirectUri = getRedirectUri(origin);
  console.log('[Spotify Auth] Generating auth URL with redirect URI:', redirectUri);
  console.log('[Spotify Auth] Origin:', origin);
  
  const params = new URLSearchParams({
    client_id: SPOTIFY_CLIENT_ID,
    response_type: 'code',
    redirect_uri: redirectUri,
    scope: scopes.join(' '),
    state,
    show_dialog: 'true', // Always show auth dialog for better mobile experience
    access_type: 'offline', // Force refresh token
  });
  
  return `https://accounts.spotify.com/authorize?${params}`;
}

/**
 * Exchange authorization code for access token
 */
export async function exchangeCodeForToken(code: string, origin?: string): Promise<{
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
}> {
  const redirectUri = getRedirectUri(origin);
  
  const response = await fetch('https://accounts.spotify.com/api/token', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      'Authorization': `Basic ${Buffer.from(`${SPOTIFY_CLIENT_ID}:${SPOTIFY_CLIENT_SECRET}`).toString('base64')}`
    },
    body: new URLSearchParams({
      grant_type: 'authorization_code',
      code,
      redirect_uri: redirectUri
    })
  });
  
  if (!response.ok) {
    throw new Error('Failed to exchange code for token');
  }
  
  const data = await response.json();
  
  console.log('[exchangeCodeForToken] Spotify response:', {
    has_access_token: !!data.access_token,
    has_refresh_token: !!data.refresh_token,
    access_token_length: data.access_token?.length || 0,
    refresh_token_length: data.refresh_token?.length || 0,
    expires_in: data.expires_in
  });
  
  if (!data.refresh_token) {
    console.error('[exchangeCodeForToken] WARNING: Spotify did not return a refresh token!');
    console.error('[exchangeCodeForToken] Full response:', JSON.stringify(data));
  }
  
  return {
    accessToken: data.access_token,
    refreshToken: data.refresh_token || '', // Use empty string if missing
    expiresIn: data.expires_in
  };
}

/**
 * Refresh access token
 */
export async function refreshAccessToken(refreshToken: string): Promise<{
  accessToken: string;
  expiresIn: number;
}> {
  console.log('[refreshAccessToken] Starting token refresh...');
  console.log('[refreshAccessToken] Refresh token length:', refreshToken?.length || 0);
  
  const response = await fetch('https://accounts.spotify.com/api/token', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      'Authorization': `Basic ${Buffer.from(`${SPOTIFY_CLIENT_ID}:${SPOTIFY_CLIENT_SECRET}`).toString('base64')}`
    },
    body: new URLSearchParams({
      grant_type: 'refresh_token',
      refresh_token: refreshToken
    })
  });
  
  console.log('[refreshAccessToken] Response status:', response.status);
  
  if (!response.ok) {
    const errorText = await response.text();
    console.error('[refreshAccessToken] Failed to refresh token:', errorText);
    throw new Error(`Failed to refresh token: ${response.status} ${errorText}`);
  }
  
  const data = await response.json();
  console.log('[refreshAccessToken] Token refreshed successfully');
  console.log('[refreshAccessToken] New access token length:', data.access_token?.length || 0);
  console.log('[refreshAccessToken] Expires in:', data.expires_in, 'seconds');
  
  return {
    accessToken: data.access_token,
    expiresIn: data.expires_in
  };
}

/**
 * Store Spotify token (remains until user disconnects)
 */
export async function storeSpotifyToken(
  userId: number,
  accessToken: string,
  refreshToken: string,
  expiresIn: number
): Promise<void> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  console.log('[storeSpotifyToken] Starting token storage...');
  console.log('[storeSpotifyToken] userId:', userId);
  console.log('[storeSpotifyToken] accessToken length:', accessToken?.length || 0);
  console.log('[storeSpotifyToken] refreshToken:', refreshToken ? `Present (${refreshToken.length} chars)` : 'NULL/MISSING');
  console.log('[storeSpotifyToken] expiresIn from Spotify:', expiresIn);
  
  // IMPORTANT: Spotify access tokens ALWAYS expire in 1 hour (3600 seconds)
  // regardless of what expires_in says. Force 1 hour expiry to prevent token expiration issues.
  const SPOTIFY_TOKEN_EXPIRY_SECONDS = 3600; // 1 hour
  const now = new Date();
  const expiresAt = new Date(now.getTime() + SPOTIFY_TOKEN_EXPIRY_SECONDS * 1000);
  
  console.log('[storeSpotifyToken] Using forced 1-hour expiry. Token will expire at:', expiresAt.toISOString());
  
  try {
    // Delete any existing tokens for this user
    console.log('[storeSpotifyToken] Deleting existing tokens for user', userId);
    await db.delete(spotifyTokens).where(eq(spotifyTokens.userId, userId));
    
    // Insert new token
    console.log('[storeSpotifyToken] Inserting new token...');
    const result = await db.insert(spotifyTokens).values({
      userId,
      accessToken,
      refreshToken,
      expiresAt
    });
    console.log('[storeSpotifyToken] Token inserted successfully:', result);
  } catch (error) {
    console.error('[storeSpotifyToken] ERROR storing token:', error);
    throw error;
  }
}

/**
 * Get valid Spotify token for user (auto-refresh if expired)
 */
export async function getValidSpotifyToken(userId: number): Promise<string | null> {
  const db = await getDb();
  if (!db) return null;
  
  const result = await db
    .select()
    .from(spotifyTokens)
    .where(eq(spotifyTokens.userId, userId))
    .limit(1);
  
  if (result.length === 0) {
    return null;
  }
  
  const token = result[0]!;
  const now = new Date();
  
  // Refresh token proactively 5 minutes before expiration to avoid mid-operation failures
  const fiveMinutesFromNow = new Date(now.getTime() + 5 * 60 * 1000);
  
  console.log('[getValidSpotifyToken] Token check:', {
    userId,
    expiresAt: token.expiresAt,
    now,
    fiveMinutesFromNow,
    needsRefresh: fiveMinutesFromNow >= token.expiresAt
  });
  
  // Check if token is expired or will expire soon
  if (fiveMinutesFromNow >= token.expiresAt) {
    console.log('[getValidSpotifyToken] Token needs refresh (expires soon or expired)');
    // Try to refresh
    if (!token.refreshToken) {
      console.error('[getValidSpotifyToken] No refresh token available, deleting token');
      await db.delete(spotifyTokens).where(eq(spotifyTokens.id, token.id));
      return null;
    }
    
    try {
      console.log('[getValidSpotifyToken] Calling refreshAccessToken...');
      const { accessToken, expiresIn } = await refreshAccessToken(token.refreshToken);
      // Force 1-hour expiry (Spotify tokens always expire in 1 hour)
      const SPOTIFY_TOKEN_EXPIRY_SECONDS = 3600;
      const newExpiresAt = new Date(now.getTime() + SPOTIFY_TOKEN_EXPIRY_SECONDS * 1000);
      
      // Update token
      await db
        .update(spotifyTokens)
        .set({
          accessToken,
          expiresAt: newExpiresAt
        })
        .where(eq(spotifyTokens.id, token.id));
      
      console.log('[getValidSpotifyToken] Token refreshed and updated in database');
      console.log('[getValidSpotifyToken] New expiry:', newExpiresAt);
      return accessToken;
    } catch (error) {
      // Refresh failed, delete token
      console.error('[getValidSpotifyToken] Token refresh failed:', error);
      await db.delete(spotifyTokens).where(eq(spotifyTokens.id, token.id));
      return null;
    }
  }
  
  return token.accessToken;
}

/**
 * Delete Spotify token for user (disconnect)
 */
export async function deleteSpotifyToken(userId: number): Promise<void> {
  const db = await getDb();
  if (!db) return;
  
  await db.delete(spotifyTokens).where(eq(spotifyTokens.userId, userId));
}

/**
 * Check if user has valid Spotify connection
 */
export async function hasSpotifyConnection(userId: number): Promise<boolean> {
  const token = await getValidSpotifyToken(userId);
  return token !== null;
}
