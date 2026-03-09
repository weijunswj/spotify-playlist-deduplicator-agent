import { COOKIE_NAME } from "@shared/const";
import { getSessionCookieOptions } from "./_core/cookies";
import { systemRouter } from "./_core/systemRouter";
import { getErrorLogsByJobId } from "./errorLogsDb";
import { publicProcedure, protectedProcedure, router } from "./_core/trpc";
import { z } from "zod";
import { startWatchdog, stopWatchdog, updateProgress } from "./jobWatchdog";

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
      const host = ctx.req.headers.host;
      const origin = `https://${host}`;
      const result = { url: getSpotifyAuthUrl(state, origin), state };
      return result;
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
        const playlistAny = playlist as any;
        const playlistItemsData = playlistAny.items ?? playlistAny.tracks;
        const items = (playlistItemsData?.items || []).slice(0, 20); // First 20 tracks
        
        return {
          name: playlist.name,
          totalTracks: playlistItemsData?.total ?? 0,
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
        const { getJobById, getJobTracks } = await import('./jobsDb');
        const { generateSummaryCSV, generateTracksCSV } = await import('./csvExport');
        
        const job = await getJobById(input.jobId);
        if (!job || job.userId !== ctx.user.id) {
          throw new Error('Job not found');
        }
        
        const tracks = await getJobTracks(input.jobId);
        
        // Generate CSVs
        const summaryCSV = generateSummaryCSV({
          playlistName: job.playlistName || 'Playlist',
          originalCount: job.originalCount || 0,
          finalCount: job.finalCount || 0,
          duplicatesRemoved: job.duplicatesRemoved || 0,
          unavailableRemoved: (job.originalCount || 0) - (job.finalCount || 0) - (job.duplicatesRemoved || 0),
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
        
        return {
          summary: summaryCSV,
          tracks: tracksCSV,
          playlistName: job.playlistName || 'Playlist'
        };
      }),
    
    // Start a new liked songs migration job
    startLikedSongsMigration: protectedProcedure
      .input(z.object({
        playlistUrl: z.string(),
        clearBeforeMigrate: z.boolean().default(false),
      }))
      .mutation(async ({ ctx, input }) => {
        const { createJob, updateJob } = await import('./jobsDb');
        const { extractPlaylistId, createSpotifyClient } = await import('./spotify');
        const { getValidSpotifyToken } = await import('./spotifyAuth');

        // Fetch playlist name upfront
        let playlistName = 'Unnamed Playlist';
        try {
          const accessToken = await getValidSpotifyToken(ctx.user.id);
          if (accessToken) {
            const spotify = createSpotifyClient(accessToken);
            const playlistId = extractPlaylistId(input.playlistUrl);
            const playlist = await spotify.playlists.getPlaylist(playlistId);
            playlistName = playlist.name;
          }
        } catch (_) {}

        const jobId = await createJob({
          userId: ctx.user.id,
          playlistUrl: input.playlistUrl,
          playlistName,
          status: 'pending',
          jobType: 'liked_songs_migration',
          // Reuse removeUnavailable field to store clearBeforeMigrate flag (1 = clear first)
          removeUnavailable: input.clearBeforeMigrate ? 1 : 0,
          slowMode: 0,
          delaySeconds: 1,
        });

        const { jobQueue } = await import('./jobQueue');
        await jobQueue.startProcessing();
        await updateJob(jobId, { progress: 5 });

        return { jobId };
      }),

    // Get rate limit status
    getRateLimits: publicProcedure.query(async () => {
      const { rateLimiter } = await import('./rateLimiter');
      const stats = rateLimiter.getUsageStats();
      const spotifyCooldown = rateLimiter.isInCooldown('spotify');
      
      return {
        stats,
        spotify: {
          cooling: spotifyCooldown.cooling,
          remainingSeconds: spotifyCooldown.remainingSeconds
        }
      };
    }),
    
    // Get database connection pool statistics
    getDbPoolStats: publicProcedure.query(async () => {
      const { getPoolStats } = await import('./db');
      return getPoolStats();
    }),
    
    // Start a new playlist cleaning job
    startJob: protectedProcedure
      .input(z.object({
        playlistUrl: z.string(),
        removeUnavailable: z.boolean().default(false),
        slowMode: z.boolean().default(false),
        delaySeconds: z.number().min(0).max(5).default(1), // 0 = batch mode, 1-5 = delay in seconds
      }))
      .mutation(async ({ ctx, input }) => {
        const { createJob, updateJob } = await import('./jobsDb');
        const { rateLimiter } = await import('./rateLimiter');
        const { extractPlaylistId, createSpotifyClient } = await import('./spotify');
        const { getValidSpotifyToken } = await import('./spotifyAuth');
        
        // Try to extract playlist name immediately
        let playlistName = 'Unnamed Playlist';
        try {
          const accessToken = await getValidSpotifyToken(ctx.user.id);
          if (accessToken) {
            const spotify = createSpotifyClient(accessToken);
            const playlistId = extractPlaylistId(input.playlistUrl);
            const playlist = await spotify.playlists.getPlaylist(playlistId);
            playlistName = playlist.name;
          }
        } catch (error) {
          // Failed to fetch playlist name
        }
        const jobId = await createJob({
          userId: ctx.user.id,
          playlistUrl: input.playlistUrl,
          removeUnavailable: input.removeUnavailable ? 1 : 0,
          slowMode: input.slowMode ? 1 : 0,
          delaySeconds: input.delaySeconds,
          status: 'pending',
          playlistName,
        });
        // Job created
        
        // Enqueue job for sequential processing (prevents concurrent race conditions)
        const { jobQueue } = await import('./jobQueue');
        const queueStatus = await jobQueue.getQueueStatus(jobId);
        if (queueStatus.queuePosition >= 1) {
          const message = queueStatus.queuePosition === 1 
            ? 'Next in queue...'
            : `Waiting in queue... (position ${queueStatus.queuePosition})`;
          await updateJob(jobId, { statusMessage: message });
        }
          await jobQueue.startProcessing();
        
        // Update initial progress
        await updateJob(jobId, { progress: 5 });
        // Returning job ID
        
        return { jobId };
      }),
    
    // Get job status
    getJob: protectedProcedure
      .input(z.object({ jobId: z.number() }))
      .query(async ({ ctx, input }) => {
        const { getJobById, getJobTracks } = await import('./jobsDb');
        
        const job = await getJobById(input.jobId);
        if (!job || job.userId !== ctx.user.id) {
          throw new Error('Job not found');
        }
        
        const tracks = await getJobTracks(input.jobId);
        
        return { job, tracks };
      }),
    
    // Get user's job history
    getHistory: protectedProcedure.query(async ({ ctx }) => {
      const { getUserJobs } = await import('./jobsDb');
      return await getUserJobs(ctx.user.id);
    }),
    
    // Get cleaned playlist tracks with timestamps
    getCleanedPlaylistTracks: protectedProcedure
      .input(z.object({ playlistId: z.string() }))
      .query(async ({ ctx, input }) => {
        const { getValidSpotifyToken } = await import('./spotifyAuth');
        const { createSpotifyClient } = await import('./spotify');
        
        const accessToken = await getValidSpotifyToken(ctx.user.id);
        if (!accessToken) {
          throw new Error('Spotify not connected');
        }
        
        const spotify = createSpotifyClient(accessToken);
        const playlist = await spotify.playlists.getPlaylist(input.playlistId);
        
        const tracks: any[] = [];
        let offset = 0;
        const limit = 50;
        
        while (true) {
          const response = await spotify.playlists.getPlaylistItems(input.playlistId, undefined, undefined, limit, offset);
          
          for (const item of response.items) {
            if (!item.track || item.track.type !== 'track') continue;
            
            const track = item.track;
            tracks.push({
              name: track.name,
              artist: track.artists.map(a => a.name).join(', '),
              album: track.album.name,
              addedAt: item.added_at,
            });
          }
          
          if (!response.next) break;
          offset += limit;
        }
        
        return {
          playlistName: playlist.name,
          tracks
        };
      }),
  }),

  errorLogs: router({
    getByJobId: protectedProcedure
      .input(z.object({ jobId: z.number() }))
      .query(async ({ input }) => {
        return await getErrorLogsByJobId(input.jobId);
      }),
  }),

  jobs: router({
    cancel: protectedProcedure
      .input(z.object({ jobId: z.number() }))
      .mutation(async ({ ctx, input }) => {
        const { getJobById, cancelJob } = await import('./jobsDb');
        
        const job = await getJobById(input.jobId);
        if (!job || job.userId !== ctx.user.id) {
          throw new Error('Job not found or unauthorized');
        }
        
        // Allow cancelling running jobs and failed jobs with pending retries
        if (job.status === 'completed') {
          throw new Error('Cannot cancel completed job');
        }
        
        if (job.status === 'failed' && !job.nextRetryAt) {
          throw new Error('Job already cancelled or permanently failed');
        }
        
        await cancelJob(input.jobId, 'Cancelled by user');
        return { success: true };
      }),
    
    // Manual retry for failed jobs
    retryJob: protectedProcedure
      .input(z.object({ jobId: z.number() }))  
      .mutation(async ({ ctx, input }) => {
        const { getJobById } = await import('./jobsDb');
        const { resetJobForRetry } = await import('./jobRetry');
        const { jobQueue } = await import('./jobQueue');
        
        const job = await getJobById(input.jobId);
        if (!job || job.userId !== ctx.user.id) {
          throw new Error('Job not found or unauthorized');
        }
        
        if (job.status !== 'failed') {
          throw new Error('Only failed jobs can be retried');
        }
        
        // Reset job to pending for immediate retry
        await resetJobForRetry(input.jobId);
        
        // Start queue processing
        await jobQueue.startProcessing();
        
        return { success: true };
      }),
  }),
});

