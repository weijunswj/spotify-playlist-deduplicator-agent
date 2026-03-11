# Project TODO

## Completed Features

- [x] Spotify OAuth integration
- [x] Playlist analysis and duplicate detection
- [x] Smart duplicate detection (prefers album versions)
- [x] Concert artist filtering
- [x] Unavailable track removal
- [x] Sequential playlist creation with rate limiting
- [x] Job queue system with database persistence
- [x] Job cancellation support
- [x] Token refresh for long-running jobs
- [x] Progress tracking and status updates
- [x] Job history view
- [x] Startup cleanup for interrupted jobs
- [x] Database-backed queue with status and createdAt ordering

## Known Issues

### Queue System
- [x] Debug why updateQueuePositions is not updating statusMessage in database
- [x] Fix queue status display - update statusMessage for all pending jobs when queue position changes
- [ ] Jobs sometimes take a few seconds to transition from pending to analyzing
- [ ] Need to verify cancelled jobs don't resume after server restart

### UI/UX
- [ ] Add estimated time remaining for jobs
- [ ] Show removal reasons in history (duplicate, unavailable, concert artist)
- [ ] Add before/after comparison view

## Future Enhancements

- [ ] Job pause/resume functionality
- [ ] Batch processing for multiple playlists
- [ ] Export cleaning report as PDF
- [ ] Email notifications when jobs complete
- [ ] Undo specific track removals before finalizing


## Critical Bug - FIXED

- [x] Jobs getting cancelled with "Job interrupted by server restart" when server hasn't restarted
- [x] Startup cleanup was marking 'analyzing'/'creating_playlist' jobs as failed on every dev server reload
- [x] Removed aggressive cleanup - now only resumes pending jobs
- [x] Running jobs continue naturally (not interrupted by startup)

## Critical Bugs

- [x] Queue starting all jobs simultaneously instead of sequentially (was caused by schema migration interruption)
- [x] Delay settings being ignored - all jobs using batch mode (fixed by adding slowMode/delaySeconds to schema)
- [x] Fix UI to show queue tooltip for "Next in queue..." message (position 1)
- [x] Fix queue not waiting for creating_playlist status (next job starts too early)
- [x] Clean up unused database columns and tables (concert features removed)

## New Issues

- [x] Fix queue banner showing for non-pending jobs (should only show when status is pending)
- [x] Add countdown display for rate limit waits (already implemented, verified working)
- [x] Investigate and fix job stuck at 1128 songs (fixed with proactive token refresh)

## Critical Bugs

- [x] Token expiration calculation is WRONG - storing ~23 hour expiry instead of Spotify's actual 1 hour expiry
- [x] Elapsed timer starts from job creation (queue time) instead of when job starts analyzing
- [x] Rate limit countdown not showing time remaining (only shows "Waiting for rate limit...")

- [x] Elapsed timer still showing during pending phase (should only show after job starts)

- [x] Job stuck at 111 tracks - countdown loop causing too many DB updates and blocking track addition (reverted to single update, client handles countdown)

- [x] Pending to analyzing transition taking too long (moved updateQueuePositions to async after job starts)

- [x] Make main blue progress bar move smoothly during playlist creation (60-95% range based on tracks added)

## Critical Bug - Job Hanging at Random Track Numbers

- [x] Job stuck at song 384 with "Waiting for rate limit 1s" permanently - Fixed retry countdown loop causing hang
- [x] Add watchdog system to detect when job hasn't progressed in 5 minutes
- [x] Add comprehensive logging to show what's causing the hang (token refresh, rate limit, API error)
- [ ] Investigate token refresh mechanism - may not be working at all (watchdog will help diagnose)

## New Critical Bug

- [x] Job stuck at track 194 during playlist creation (after fixing countdown loop)
- [x] Root cause: updateJob() database update hanging/timing out without error handling
- [x] Fix: Added 5-second timeout to updateJob() and catch errors to prevent job hang
- [x] Jobs will now continue even if status updates fail temporarily

## Database Connection Pool Implementation

- [x] Install mysql2 for connection pooling support (already installed)
- [x] Implement connection pool in db.ts with health checks
- [x] Add connection timeout configuration and keep-alive
- [x] Add pool statistics monitoring endpoint
- [x] Test pool under load with concurrent queries (5 tests passing)

## Automatic Job Retry Mechanism

