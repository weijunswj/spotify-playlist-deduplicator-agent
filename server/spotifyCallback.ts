/**
 * Spotify OAuth Callback Handler
 * Handles the OAuth callback from Spotify
 */

import { Request, Response } from 'express';
import { exchangeCodeForToken, storeSpotifyToken } from './spotifyAuth';

export async function handleSpotifyCallback(req: Request, res: Response) {
  const { code, state, error } = req.query;
  
  if (error) {
    return res.redirect(`/?error=spotify_auth_failed&message=${encodeURIComponent(error as string)}`);
  }
  
  if (!code || !state) {
    return res.redirect('/?error=invalid_callback');
  }
  
  try {
    // Extract user ID from state
    const [userIdStr] = (state as string).split('-');
    const userId = parseInt(userIdStr || '0');
    
    if (!userId) {
      return res.redirect('/?error=invalid_state');
    }
    
    // Exchange code for tokens
    // Force HTTPS for Manus proxy (it terminates SSL)
    const origin = `https://${req.get('host')}`;
    const { accessToken, refreshToken, expiresIn } = await exchangeCodeForToken(code as string, origin);
    
    console.log('[Spotify OAuth] Token exchange successful');
    console.log('[Spotify OAuth] Access token length:', accessToken?.length || 0);
    console.log('[Spotify OAuth] Refresh token:', refreshToken ? `Present (${refreshToken.length} chars)` : 'NULL/MISSING');
    console.log('[Spotify OAuth] Expires in:', expiresIn, 'seconds');
    
    // Store tokens with auto-delete after 24 hours
    await storeSpotifyToken(userId, accessToken, refreshToken, expiresIn);
    console.log('[Spotify OAuth] Tokens stored for user', userId);
    
    // Redirect to home with success message
    res.redirect('/?spotify_connected=true');
  } catch (error) {
    console.error('[Spotify OAuth] Callback error:', error);
    res.redirect('/?error=token_exchange_failed');
  }
}
