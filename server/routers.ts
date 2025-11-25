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
      const state = `${ctx.user.id}-${Date.now()}`;
      return { url: getSpotifyAuthUrl(state), state };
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
  }),
  
  playlist: router({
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
        exportToSheets: z.boolean().default(true),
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
          exportToSheets: input.exportToSheets ? 1 : 0,
          status: 'pending',
        });
        
        // Start async processing
        processJob(jobId, input, ctx.user.id).catch(console.error);
        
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
    
    // Step 1: Analyze playlist
    await updateJob(jobId, { status: 'analyzing' });
    const analysis = await analyzePlaylist(spotify, input.playlistUrl, input.removeUnavailable);
    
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
      kept: t.kept ? 1 : 0,
      reason: t.reason,
    }));
    await saveTracks(jobId, trackData);
    
    // Step 2: Create cleaned playlist
    await updateJob(jobId, { status: 'creating_playlist' });
    const keptTracks = analysis.tracks.filter(t => t.kept).map(t => t.track.id);
    const spotifyUserId = await getCurrentUserId(spotify);
    const cleanedPlaylist = await createCleanedPlaylist(
      spotify,
      analysis.playlistName,
      keptTracks,
      spotifyUserId
    );
    
    // Step 3: Search concerts
    await updateJob(jobId, { status: 'searching_concerts' });
    const keptTrackObjects = analysis.tracks.filter(t => t.kept).map(t => t.track);
    const artists = extractUniqueArtists(keptTrackObjects);
    const ticketmasterKey = input.useTicketmaster ? process.env.TICKETMASTER_API_KEY : undefined;
    const concerts = await searchConcerts(artists, input.countryCode, ticketmasterKey);
    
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
    
    // Complete
    await updateJob(jobId, {
      status: 'completed',
      playlistName: analysis.playlistName,
      originalCount: analysis.originalCount,
      finalCount: analysis.finalCount,
      duplicatesRemoved: analysis.duplicatesRemoved,
      unavailableCount: analysis.unavailableCount,
      concertsFound: concerts.length,
      cleanedPlaylistUrl: cleanedPlaylist.url,
      cleanedPlaylistId: cleanedPlaylist.id,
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