- [x] Add retry fields to jobs table schema (retryCount, maxRetries, nextRetryAt, lastError)
- [x] Implement exponential backoff calculation (1min, 5min, 15min)
- [x] Add automatic retry logic in job queue processing
- [x] Add manual retry button in UI for failed jobs
- [x] Show retry status and countdown in job details
- [x] Test retry mechanism with simulated failures (13 tests passing)

## UX Improvement - Status Messages

- [x] Remove redundant "Waiting for rate limit Xs" status message from spotify.ts
- [x] Change live countdown from "Next track in Xm Ys" to "Waiting for rate limit: Xm Ys"

## Bug - Old Rate Limit Message Still Appearing

- [x] Find and remove remaining "Waiting for rate limit (Xs)" messages appearing after countdown (removed from rate limiter)

## Issue - Job Stuck in Analyzing

- [x] Job 1770003 stuck in analyzing status for 9+ minutes
- [x] Root cause: Startup cleanup only resets 'pending' jobs, not 'analyzing' or 'creating_playlist'
- [x] Fix startup cleanup to reset all interrupted jobs (analyzing, creating_playlist)

## Dynamic Progress Bar Enhancement

- [x] Update analysis phase to report progress dynamically (10% → 30% → 45% → 60%)
- [x] Add status messages: "Fetching playlist tracks..." → "Analyzing X tracks..." → "Detecting duplicates..." → "Found X duplicates"
- [x] Map analysis progress (0-100) to job progress (10-60) correctly
- [x] Verify progress bar moves smoothly in UI during analysis (UI already reads job.progress and job.statusMessage)

## Rate Limit Optimization (Speed Improvement)

- [x] Remove artificial delays (slowMode, delaySeconds) from backend
- [ ] Remove slowMode and delaySeconds columns from database schema
- [x] Implement reactive rate limiting (only pause on 429 errors with exponential backoff)
- [x] Remove delay selector from UI (no longer needed)
- [ ] Add speed metrics display (tracks/minute) - will show in real-time during job execution
- [ ] Test with real playlist to verify speed improvement

## Restore Delay Selector (User Request)

- [x] Restore delay selector dropdown in UI (simplified to batch/1s only)
- [x] Set 1s as default option
- [x] Restore slowMode/delaySeconds logic in backend
- [x] Keep reactive rate limiting (no proactive waits, only on 429 errors)
- [x] Add delays AFTER successful track addition (not before)
- [ ] Test both batch mode (0s) and 1s delay work correctly

## Fix Batch Mode Validation Error

- [x] Update backend validation to allow delaySeconds = 0 (for batch mode)
- [ ] Test batch mode works without validation error

## Fix Progress Bar Jumping Issue

- [x] Track counter jumping between different ranges (100s → 500s → back to 100s) instead of counting sequentially
- [x] Fixed mismatch: status message showed i+2 but progress callback received i+1
- [x] Now both status message and progress use i+1 for consistency

## Track Counter Still Jumping (New Pattern)

- [x] Track counter showing pattern: 1,2,3,504,505,506,7,8,9 (jumping to 500s intermittently)
- [x] Found retry/error handling paths using onProgress(i, ...) instead of onProgress(i+1, ...)
- [x] Fixed all onProgress calls to consistently use i+1 for current track number

## Playlist Dropdown Greyed Out

- [x] Playlist dropdown is disabled/greyed out - caused by Spotify rate limit
- [x] Spotify connection shows connected but playlists query fails
- [x] Root cause: Spotify API rate limit preventing playlist fetch
- [x] Add fallback text input for manual URL entry when dropdown unavailable
- [x] Show error message when playlists fail to load (rate limit warning)

## Jobs Getting Stuck - Rate Limit Root Cause

- [x] Jobs hit Spotify rate limit (429) and never recover - ROOT CAUSE FOUND
- [x] Current code uses exponential backoff (1s, 2s, 4s, 8s, 16s, 32s, 60s max)
- [x] Was NOT reading Spotify's Retry-After header which tells us exact wait time
- [x] If Spotify says wait 60s but we retry after 8s, we hit rate limit again infinitely
- [x] Now reading Retry-After header from 429 responses and respecting it
- [x] Falls back to exponential backoff only if Retry-After header not present

## Rate Limit Status Indicator

