import { COOKIE_NAME } from "@shared/const";
import { getSessionCookieOptions } from "./_core/cookies";
import { systemRouter } from "./_core/systemRouter";
import { publicProcedure, protectedProcedure, router } from "./_core/trpc";
import { z } from "zod";

export const appRouter = router({
    // if you need to use socket.io, read and register route in server/_core/index.ts, all api should start with '/api/' so that the gateway can route correctly
  system: systemRouter,
  auth: router({
    me: publicProcedure.query(opts => opts.ctx.user),
    logout: publicProcedure.mutation(({ ctx }) => {
      const cookieOptions = getSessionCookieOptions(ctx.req);
      ctx.res.clearCookie(COOKIE_NAME, { ...cookieOptions, maxAge: -1 });
      return {
        success: true,
      } as const;
    }),
  }),

  spotify: router({
    // Get Spotify auth URL
    getAuthUrl: protectedProcedure.query(async ({ ctx }) => {
      const { getSpotifyAuthUrl } = await import('./spotifyAuth');
      // Include user ID in state for callback
      const state = `${ctx.user.id}-${Math.random().toString(36).substring(7)}`;
      // Force HTTPS for Manus proxy (it terminates SSL)
      const origin = `https://${ctx.req.headers.host}`;
      return { url: getSpotifyAuthUrl(state, origin), state };
    }),
    
    // Check if user has Spotify connected
    checkConnection: protectedProcedure.query(async ({ ctx }) => {
      const { hasSpotifyConnection } = await import('./spotifyAuth');
      return { connected: await hasSpotifyConnection(ctx.user.id) };
    }),
    
    // Disconnect Spotify
    disconnect: protectedProcedure.mutation(async ({ ctx }) => {
      const { deleteSpotifyToken } = await import('./spotifyAuth');
      await deleteSpotifyToken(ctx.user.id);
      return { success: true };
    }),
    
    // Get user's playlists
    getUserPlaylists: protectedProcedure.query(async ({ ctx }) => {
      const { getValidSpotifyToken } = await import('./spotifyAuth');
      const { getUserPlaylists } = await import('./spotify');
      
      const accessToken = await getValidSpotifyToken(ctx.user.id);
      if (!accessToken) {
        throw new Error('Spotify not connected');
      }
      
      return await getUserPlaylists(accessToken);
    }),
    
    // Get Spotify user profile
    getUserProfile: protectedProcedure.query(async ({ ctx }) => {
      const { getValidSpotifyToken } = await import('./spotifyAuth');
      const { getUserProfile } = await import('./spotify');
      
      const accessToken = await getValidSpotifyToken(ctx.user.id);
      if (!accessToken) {
        return null;
      }
      
      return await getUserProfile(accessToken);
    }),
  }),
  
  playlist: router({
    // Preview playlist before cleaning
    previewPlaylist: protectedProcedure
      .input(z.object({ playlistUrl: z.string() }))
      .query(async ({ ctx, input }) => {
        const { getValidSpotifyToken } = await import('./spotifyAuth');
        const { createSpotifyClient } = await import('./spotify');
        
        const accessToken = await getValidSpotifyToken(ctx.user.id);
        if (!accessToken) {
          throw new Error('Spotify not connected');
        }
        
        const spotify = createSpotifyClient(accessToken);
        
        // Extract playlist ID from URL
        const playlistIdMatch = input.playlistUrl.match(/playlist\/([a-zA-Z0-9]+)/);
        if (!playlistIdMatch) {
          throw new Error('Invalid playlist URL');
        }
        
        const playlistId = playlistIdMatch[1];
        
        // Fetch playlist details
        const playlist = await spotify.playlists.getPlaylist(playlistId);
        const items = playlist.tracks.items.slice(0, 20); // First 20 tracks
        
        return {
          name: playlist.name,
          totalTracks: playlist.tracks.total,
          preview: items.map((item: any) => ({
            name: item.track?.name || 'Unknown',
            artist: item.track?.artists?.[0]?.name || 'Unknown',
            album: item.track?.album?.name || 'Unknown',
          }))
        };
      }),
    
    // Export job results as CSV
    exportCSV: protectedProcedure
      .input(z.object({ jobId: z.number() }))
      .query(async ({ ctx, input }) => {
        const { getJobById, getJobTracks, getJobConcerts } = await import('./jobsDb');
        const { generateSummaryCSV, generateTracksCSV, generateConcertsCSV } = await import('./csvExport');
        
        const job = await getJobById(input.jobId);
        if (!job || job.userId !== ctx.user.id) {
          throw new Error('Job not found');
        }
        
        const tracks = await getJobTracks(input.jobId);
        const concerts = await getJobConcerts(input.jobId);
        
        // Generate CSVs
        const summaryCSV = generateSummaryCSV({
          playlistName: job.playlistName || 'Playlist',
          originalCount: job.originalCount || 0,
          finalCount: job.finalCount || 0,
          duplicatesRemoved: job.duplicatesRemoved || 0,
          unavailableRemoved: (job.originalCount || 0) - (job.finalCount || 0) - (job.duplicatesRemoved || 0),
          concertsFound: job.concertsFound || 0,
          cleanedPlaylistUrl: job.cleanedPlaylistUrl
        });
        
        const tracksCSV = generateTracksCSV(tracks.map(t => ({
          name: t.name,
          artist: t.artist,
          album: t.album || '',
          addedAt: t.addedAt,
          kept: Boolean(t.kept),
          reason: t.removalDetails || t.reason || 'kept'
        })));
        
        const concertsCSV = generateConcertsCSV(concerts.map(c => ({
          artist: c.artist,
          date: new Date(c.date),
          venue: c.venue || '',
          city: c.city || '',
          ticketLink: c.ticketLink,
          source: c.source
        })));
        
        return {
          summary: summaryCSV,
          tracks: tracksCSV,
          concerts: concertsCSV,
          playlistName: job.playlistName || 'Playlist'
        };
      }),
    
    // Get rate limit status
    getRateLimits: publicProcedure.query(async () => {
      const { rateLimiter } = await import('./rateLimiter');
      return rateLimiter.getUsageStats();
    }),
    
    // Start a new playlist cleaning job
    startJob: protectedProcedure
      .input(z.object({
        playlistUrl: z.string(),
        countryCode: z.string().length(2),
        removeUnavailable: z.boolean().default(false),
        useTicketmaster: z.boolean().default(false),
      }))
      .mutation(async ({ ctx, input }) => {
        const { createJob, updateJob, saveTracks, saveConcerts } = await import('./jobsDb');
        const { analyzePlaylist, createCleanedPlaylist, getCurrentUserId, createSpotifyClient } = await import('./spotify');
        const { searchConcerts, extractUniqueArtists } = await import('./concerts');
        const { rateLimiter } = await import('./rateLimiter');
        
        // Create job record
        const jobId = await createJob({
          userId: ctx.user.id,
          playlistUrl: input.playlistUrl,
          countryCode: input.countryCode,
          removeUnavailable: input.removeUnavailable ? 1 : 0,
          useTicketmaster: input.useTicketmaster ? 1 : 0,
          status: 'pending',
        });
        
        // Start async processing
        processJob(jobId, input, ctx.user.id).catch(console.error);
        
        // Update initial progress
        await updateJob(jobId, { progress: 5 });
        
        return { jobId };
      }),
    
    // Get job status
    getJob: protectedProcedure
      .input(z.object({ jobId: z.number() }))
      .query(async ({ ctx, input }) => {
        const { getJobById, getJobTracks, getJobConcerts } = await import('./jobsDb');
        
        const job = await getJobById(input.jobId);
        if (!job || job.userId !== ctx.user.id) {
          throw new Error('Job not found');
        }
        
        const tracks = await getJobTracks(input.jobId);
        const concerts = await getJobConcerts(input.jobId);
        
        return { job, tracks, concerts };
      }),
    
    // Get user's job history
    getHistory: protectedProcedure.query(async ({ ctx }) => {
      const { getUserJobs } = await import('./jobsDb');
      return await getUserJobs(ctx.user.id);
    }),
  }),
});

