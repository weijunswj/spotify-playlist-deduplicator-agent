/**
 * Debug endpoint to show OAuth configuration
 */

import { Request, Response } from 'express';

export function handleDebugOAuth(req: Request, res: Response) {
  const origin = req.headers.origin || `${req.protocol}://${req.get('host')}`;
  // Force HTTPS for Manus proxy (it terminates SSL)
  const httpsOrigin = origin.replace(/^http:/, 'https:');
  const redirectUri = `${httpsOrigin}/api/spotify/callback`;
  
  const clientId = process.env.SPOTIFY_CLIENT_ID || 'NOT_SET';
  const hasSecret = !!process.env.SPOTIFY_CLIENT_SECRET;
  const envRedirectUri = process.env.SPOTIFY_REDIRECT_URI || 'NOT_SET';
  
  res.json({
    message: 'Spotify OAuth Debug Info',
    config: {
      clientId: clientId.substring(0, 8) + '...',
      hasClientSecret: hasSecret,
      envRedirectUri,
      computedOrigin: origin,
      computedRedirectUri: redirectUri,
      requestProtocol: req.protocol,
      requestHost: req.get('host'),
      requestOrigin: req.headers.origin,
    },
    instructions: 'The computedRedirectUri MUST match exactly what you have in Spotify Developer Dashboard'
  });
}