- [x] Track rate limit status (remaining quota, cooling down, retry-after time)
- [x] Store rate limit info in backend (in-memory cooldown tracking)
- [x] Create tRPC endpoint to expose rate limit status
- [x] Add UI indicator showing rate limit status
- [x] Show "cooling down" badge when rate limited
- [x] Display time until rate limit resets (countdown in seconds)
- [x] Poll rate limit status every 5 seconds for live updates

## Job Resume Functionality

- [x] Save progress checkpoints during job execution (every 100 tracks)
- [x] Store last successful track index in job record (resumeFromTrack field)
- [x] Store playlist ID for resume (cleanedPlaylistId field)
- [x] Resume from last checkpoint instead of restarting (skip already-added tracks)
- [x] Resume happens automatically when job is retried (backend detects resumeFromTrack > 0)
- [x] Show resume status in logs ("Resuming from track 523/4983...")
- [x] Status message shows current track being added (visible in UI)

## Playlist Dropdown Not Loading (Critical Bug)

- [x] Playlists dropdown remains disabled even after disconnecting and reconnecting Spotify
- [x] Root cause: getUserPlaylists had no rate limit handling, threw errors on 429
- [x] Added rate limit handling with waitIfNeeded and recordCall
- [x] Added error handling to detect 429 and record cooldown
- [x] Now shows user-friendly error message when rate limited

## Rate Limit Job Pause/Resume

- [x] Update job processing to pause instead of fail when rate limits are hit (already implemented with infinite retry)
- [x] Jobs should automatically resume after rate limit cooldown expires (already implemented)
- [x] Show countdown timer in rate limit badge on Home page

- [x] Add "Loading playlists..." text when clicking playlist dropdown


## Critical Bug - Retry System Conflict

- [x] Job-level retry (3 attempts) is catching rate limit errors that should be handled by infinite retry loop
- [x] Rate limit errors should retry infinitely with Retry-After header (inside track loop)
- [x] Changed from 3-attempt limit to 5-day timeout for job-level retry
- [x] Jobs now retry indefinitely with exponential backoff (1m, 5m, 15m, 30m capped) until 5-day timeout
- [x] Updated UI to remove "X/3" display and show 5-day timeout message


## Rate Limit Badge Not Showing

- [x] Rate limit badge not appearing even when rate limited - Fixed by always recording cooldown even without Retry-After header
- [x] getUserPlaylists now defaults to 60s cooldown when Spotify doesn't provide Retry-After header
- [x] Clean up excessive console logs (removed 50+ verbose logs from auth, database, job queue)


## Persistent Rate Limit Issue