// Async job processor
async function processJob(jobId: number, input: any, userId: number) {
  const { updateJob, saveTracks, saveConcerts } = await import('./jobsDb');
  const { analyzePlaylist, createCleanedPlaylist, getCurrentUserId, createSpotifyClient } = await import('./spotify');
  const { searchConcerts, extractUniqueArtists } = await import('./concerts');
  
  try {
    // Get Spotify access token from database
    const { getValidSpotifyToken } = await import('./spotifyAuth');
    const accessToken = await getValidSpotifyToken(userId);
    
    if (!accessToken) {
      throw new Error('Spotify not connected. Please connect your Spotify account.');
    }
    
    const spotify = createSpotifyClient(accessToken);
    
    // Step 1: Analyze playlist (10-50%)
    await updateJob(jobId, { status: 'analyzing', progress: 10 });
    const analysis = await analyzePlaylist(spotify, input.playlistUrl, input.removeUnavailable);
    
    // Update total track count
    await updateJob(jobId, { totalTrackCount: analysis.tracks.length });
    
    // Save tracks
    const trackData = analysis.tracks.map(t => ({
      jobId,
      trackId: t.track.id,
      name: t.track.name,
      artist: t.track.primaryArtist,
      album: t.track.album,
      addedAt: t.track.addedAt,
      isAvailable: t.track.isAvailable ? 1 : 0,
      albumType: t.track.albumType,
      artistCount: t.track.artists.length,
      kept: t.kept ? 1 : 0,
      reason: t.reason,
      removalDetails: t.removalDetails || null,
    }));
    await saveTracks(jobId, trackData);
    await updateJob(jobId, { progress: 50 });
    
    // Check if any tracks were removed
    const removedCount = analysis.tracks.filter(t => !t.kept).length;
    let cleanedPlaylist: { id: string; url: string } | null = null;
    
    if (removedCount > 0) {
      // Step 2: Create cleaned playlist (50-70%)
      await updateJob(jobId, { status: 'creating_playlist', progress: 60 });
      
      // Refresh token before creating playlist (in case analysis took a long time)
      const { getValidSpotifyToken } = await import('./spotifyAuth');
      const refreshedToken = await getValidSpotifyToken(userId);
      if (!refreshedToken) {
        throw new Error('Spotify token expired. Please reconnect your account.');
      }
      const refreshedSpotify = createSpotifyClient(refreshedToken);
      
      // Sort kept tracks by addedAt to preserve original playlist order
      // Filter out tracks with invalid Spotify IDs
      
      // Spotify track IDs are base62 strings (alphanumeric, typically 22 characters)
      const isValidSpotifyId = (id: string): boolean => {
        if (!id || typeof id !== 'string') return false;
        // Catch fallback IDs: "unknown-..." becomes "unknown..." after regex replace
        if (id.toLowerCase().startsWith('unknown')) return false;
        // Spotify IDs are base62: only alphanumeric characters, typically 22 chars but can vary
        if (!/^[a-zA-Z0-9]+$/.test(id)) return false;
        if (id.length < 10 || id.length > 30) return false; // Reasonable length bounds
        return true;
      };
      
      const keptTracksWithIds = analysis.tracks.filter(t => t.kept);
      const invalidTracks = keptTracksWithIds.filter(t => !isValidSpotifyId(t.track.id));
      
      if (invalidTracks.length > 0) {
        console.warn(`[Playlist Creation] Skipping ${invalidTracks.length} tracks with invalid Spotify IDs:`);
        invalidTracks.forEach(t => {
          console.warn(`  - "${t.track.name}" by ${t.track.primaryArtist} (ID: ${t.track.id})`);
        });
      }
      
      const keptTracks = keptTracksWithIds
        .filter(t => isValidSpotifyId(t.track.id))
        .sort((a, b) => a.track.addedAt.getTime() - b.track.addedAt.getTime()) // ASC: oldest first (preserves timeline)
        .map(t => t.track.id);
      
      if (keptTracks.length === 0) {
        throw new Error('No valid tracks to add to playlist. All kept tracks have invalid or missing Spotify IDs.');
      }
      
      console.log(`[Playlist Creation] Adding ${keptTracks.length} valid tracks to cleaned playlist`);
      if (invalidTracks.length > 0) {
        console.log(`[Playlist Creation] Note: ${invalidTracks.length} tracks were skipped due to missing Spotify IDs`);
      }
      const spotifyUserId = await getCurrentUserId(refreshedSpotify);
      cleanedPlaylist = await createCleanedPlaylist(
        refreshedSpotify,
        analysis.playlistName,
        keptTracks,
        spotifyUserId
      );
      await updateJob(jobId, { progress: 70 });
    } else {
      // No changes needed, skip playlist creation
      await updateJob(jobId, { progress: 70 });
    }
    
    // Step 3: Search concerts (70-95%) with timeout
    await updateJob(jobId, { status: 'searching_concerts', progress: 75 });
    const keptTrackObjects = analysis.tracks.filter(t => t.kept).map(t => t.track);
    const artists = extractUniqueArtists(keptTrackObjects); // Top 50 most frequent artists
    console.log(`[Concert Search] Searching concerts for ${artists.length} artists`);
    const ticketmasterKey = input.useTicketmaster ? process.env.TICKETMASTER_API_KEY : undefined;
    
    let concerts: any[] = [];
    try {
      // Add 120 second timeout to prevent infinite hanging
      const concertSearchPromise = searchConcerts(artists, input.countryCode, ticketmasterKey);
      const timeoutPromise = new Promise<never>((_, reject) => 
        setTimeout(() => reject(new Error('Concert search timeout')), 120000)
      );
      concerts = await Promise.race([concertSearchPromise, timeoutPromise]);
    } catch (error) {
      console.error('[Concert Search] Error or timeout:', error);
      // Continue with empty concerts array
      concerts = [];
    }
    
    // Save concerts
    const concertData = concerts.map(c => ({
      jobId,
      artist: c.artist,
      date: c.date,
      venue: c.venue,
      city: c.city,
      ticketLink: c.ticketLink || null,
      source: c.source,
    }));
    await saveConcerts(jobId, concertData);
    await updateJob(jobId, { progress: 95 });
    
    // Complete (100%)
    await updateJob(jobId, {
      status: 'completed',
      playlistName: analysis.playlistName,
      originalCount: analysis.originalCount,
      finalCount: analysis.finalCount,
      duplicatesRemoved: analysis.duplicatesRemoved,
      unavailableCount: analysis.unavailableCount,
      concertsFound: concerts.length,
      cleanedPlaylistUrl: cleanedPlaylist?.url || null,
      cleanedPlaylistId: cleanedPlaylist?.id || null,
      progress: 100,
      completedAt: new Date(),
    });  } catch (error: any) {
    console.error(`[Job ${jobId}] Error:`, error);
    await updateJob(jobId, {
      status: 'failed',
      errorMessage: error.message || 'Unknown error',
      completedAt: new Date(),
    });
  }
}

export type AppRouter = typeof appRouter;