// Async job processor with timeout protection
export async function processJob(jobId: number, input: any, userId: number) {
  console.log(`[processJob] Starting job ${jobId} for user ${userId}`);
  const { updateJob, saveTracks, getJobById } = await import('./jobsDb');
  const { analyzePlaylist, createCleanedPlaylist, getCurrentUserId, createSpotifyClient } = await import('./spotify');
  
  // Helper to check if job was cancelled
  // Throttle cancellation checks: DB read every 5s instead of every track
  // (avoids 5000 extra DB round-trips for a 5000-track playlist)
  let lastCancelCheck = 0;
  const CANCEL_CHECK_THROTTLE_MS = 5000;
  const checkCancelled = async () => {
    const now = Date.now();
    if (now - lastCancelCheck < CANCEL_CHECK_THROTTLE_MS) return;
    lastCancelCheck = now;
    const job = await getJobById(jobId);
    // Check if job was cancelled - status is 'failed' and error message contains 'cancel' (case insensitive)
    if (job?.status === 'failed' && job?.errorMessage?.toLowerCase().includes('cancel')) {
      console.log(`[Job ${jobId}] Detected cancellation (errorMessage: ${job.errorMessage}), stopping processing`);
      throw new Error('Job was cancelled by user');
    }
  };
  
  // Log warning if job takes too long (but don't cancel it)
  const JOB_TIMEOUT = 30 * 60 * 1000; // 30 minutes
  const timeoutId = setTimeout(() => {
    console.warn(`[Job ${jobId}] WARNING: Job has been processing for 30+ minutes`);
  }, JOB_TIMEOUT);
  
  try {
    // Start watchdog monitoring for this job
    startWatchdog(jobId);
    
    // Get Spotify access token from database
    const { getValidSpotifyToken } = await import('./spotifyAuth');
    const accessToken = await getValidSpotifyToken(userId);
    
    if (!accessToken) {
      throw new Error('Spotify not connected. Please connect your Spotify account.');
    }
    
    const spotify = createSpotifyClient(accessToken);
    
    // Check if analysis was already completed (resuming after interruption)
    const { getJobTracks } = await import('./jobsDb');
    const existingTracks = await getJobTracks(jobId);
    
    let analysis: any;
    let removedCount: number;
    
    if (existingTracks.length > 0) {
      // Analysis already completed - skip to playlist creation
      console.log(`[Job ${jobId}] Found ${existingTracks.length} existing tracks, skipping analysis`);
      await updateJob(jobId, { 
        status: 'creating_playlist', 
        progress: 50,
        statusMessage: 'Resuming playlist creation...'
      });
      
      // Reconstruct analysis data from existing tracks
      const job = await getJobById(jobId);
      const keptCount = existingTracks.filter(t => t.kept === 1).length;
      const removedDuplicates = existingTracks.filter(t => t.kept === 0 && t.reason === 'duplicate').length;
      const removedUnavailable = existingTracks.filter(t => t.kept === 0 && t.reason === 'unavailable').length;
      
      analysis = {
        playlistName: job?.playlistName || 'Unnamed Playlist',
        originalCount: existingTracks.length,
        finalCount: keptCount,
        duplicatesRemoved: removedDuplicates,
        unavailableCount: removedUnavailable,
        tracks: existingTracks.map(t => ({
          track: {
            id: t.trackId,
            name: t.name,
            primaryArtist: t.artist,
            album: t.album,
            addedAt: t.addedAt,
            isAvailable: t.isAvailable === 1,
            albumType: t.albumType,
            artists: [] // Not needed for playlist creation
          },
          kept: t.kept === 1,
          reason: t.reason,
          removalDetails: t.removalDetails
        }))
      };
      removedCount = existingTracks.filter(t => t.kept === 0).length;
    } else {
      // Step 1: Analyze playlist (10-50%)
      await updateJob(jobId, { status: 'analyzing', progress: 10, startedAt: new Date() });
      const analysisStartTime = Date.now();
      console.log(`[Job ${jobId}] Starting analysis...`);
      // Progress callback for analysis phase
      const onAnalysisProgress = async (progress: number, statusMessage?: string) => {
        // Check for cancellation during analysis
        await checkCancelled();
        // Map analysis progress (0-100) to job progress (10-60)
        const jobProgress = Math.floor(10 + (progress / 100) * 50);
        await updateJob(jobId, { 
          progress: jobProgress,
          statusMessage: statusMessage || 'Analyzing playlist...'
        });
      };
      
      analysis = await analyzePlaylist(spotify, input.playlistUrl, input.removeUnavailable, onAnalysisProgress);
      const analysisDuration = Date.now() - analysisStartTime;
      console.log(`[Job ${jobId}] Analysis completed in ${analysisDuration}ms (${(analysisDuration/1000).toFixed(1)}s)`);
      
      // Check if cancelled after analysis
      await checkCancelled();
      
      // Save playlist name immediately after analysis
      await updateJob(jobId, { playlistName: analysis.playlistName });
      
      // Update total track count
      await updateJob(jobId, { totalTrackCount: analysis.tracks.length });
      
      // Save tracks
      const trackData = analysis.tracks.map((t: any) => ({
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
      
      removedCount = analysis.tracks.filter((t: any) => !t.kept).length;
    }
    
    // removedCount is already calculated above in both branches
    let cleanedPlaylist: { id: string; url: string } | null = null;
    
    if (removedCount > 0) {
      // Check if cancelled before creating playlist
      await checkCancelled();
      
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
      
      const keptTracksWithIds = analysis.tracks.filter((t: any) => t.kept);
      const invalidTracks = keptTracksWithIds.filter((t: any) => !isValidSpotifyId(t.track.id));
      
      if (invalidTracks.length > 0) {
        console.warn(`[Playlist Creation] Skipping ${invalidTracks.length} tracks with invalid Spotify IDs:`);
        invalidTracks.forEach((t: any) => {
          console.warn(`  - "${t.track.name}" by ${t.track.primaryArtist} (ID: ${t.track.id})`);
        });
        
        // Mark invalid tracks as "skipped" in database
        const { updateTrackReason } = await import('./jobsDb');
        for (const track of invalidTracks) {
          await updateTrackReason(jobId, track.track.id, 'skipped', `Invalid Spotify ID: ${track.track.id}`);
        }
      }
      
      const keptTracks = keptTracksWithIds
        .filter((t: any) => isValidSpotifyId(t.track.id))
        .sort((a: any, b: any) => a.track.addedAt.getTime() - b.track.addedAt.getTime()) // ASC: oldest first (preserves timeline)
        .map((t: any) => t.track.id);
      
      if (keptTracks.length === 0) {
        throw new Error('No valid tracks to add to playlist. All kept tracks have invalid or missing Spotify IDs.');
      }
      
      console.log(`[Playlist Creation] Adding ${keptTracks.length} valid tracks to cleaned playlist`);
      if (invalidTracks.length > 0) {
        console.log(`[Playlist Creation] Note: ${invalidTracks.length} tracks were skipped due to missing Spotify IDs`);
      }
      const spotifyUserId = await getCurrentUserId(refreshedSpotify);
      
      // Get job creation timestamp for 5-day timeout check
      const job = await getJobById(jobId);
      const jobCreatedAt = job?.createdAt;
      
      // Throttle DB status writes: only write to DB every 2s to avoid TiDB round-trip overhead
      // (5000 tracks × 100ms/write = 8min of pure DB wait without throttling)
      let lastProgressDbWrite = 0;
      const PROGRESS_DB_THROTTLE_MS = 2000;

      cleanedPlaylist = await createCleanedPlaylist(
        refreshedSpotify,
        analysis.playlistName,
        keptTracks,
        spotifyUserId,
        input.slowMode || false,
        input.delaySeconds || 3,
        async (current: number, total: number, statusMessage: string) => {
          // Check for cancellation during playlist creation
          await checkCancelled();

          // Update watchdog progress tracker (in-memory, always fast)
          updateProgress(jobId, current);

          // Calculate dynamic progress: 60% (start) + 35% * (current/total) = 60-95%
          const playlistProgress = 60 + Math.floor(35 * (current / total));

          // Throttle DB writes: skip if last write was < 2s ago AND not the final track
          const now = Date.now();
          const isLastTrack = current === total;
          if (!isLastTrack && now - lastProgressDbWrite < PROGRESS_DB_THROTTLE_MS) {
            return; // Skip DB write — UI polls every 2s anyway
          }
          lastProgressDbWrite = now;

          // Log every 100 tracks to keep logs readable
          if (current % 100 === 0 || isLastTrack) {
            console.log(`[Job ${jobId}] Track ${current}/${total}: ${statusMessage}`);
          }

          await updateJob(jobId, {
            currentTrackCount: current,
            totalTrackCount: total,
            statusMessage,
            progress: playlistProgress
          });
        },
        async () => {
          // Token refresh callback - called when token expires during playlist creation
          console.log('[Job] Refreshing Spotify token during playlist creation...');
          const { getValidSpotifyToken } = await import('./spotifyAuth');
          const newToken = await getValidSpotifyToken(userId);
          if (!newToken) {
            throw new Error('Failed to refresh Spotify token');
          }
          console.log('[Job] Token refreshed successfully');
          return createSpotifyClient(newToken);
        },
        jobCreatedAt,
        jobId,
        job?.resumeFromTrack || 0,
        job?.cleanedPlaylistId || undefined
      );
      await updateJob(jobId, { progress: 95 });
    } else {
      // No changes needed, skip playlist creation
      await updateJob(jobId, { progress: 95 });
    }
    
    // Complete (100%)
    clearTimeout(timeoutId);
    await updateJob(jobId, {
      status: 'completed',
      playlistName: analysis.playlistName,
      originalCount: analysis.originalCount,
      finalCount: analysis.finalCount,
      duplicatesRemoved: analysis.duplicatesRemoved,
      unavailableCount: analysis.unavailableCount,
      cleanedPlaylistUrl: cleanedPlaylist?.url || null,
      cleanedPlaylistId: cleanedPlaylist?.id || null,
      progress: 100,
      completedAt: new Date(),
    });  } catch (error: any) {
    clearTimeout(timeoutId);
    stopWatchdog(jobId);
    console.error(`[Job ${jobId}] Error:`, error);
    console.error(`[Job ${jobId}] Error type:`, typeof error);
    console.error(`[Job ${jobId}] Error constructor:`, error?.constructor?.name);
    console.error(`[Job ${jobId}] Error keys:`, Object.keys(error || {}));
    
    // Extract error message with better fallbacks
    let errorMessage = 'Unknown error';
    if (error) {
      if (typeof error === 'string') {
        errorMessage = error;
      } else if (error.message) {
        errorMessage = error.message;
      } else if (error.error) {
        errorMessage = typeof error.error === 'string' ? error.error : JSON.stringify(error.error);
      } else if (error.toString && error.toString() !== '[object Object]') {
        errorMessage = error.toString();
      } else {
        // Last resort: stringify the error object
        try {
          errorMessage = JSON.stringify(error);
        } catch {
          errorMessage = 'Unknown error (could not serialize error object)';
        }
      }
    }
    
    // Check if error is user-initiated cancellation (don't retry)
    const isCancellation = errorMessage.toLowerCase().includes('cancel');
    
    // Check if error is 24-hour rate limit (schedule 24-hour retry)
    const is24HourRateLimit = errorMessage.includes('RATE_LIMIT_24H');
    
    // Check if error is Spotify Development Mode allowlist rejection (403)
    const isAllowlistError = errorMessage.includes('User not registered') || 
                            errorMessage.includes('User not approved') ||
                            errorMessage.includes('not registered in the developer dashboard') ||
                            (error.status === 403 && errorMessage.includes('Forbidden'));
    
    if (isCancellation) {
      // User cancelled - mark as failed without retry
      await updateJob(jobId, {
        status: 'failed',
        errorMessage,
        completedAt: new Date(),
      });
    } else if (isAllowlistError) {
      // Spotify Development Mode allowlist rejection - don't retry
      await updateJob(jobId, {
        status: 'failed',
        errorMessage: 'This app is in Beta (Spotify Development Mode with 25-user limit). Your Spotify account is not allowlisted. Please contact weijunswj@gmail.com to request access.',
        completedAt: new Date(),
      });
    } else if (is24HourRateLimit) {
      // 24-hour rate limit - schedule retry for 24 hours from now
      const { scheduleJobRetry } = await import('./jobRetry');
      const twentyFourHoursMs = 24 * 60 * 60 * 1000;
      await scheduleJobRetry(jobId, 'Spotify 24-hour rate limit. Will auto-retry in 24 hours.', twentyFourHoursMs);
      
      console.log(`[Job ${jobId}] Scheduled 24-hour retry due to rate limit`);
    } else {
      // System error - schedule retry with exponential backoff
      const { scheduleJobRetry } = await import('./jobRetry');
      await scheduleJobRetry(jobId, errorMessage);
      
      // Restart queue to process retry jobs
      const { jobQueue } = await import('./jobQueue');
      await jobQueue.startProcessing();
    }
  } finally {
    stopWatchdog(jobId);
  }
}

export type AppRouter = typeof appRouter;

/**
 * Liked Songs Migration Job Processor
 * Standalone — does NOT modify processJob or any existing function.
 */
export async function processLikedSongsMigrationJob(jobId: number, input: any, userId: number) {
  console.log(`[likedMigration] Starting job ${jobId} for user ${userId}`);
  const { updateJob, getJobById } = await import('./jobsDb');
  const { extractPlaylistId, createSpotifyClient } = await import('./spotify');
  const { getValidSpotifyToken } = await import('./spotifyAuth');
  const { startWatchdog, stopWatchdog, updateProgress } = await import('./jobWatchdog');

  const JOB_TIMEOUT = 60 * 60 * 1000; // 1 hour
  const timeoutId = setTimeout(() => {
    console.warn(`[likedMigration Job ${jobId}] WARNING: Job has been running for 60+ minutes`);
  }, JOB_TIMEOUT);

  try {
    startWatchdog(jobId);

    const accessToken = await getValidSpotifyToken(userId);
    if (!accessToken) throw new Error('Spotify not connected. Please connect your Spotify account.');

    const spotify = createSpotifyClient(accessToken);
    const job = await getJobById(jobId);
    const playlistId = extractPlaylistId(job?.playlistUrl || input.playlistUrl);

    // clearBeforeMigrate is stored in removeUnavailable field (1 = clear first)
    const clearBeforeMigrate = (job?.removeUnavailable ?? 0) === 1;
    const initialStatusMsg = clearBeforeMigrate ? 'Clearing existing Liked Songs...' : 'Fetching playlist tracks...';
    await updateJob(jobId, { status: 'adding_to_liked', progress: 10, startedAt: new Date(), statusMessage: initialStatusMsg });

    const { migratePlaylistToLikedSongs } = await import('./likedSongsMigration');

    let lastCheckpointAt = job?.resumeFromTrack || 0;
    const CHECKPOINT_INTERVAL = 100;
    // Throttle DB status writes: only write to DB every 2s (same as playlist dedup)
    let lastProgressDbWrite = 0;
    const PROGRESS_DB_THROTTLE_MS = 2000;

    const result = await migratePlaylistToLikedSongs(
      spotify,
      playlistId,
      async (progress) => {
        updateProgress(jobId, progress.currentTrack);
        const pct = 10 + Math.floor(85 * (progress.currentTrack / Math.max(progress.totalTracks, 1)));

        // Save checkpoint every 100 tracks so interrupted jobs can resume
        const shouldCheckpoint = progress.addedCount > 0 &&
          progress.addedCount - lastCheckpointAt >= CHECKPOINT_INTERVAL;

        // Always write on checkpoint; otherwise throttle to every 2s
        const now = Date.now();
        const isLastTrack = progress.currentTrack >= progress.totalTracks && progress.totalTracks > 0;
        if (!shouldCheckpoint && !isLastTrack && now - lastProgressDbWrite < PROGRESS_DB_THROTTLE_MS) {
          return; // Skip DB write — UI polls every 2s anyway
        }
        lastProgressDbWrite = now;

        await updateJob(jobId, {
          currentTrackCount: progress.addedCount,
          totalTrackCount: progress.totalTracks,
          statusMessage: progress.statusMessage,
          progress: Math.min(pct, 95),
          // Save checkpoint fields when interval reached
          ...(shouldCheckpoint ? {
            resumeFromTrack: progress.addedCount,
          } : {}),
        });

        if (shouldCheckpoint) {
          lastCheckpointAt = progress.addedCount;
          console.log(`[likedMigration Job ${jobId}] Checkpoint saved at ${progress.addedCount} tracks added`);
        }
      },
      job?.resumeFromTrack || 0,
      accessToken,
      clearBeforeMigrate,
      // Token refresher: re-fetches a valid token from DB before each phase/batch
      async () => {
        const t = await getValidSpotifyToken(userId);
        if (!t) throw new Error('Spotify token expired and could not be refreshed.');
        return t;
      }
    );

    clearTimeout(timeoutId);
    await updateJob(jobId, {
      status: 'completed',
      progress: 100,
      completedAt: new Date(),
      originalCount: result.totalTracks,
      finalCount: result.addedCount,
      duplicatesRemoved: result.skippedCount,   // reuse field: skipped = already liked
      unavailableCount: result.invalidCount,
      statusMessage: `Done! Added ${result.addedCount} tracks, skipped ${result.skippedCount} already liked.`,
    });
  } catch (error: any) {
    clearTimeout(timeoutId);
    stopWatchdog(jobId);
    const errorMessage = error?.message || String(error) || 'Unknown error';
    console.error(`[likedMigration Job ${jobId}] Error:`, errorMessage);

    const isCancellation = errorMessage.toLowerCase().includes('cancel');
    const is24HourRateLimit = errorMessage.includes('RATE_LIMIT_24H');
    const isScopeError = error?.nonRetryable === true || errorMessage.includes('SCOPE_ERROR');

    if (isCancellation || isScopeError) {
      // Non-retryable: fail immediately with clear message
      const displayMessage = isScopeError
        ? 'Missing Spotify permissions (user-library-read / user-library-modify). Go to https://www.spotify.com/account/apps/, remove this app, then reconnect and resubmit.'
        : errorMessage;
      await updateJob(jobId, { status: 'failed', errorMessage: displayMessage, completedAt: new Date() });
    } else if (is24HourRateLimit) {
      const { scheduleJobRetry } = await import('./jobRetry');
      await scheduleJobRetry(jobId, 'Spotify 24-hour rate limit. Will auto-retry in 24 hours.', 24 * 60 * 60 * 1000);
    } else {
      const { scheduleJobRetry } = await import('./jobRetry');
      await scheduleJobRetry(jobId, errorMessage);
      const { jobQueue } = await import('./jobQueue');
      await jobQueue.startProcessing();
    }
  } finally {
    stopWatchdog(jobId);
  }
}