- [x] User still getting rate limited after 1+ hour even after reconnecting Spotify - FOUND ROOT CAUSE
- [x] Added detailed error logging to see actual Spotify error response (status code, headers, body)
- [x] Check if error is really 429 or something else - FOUND: Empty error object '{}' being misidentified as rate limit
- [x] Fixed false rate limit detection - now only treats explicit 429 status as rate limit
- [x] Added comprehensive error logging (raw error, type, constructor, parsed details)
- [x] Identify root cause - Spotify SDK throws Error with message "The app has exceeded its rate limits" without Retry-After header
- [x] Added 30-second default cooldown (Spotify's rolling window period) when no Retry-After provided
- [x] Yellow countdown badge will now show for SDK-level rate limits
- [x] Remove arbitrary 60s default - now only records cooldown when Spotify provides Retry-After header
- [x] Clean up jobs database (deleted all jobs, error_logs, and tracks)


## Rate Limit Frequency Investigation

- [ ] User was able to process 1000+ song playlists before, now can't even load playlist dropdown
- [ ] Audit how many API calls are made per operation (playlist load, job processing)
- [ ] Check if rate limiter `waitIfNeeded` is blocking too aggressively
- [ ] Check if token refresh failures are causing retries that eat quota
- [ ] Compare current API call patterns vs when 1000-song playlists worked
- [ ] Identify what changed that's causing excessive rate limit hits


## Remove Pre-emptive Rate Limiting (Option 4)

- [x] Remove 30-second sliding window check from rateLimiter.waitIfNeeded()
- [x] Trust Spotify SDK to handle rate limiting (it already throws "exceeded its rate limits" errors)
- [x] Keep 30s cooldown handling when we hit actual rate limits
- [x] Update UI tooltips to show accurate status ("All operations will automatically resume after cooldown")
- [x] Verify jobs auto-resume gracefully after cooldown expires - Confirmed: waitIfNeeded called before every API call, respects cooldown
- [ ] Test that 1000+ song playlists work again - Ready for user testing

## Critical Bug - getUserPlaylists Still Calling waitIfNeeded

- [x] Remove `waitIfNeeded` call from `getUserPlaylists` - it's pre-emptively blocking requests
- [x] Only keep `waitIfNeeded` in `createCleanedPlaylist` where we add tracks in bulk
- [x] Let getUserPlaylists call Spotify API directly and handle errors naturally
- [x] Add 5-minute cache to playlists query to prevent repeated API calls


## UI Bug - Dropdown Not Showing After Refresh

- [x] Fix playlist selector to show dropdown when playlists data exists (from cache)
- [x] Change logic from checking `playlists.isError` to checking `playlists.data` existence
- [x] Show dropdown whenever we have playlist data, regardless of whether last fetch had error


## Dropdown Still Not Showing After Refresh - ROOT CAUSE FOUND

- [x] Investigate: User has NEVER successfully loaded playlists (always rate limited)
- [x] React Query cache requires at least ONE successful fetch to have data
- [x] User is stuck in rate limit loop - every page load triggers new fetch which hits rate limit
- [ ] Solution: User needs to disconnect and reconnect Spotify to reset rate limit state
- [ ] Or wait 5+ minutes without touching the page to let rate limit fully expire


## Solution: Make Playlist Fetch Manual

- [x] Change playlists query to `enabled: false` (manual fetch only)
- [x] Add "Load Playlists" button that user clicks when ready
- [x] This prevents automatic fetching on every page load
- [x] User can control when to fetch and avoid rate limits
- [x] URL input remains as fallback option
- [x] Show "Refresh Playlists" button when dropdown is visible
- [x] Update placeholder text to guide users to click button


## Infinite Cache for Playlists

- [x] Change staleTime from 5 minutes to Infinity
- [x] Playlists will stay cached forever until user clicks refresh button
- [x] Eliminates all automatic refetching that could trigger rate limits
- [x] User has full control over when to fetch fresh data


## localStorage Persistence + Timestamp

- [x] Install @tanstack/react-query-persist-client for localStorage persistence
- [x] Configure persistQueryClient with localStorage adapter
- [x] Add timestamp tracking when playlists are loaded (using dataUpdatedAt)
- [x] Display "X minutes ago" next to Refresh button
- [x] Show timestamp updates in real-time (updates every minute)


## 24-Hour Rate Limit Auto-Resume

- [x] Detect 24-hour rate limit timeout (vs 30-second rate limit)
- [x] Schedule automatic retry for 24 hours from detection
- [x] Update status message to show exact resume time (e.g., "Will auto-resume at 5:09 PM tomorrow")
- [x] Prevent wasted retry attempts during 24-hour timeout
- [x] Update UI to display 24-hour retry schedule prominently
- [ ] Test with real 24-hour rate limit scenario (user testing required)


## Job Failure Investigation

- [x] Query database for recent failed jobs
- [x] Analyze error logs and error patterns
- [x] Identify root cause of job failures (error.message was undefined/empty)
- [x] Implement improved error logging with better fallbacks
- [ ] Test fix with real job execution (user testing required)


## Critical Bug - Job Keeps Restarting

- [x] Investigate why analyzing process restarts from beginning
- [x] Check if watchdog is falsely detecting job as stuck (not the cause)
- [x] Check if server restart/hibernation is resetting jobs (ROOT CAUSE FOUND)
- [x] Check if queue system is starting duplicate jobs (not the cause)
- [x] Identify root cause: startup cleanup was resetting ALL active jobs on every server wake
- [x] Implement fix: only reset jobs inactive for 10+ minutes (truly stuck)
- [ ] Test fix with real job execution (user testing required)


## Resume Mechanism Improvements

- [x] Modified startup reset to properly resume interrupted jobs
- [ ] Change checkpoint frequency from every 100 tracks to every track (not yet implemented)
- [x] Prevent duplicate tracks when resuming (analysis phase now checks for existing tracks)
- [ ] Test resume mechanism with real job interruption (user testing required)

## Critical Bug - Track Analysis Duplicating

- [x] Investigate why same tracks appear multiple times in analysis results (ROOT CAUSE: job re-runs analysis on resume)
- [x] Fix by checking for existing tracks before re-analyzing
- [x] Jobs now skip analysis phase if tracks already exist in database
- [x] Startup cleanup resets interrupted jobs to pending for proper resume
- [ ] Test fix with real job execution (user testing required)
- [ ] Clear existing duplicate track records from database if needed


## Per-Track Checkpointing Implementation

- [x] Update resumeFromTrack after EVERY track addition (not every 100)
- [x] Save progress to database after each track
- [ ] Test resume at random interruption points (user testing required)
- [ ] Verify no duplicate tracks are added on resume (user testing required)
- [ ] Measure performance impact of per-track database writes (monitor in production)


## Job 1920001 Failure Investigation

- [x] Query database for job 1920001 details (status, error message, progress)
- [x] Check error_logs table for all errors related to job 1920001
- [x] Check UI - shows "Error: Unknown error occurred"
- [x] User reports: Job successfully added 3431 tracks, then failed
- [x] Per-track checkpointing worked fine for 3431 tracks (not a systematic issue)
- [x] ROOT CAUSE FOUND: updateJobProgress has no timeout/error handling
- [x] When checkpoint write fails/times out, it throws error that crashes entire job
- [x] FIX: Added 5-second timeout and error handling to updateJobProgress
- [x] Job will now continue even if individual checkpoints fail


## Permanent Cancel Button for Failed Jobs

- [x] Updated cancelJob to clear nextRetryAt and set completedAt
- [x] Modified cancel mutation to allow cancelling failed jobs with pending retries
- [x] Added "Cancel Job" button to JobStatus UI for failed jobs with nextRetryAt
- [x] Button shows for running jobs OR failed jobs with pending retries
- [x] After cancellation, job marked as permanently failed (no retry)
- [ ] Test cancellation prevents job from retrying (user testing required)

## 24-Hour Rate Limit Auto-Retry

- [x] Detect 24-hour rate limit in job processing (after 5 failed retries)
- [x] Throw RATE_LIMIT_24H error to trigger job-level retry
- [x] Added customDelayMs parameter to scheduleJobRetry for 24-hour delays
- [x] Job-level error handler schedules 24-hour retry automatically
- [x] Show countdown in job status: "Will auto-retry in 23h 45m"
- [x] Job automatically resumes after 24 hours without user action
- [ ] Test with simulated 24-hour rate limit (user testing required)

## Remove Global Rate Limit Banner

- [x] Removed yellow rate limit warning banner from Home page
- [x] Removed getRateLimits query polling (every 5 seconds)
- [x] Rate limit handling remains in backend (for job processing)
- [x] Users see job-specific retry countdowns in JobStatus page


## CRITICAL: Track Duplication Bug on Retry

- [x] **ISSUE**: Tracks being added 3x to cleaned playlist on retry
- [x] ROOT CAUSE: Resume logic trusts checkpoint but doesn't verify actual playlist
- [x] When resumeFromTrack=3430, code starts at index 3430 (track #3431)
- [x] But if playlist only has 3000 tracks, it re-adds tracks 3000-3429!
- [x] **FIX IMPLEMENTED**: Query Spotify playlist.tracks.total before resume
- [x] Use actual track count as startIndex (source of truth)
- [x] Log mismatch warnings for debugging
- [ ] Test fix with retry on job 1920001
- [ ] Verify no duplicates in cleaned playlist after fix
- [ ] Add UI indicator showing "Last saved: track X" (next phase)


## Checkpoint Performance Optimization

- [x] Changed checkpoint frequency from every track to every 10 tracks
- [x] Reduces database writes from 5000 to 500 for 5000-track playlist (10x improvement)
- [x] Still saves at completion to ensure final state is captured
- [x] Resume uses actual Spotify playlist track count (not checkpoint), so safe
- [x] Added "Last saved: track 3590 (checkpoints every 10 tracks)" indicator
- [x] Shows checkpoint status in real-time during playlist creation
- [x] Green dot indicator shows checkpoint is working
- [ ] Monitor database performance improvement in production (user testing)


## Playlist Verification on Resume

- [x] Fetch last track from Spotify playlist on resume (using offset)
- [x] Compare last track ID with expected track ID from validTrackIds array
- [x] If mismatch detected, log error with expected vs actual IDs
- [x] Recovery strategy: Continue from actualTrackCount (safest option)
- [x] Added verification logs with ✓/✗ symbols for easy debugging
- [x] Non-fatal errors - verification failure doesn't stop job

## Checkpoint Interval Optimization (10 → 100)

- [x] Changed checkpoint frequency from every 10 to every 100 tracks
- [x] Reduces database writes from 500 to 50 for 5000-track playlist (10x improvement)
- [x] Safe because verification checks actual playlist state on resume
- [x] Updated UI text: "checkpoints every 100 tracks"
- [x] Added verification to catch any gaps between checkpoint and actual state
- [ ] Test with large playlist to verify performance improvement (user testing)


## Smart Recovery on Verification Failure

- [ ] When verification fails, fetch last 100 tracks from playlist
- [ ] Scan backwards to find last matching track with expected sequence
- [ ] Calculate how many mismatched tracks to delete
- [ ] Use Spotify removeItemsFromPlaylist API to delete mismatched tracks
- [ ] Log recovery action: "Deleted X mismatched tracks, resuming from track Y"
- [ ] Resume from last matching track + 1
- [ ] Handle edge case: No matching tracks found (delete all, start from 0)
- [ ] Handle edge case: All tracks match (no deletion needed)
- [ ] Add recovery status to job statusMessage for user visibility


## CRITICAL: Track Count Bug (9k instead of 4k) - FIXED

- [x] NEW JOB showing totalTrackCount as 9922 when should be ~4k
- [x] currentTrackCount jumping backwards (100 → 40)
- [x] ROOT CAUSE: saveTracks() doesn't delete existing tracks before inserting
- [x] When job retries and runs analysis again, tracks get inserted TWICE
- [x] This causes totalTrackCount to double (4k → 9k)
- [x] FIX: Added deletion of existing tracks before inserting new ones
- [x] Now saveTracks() deletes all tracks for jobId before inserting
- [ ] Test fix with new job to verify totalTrackCount is correct


## Fix Error Display - Show Only Primary Error

- [x] JobStatus was showing multiple stacked errors (confusing)
- [x] Now shows only the MOST RELEVANT error message
- [x] Priority order: Cancellation > 5-day timeout > Other errors
- [x] Removed redundant error messages from UI
- [x] Detailed errors kept in server logs for debugging
- [x] Track progress now visible even when job fails (not hidden)

## Spotify Development Mode User Allowlist

- [x] Detect Spotify API 403 errors: "User not registered in developer dashboard"
- [x] Show user-friendly error message when user is not allowlisted
- [x] Message: "This app is in Beta (Spotify Development Mode with 25-user limit)"
- [x] Instruct: "Contact weijunswj@gmail.com to request access"
- [ ] Add FAQ section on home page explaining Development Mode limitations
- [ ] Consider adding banner on home page: "Beta Access - Contact creator to join"


## UI Fixes for Failed Jobs with Retry

- [x] "Error: Unknown error occurred" banner was showing when retry scheduled
- [x] Now hides error banner if nextRetryAt exists (retry scheduled)
- [x] Progress UI now shows even when job is failed (if totalTrackCount exists)
- [x] Track progress visible: "X / Y tracks" with progress bar
- [x] History page now conditionally shows stats for completed jobs
- [x] Stats only shown when originalCount is not null (has data)


## UI Fixes - Stats Display and Error Messages

- [x] Completed job not showing "Original Tracks" and "Final Tracks" numbers (just labels)
- [x] Added fallback values (?? '-') to show '-' when values are null
- [x] Retry time missing date - now shows "19/01/2026, 23:08:34" with toLocaleString()
- [x] History page showing wrong error for all failed jobs ("exceeded 5-day timeout")
- [x] Now shows actual error: "Cancelled by user" vs "Exceeded 5-day timeout"
- [x] Checks job.errorMessage for cancellation, retryCount for timeout

## Automatic Retry Not Working

- [x] Fix automatic retry mechanism not picking up jobs with past nextRetryAt timestamps (job 1980001 should have resumed 10 hours ago)
- [x] Improve retry UI to always show scheduled time (even if in the past) instead of "Retry pending..."

## Critical Bugs - Resume Logic Broken

- [x] Tracks being added 4 times after resume (job 1980001) - Fixed: startIndex now uses actualTrackCount when smart recovery fails
- [x] Track count jumping backwards during resume - Fixed by using actualTrackCount
- [x] Add hourly polling to check for overdue retry jobs (not just on server startup) - Polls every 60 minutes

## Sandbox Hibernation Issue

- [x] Hourly retry polling doesn't work when sandbox hibernates - server only wakes up when user opens webpage
- [x] Need solution to ensure retry jobs auto-resume without requiring webpage visits - Added lazy retry check middleware that runs on every tRPC request

## Job 1980001 Issues

- [x] Job completion page showing null/missing track counts (Original Tracks: -, Final Tracks: -) - Fixed: Added count calculation when reconstructing analysis from existing tracks
- [x] Track analysis says 4984 tracks kept but Spotify playlist only has 4983 tracks (1 track missing) - Expected: 1 track has invalid Spotify ID and was correctly skipped

## Job 2010001 Issues

- [x] Job completion page showing null/missing track counts (Original Tracks: -, Final Tracks: -) - Fixed: Backfilled counts in database + fixed resume logic
- [x] Track analysis says 4984 tracks kept but Spotify playlist only has 4983 tracks (1 track missing) - Expected: 1 track ("看淡" by 田馥甄) has invalid Spotify ID (unknownHebeTien) and was correctly skipped


## Skipped Tracks Feature

- [x] Add "skipped" status to tracks table for tracks with invalid Spotify IDs - Uses existing reason field
- [x] Update CSV export to include "Skipped" column - Status shows Kept/Removed/Skipped
- [x] Display skipped tracks section in job status UI with warning banner - Orange banner with expandable details
- [x] Show skipped track details (name, artist, album, reason: "Invalid Spotify ID") - Displays in expandable list


## Job 2040001 Issue

- [x] Job 2040001 only has 700 tracks instead of 5048 - Spotify API pagination stopped prematurely (response.next returned null at 700 tracks)
- [x] Root cause: Database pool health check was closing pool during long-running operations, causing fetch to fail silently
- [x] Fixed: Added active operation tracking to prevent pool closure during jobs
- [x] Fixed: Added validation to fetchPlaylistTracks to detect incomplete fetches and fail with clear error message

## Spotify API March 2026 Migration

- [x] Fix endpoint rename: /playlists/{id}/tracks → /playlists/{id}/items (SDK handles this internally, no change needed)
- [x] Fix field rename: playlist.tracks → playlist.items (including playlist.tracks.total) - Updated all 4 occurrences with dual-field fallback
- [x] Handle removed track fields gracefully: email, country, product from GET /me now return null if absent

## Migrate to Liked Songs Feature

- [x] Add new jobType enum value: "liked_songs_migration" to schema (no existing values changed)
- [x] Add new DB helper: getLikedSongsMigrationJob (separate from existing getJob)
- [x] New server file: server/likedSongsMigration.ts - fetchLikedTrackIds, migratePlaylistToLikedSongs
- [x] New tRPC procedure: playlist.startLikedSongsMigration (new, does not touch existing procedures)
- [x] New job processor branch for liked_songs_migration job type in jobQueue.ts
- [x] UI: Add "Migrate to Liked Songs" option on Home.tsx submission form (2-button mode selector)
- [x] UI: Job status page handles liked_songs_migration type (shows added/skipped counts)
- [x] Warning banner: "Sort Liked Songs by Recently Added for correct order"
- [x] No modifications to existing playlist dedup functions
- [x] 11 vitest tests passing for migration logic

## Landing Page + Resume Support (Mar 2026)

- [x] Update landing page feature cards to surface "Migrate to Liked Songs" feature - Hero updated to 4 cards, subtitle updated
- [x] Add resume support for interrupted liked songs migration jobs (checkpoint every 100 tracks) - Saves resumeFromTrack every 100 added, resumes from correct offset

## Job 2100001 Bug Fix

- [x] Fix saveItems SDK call in likedSongsMigration.ts - Changed to spotify.currentUser.tracks.saveTracks(ids) with track IDs (not URIs)

## OAuth Scope Fix

- [x] Add user-library-modify and user-library-read to Spotify OAuth scopes
- [x] Force re-auth for existing users - deleted old token from DB, job 2100001 set to failed with clear message

## Job 2130002 Failure

- [x] Investigate why job 2130002 failed - Same 403 scope issue, Spotify cached old token without new scopes
- [x] Add scope validation check before starting Liked Songs migration job (fail fast with clear error) - Probes hasSavedTracks at start, throws nonRetryable error on 403
- [x] Add UI banner prompting user to revoke app access in Spotify settings when scope error detected - Amber banner with direct link to spotify.com/account/apps

## Job 2130003 Failure - saveTracks body format bug

- [ ] Fix saveTracksToLiked: SDK sends bare array but Spotify PUT /me/tracks requires {"ids": [...]} body - bypass SDK and use fetch directly

## Clear Liked Songs Before Migration

- [x] Add clearAllLikedSongs() function using DELETE /me/tracks in batches of 50
- [x] Add clearBeforeMigrate option to migratePlaylistToLikedSongs
- [x] Add clearBeforeMigrate boolean to job schema and startLikedSongsMigration input
- [x] Add UI toggle "Clear existing Liked Songs first" on Home page
- [x] Update job status display to show clearing phase progress

## Bug: Clear-before-migrate adds wrong/only 1 track to Liked Songs

- [x] Investigate why migration reports 32 added but Liked Songs shows 1 wrong track
- [x] Fix the saveTracksToLiked or clearAllLikedSongs race condition / wrong track ID issue

## Bug: clearBeforeMigrate skips all tracks due to stale Spotify cache

- [x] Skip checkTracksLiked when clearBeforeMigrate=true (library is empty, no need to check)

## Cleanup & Documentation

- [x] Remove dead Python files (concert_finder.py, playlist_cleaner.py, rate_limiter.py, spotify_analyzer.py)
- [x] Remove dead server files (concerts.ts, spotifyService.ts, debug.ts)
- [x] Remove unused frontend components (ComponentShowcase, AIChatBox, DashboardLayout, DashboardLayoutSkeleton, Map, ManusDialog)
- [x] Remove searching_concerts dead status from History.tsx
- [x] Write professional README.md

## Performance - Job Queue Throttling

- [ ] Investigate why job runs slow (~600 tracks/5hrs) when browser closed vs fast (~300 tracks/3min) when browser open
- [ ] Add keep-alive mechanism to prevent server throttling
- [ ] Optimise job queue for background running

## Performance - Job Queue Throttling

- [ ] Investigate why job runs slow when browser closed vs fast when browser open
- [ ] Add keep-alive mechanism to prevent server throttling
- [ ] Optimise job queue for background running

## Fixes - Retry Delay & Checkpoint Display

- [x] Change default retry delay from 120s to 30s for general errors
- [x] Fix stale checkpoint display in UI (checkpoint write retry on DB connection drop)

## Bug Fix - Resume Crash on getPlaylist
- [x] Wrap resume getPlaylist call in try/catch with token refresh retry
- [x] Skip smart verification scan when actualTrackCount > checkpoint (trust Spotify's count)

## Feature - Error Message Display in Job Status UI
- [x] Expose lastError field from jobs table in the getJobStatus tRPC procedure
- [x] Show error message in JobStatus.tsx when job is failed (already in place)
- [x] Show error message in History.tsx job cards (added Reason: line in orange banner)

## Job Speed Investigation (Browser-closed throttle)

- [x] Audit per-track timing logs in spotify.ts to identify which step is slow (API call vs DB vs onProgress)
- [x] Check if onProgress callback is the bottleneck (it calls updateJob which does a DB write every track) - ROOT CAUSE CONFIRMED
- [x] Investigate whether the delay between tracks is caused by the 1s slowMode delay being applied even in batch mode
- [x] Check if the Manus sandbox throttles Node.js CPU/network when no browser tab is open
- [x] Add server-side keep-alive heartbeat (background interval ping) to prevent sandbox throttling - Added 30s SELECT 1 ping
- [x] Reduce DB write frequency in onProgress (throttled to every 2s max, was every track)
- [x] Throttle checkCancelled DB reads (every 5s max, was every track)
- [ ] Test speed with browser closed after fix (needs a real job to verify)

## Security — Rate Limiting (GitHub CodeQL alerts #1 and #2)
- [x] Add express-rate-limit package
- [x] Apply viteHtmlLimiter to setupVite app.use("*") handler (alert #1, vite.ts:24)
- [x] Apply staticFallbackLimiter to serveStatic app.use("*") handler (alert #2, vite.ts:64)
