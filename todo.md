# Project TODO

## Critical Bugs

### require is not defined Error
- [x] Fix ES module import issue in spotify.ts (used require('fs') instead of import)
- [x] Replace require('fs') with proper ES module import
- [ ] Test playlist creation after fix

### Deduplication Logic Issue
- [x] "Scream Aim Fire" from deluxe album not being removed as duplicate
- [x] Issue: Album type grouping preventing removal of true duplicates
- [x] Clarified: "Song X" from "Album" and "Song X" from "Album (Deluxe)" should be treated as SAME
- [x] Fix: Removed "deluxe" from special version detection
- [x] Now only Acoustic/Live/Remix/Remaster are treated as different versions
- [x] Deluxe/Expanded/Anniversary editions are treated as same song (duplicate removed)

## Feature Requests

### Concert Feature Updates
- [x] Remove Ticketmaster integration completely
- [x] Remove "Use Ticketmaster API" checkbox
- [x] Label concert info provider as "Bandsintown" (the API we're actually using)
- [x] Remove API call limit text box at bottom (no longer needed)
- [x] Update country dropdown to show all major countries (44 countries now available)
- [x] Expanded from 10 countries to 44 countries including all major markets

### UI Improvements
- [x] Remove "Remove unavailable tracks" checkbox (feature no longer needed since unavailable tracks can't be added anyway)
- [x] Replace "Analyzed X songs" counter with time elapsed display
- [x] Show format like "Elapsed: 2m 34s" - implemented with live updating timer
- [x] Update progress display to show time instead of track count

## Completed Features

- [x] Album type differentiation (studio vs acoustic/live/deluxe treated as different songs)
- [x] Non-English character handling (punctuation and Chinese/Japanese preserved)
- [x] Case sensitivity (case-insensitive comparison)
- [x] Playlist order preservation (sorted by addedAt timestamp)
- [x] CSV export timing (available after analysis completes)
- [x] Comprehensive test coverage (33 tests passing)
- [x] Double validation for track IDs
- [x] Detailed error logging


## Critical Bug - React Hooks Violation
- [x] "Rendered more hooks than during the previous render" error in JobStatus
- [x] Root cause: useState and useEffect for elapsed time added AFTER conditional returns
- [x] Fix: Move all hooks to top of component before any conditional logic
- [x] React Rules: Hooks must be called in same order every render
- [x] Used optional chaining to handle undefined data safely


## UI Cleanup
- [x] Remove obsolete "Cleaning Settings" card from JobStatus page
- [x] Card shows "Removed unavailable tracks" badge which is no longer relevant
- [x] Feature was removed but UI element remained


## Minor Fix
- [x] Fix padding typo: "024px" should be "24px" in JobStatus


## Fix Duplicate Style Attribute
- [x] Remove duplicate style attribute in Home.tsx line 229
- [x] Merge into single style attribute with paddingTop: 20px, paddingBottom: 20px


## Invalid base62 ID Error - Investigation
- [x] Check /tmp/ for debug batch files (batch-19-debug.txt, batch-20-debug.txt, etc.) - FOUND
- [x] Review server logs to see which batch failed - Batch 20
- [x] Identify the specific invalid track IDs - "unknownHebeTien" (line 6 in batch-20-debug.txt)
- [x] Determine why validation isn't catching them - Validation checks for "unknown-" but ID is "unknownHebeTien" (no hyphen)
- [x] Fix the root cause - Update validation to catch IDs starting with "unknown" (with or without hyphen)
- [x] Updated isValidSpotifyId() in both routers.ts and spotify.ts to use id.toLowerCase().startsWith('unknown')


## Critical Bugs - User Reported

### Awen Double Removal Bug
- [x] Both "Awen" tracks marked as "Removed" instead of keeping the oldest
- [x] Both show reason: "Duplicate track, kept oldest (added 3/11/2025)"
- [x] Expected: One kept (3/11/2025), one removed (3/14/2025)
- [x] Root cause: Track matching used only Spotify ID, so both instances matched same removed track
- [x] Fix: Use unique key (ID + addedAt timestamp) to distinguish duplicate instances

### Na Na Na Not Detected as Duplicate
- [ ] "Na Na Na" from "Danger Days" (2015-09-19 08:03:17) - Kept
- [ ] "Na Na Na" from "May Death Never Stop You" (2015-09-19 08:02:52) - Kept
- [ ] Both kept despite being same song from different albums
- [ ] Need to verify: Are these different album types or should they be duplicates?

### CSV Sort Order Wrong
- [x] Database query returns tracks in DESC order (newest first) - line 83 in jobsDb.ts
- [ ] Need to verify: Is the issue in CSV export or in UI display?
- [ ] User says: default order is correct but backwards (wants newest at top)
- [ ] User says: clicking "Sort by Newest" shows oldest first (reversed)
- [ ] Skipping for now - need user clarification on expected behavior

### Warning Banner Needed
- [x] Add prominent warning banner on results page
- [x] Message: "⚠️ Please review the results carefully - some songs may have been incorrectly identified as duplicates"
- [x] Encourage users to check CSV export before accepting cleaned playlist
- [x] Added yellow warning card with AlertCircle icon above Track Analysis section
- [x] Includes tip about checking for different album types (Acoustic, Live, Deluxe)


## Fix Duplicate Style in Warning Banner
- [x] Remove duplicate style attribute in JobStatus.tsx line 299
- [x] Keep only style={{paddingTop: '0px'}}


## Na Na Na / Planetary (GO!) Not Detected as Duplicates
- [x] Both tracks appear twice (from "Danger Days" and "May Death Never Stop You")
- [x] Both kept instead of one being removed
- [x] Both albums should be classified as "studio" type
- [x] Added debug logging to see grouping keys for these specific tracks
- [ ] Hypothesis: Track names likely have differences in parentheses/punctuation
  - Example: "Na Na Na" vs "Na Na Na (Na Na Na Na Na Na Na Na Na)"
  - Current normalization only lowercases, doesn't strip parentheses/punctuation
  - May need more aggressive normalization to detect these as duplicates
- [ ] **WAITING FOR USER**: Need to run cleaning job to capture debug logs showing actual track names


## Sorting Issues in Cleaned Spotify Playlist
- [x] MISUNDERSTOOD: User wants oldest first, newest last (chronological order)
- [x] Spotify assigns current timestamp to all tracks when creating new playlist
- [x] Cannot preserve original addedAt dates - all tracks show "3 minutes ago"
- [x] Solution: Sort ASC (oldest first) so position reflects original timeline
- [x] Position 1 = oldest track, last position = newest track
- [x] Fixed: Reversed back to ASC order (line 310 in routers.ts)


## Concert Search Not Working
- [x] Concert search timing out (was 60s timeout)
- [x] Fixed: Limited to top 50 most frequent artists (sorted by track count)
- [x] Fixed: Increased timeout to 120 seconds
- [x] Added logging to show how many artists are being searched
- [x] Root cause: Too many unique artists in large playlists (5000+ tracks)

## Spotify Sorting Limitation
- [x] "Recently added" sorting doesn't work in cleaned playlist
- [x] All tracks have same timestamp ("3 minutes ago")
- [x] Spotify API doesn't allow setting custom timestamps
- [x] Custom order works correctly (preserves timeline by position)
- [x] Solution: Add delay between track batches to create different timestamps
- [x] Implemented: 2 second delay between each batch of 100 tracks
- [x] Now each batch gets a different timestamp, enabling "Recently added" sorting


## NEW ISSUES TO FIX

### Sorting Still Not Working
- [x] 2 second delay not sufficient - timestamps still too close
- [x] Increased delay to 5 seconds between batches
- [ ] Need user to test with actual playlist to verify timestamps
- [ ] For 5000 tracks: ~50 batches × 5 seconds = ~250 seconds (~4 minutes)

### Concert Search Broken
- [x] Bandsintown API returning 0 results
- [x] Root cause: Missing required `app_id` parameter
- [x] Fixed: Added `app_id=spotify-playlist-cleaner` to API URL
- [x] Bandsintown API requires app_id for all requests
- [ ] Need to test with user's playlist

### Country Dropdown Not Sorted
- [x] Country selection dropdown needs alphabetical sorting
- [x] Fixed: Sorted all countries alphabetically by name
- [x] Now easier to find countries in the dropdown


## Bandsintown Date Parameter Missing
- [x] API not searching full year - missing date parameter
- [x] Added date range parameter to search upcoming events
- [x] Format: `date=2024-11-25,2025-11-25` for 1 year range
- [x] Now calculates today + 1 year dynamically
- [x] Should now return all events in the next 12 months

## Sorting Still Not Working
- [ ] 5 second delay still not sufficient
- [ ] Need to investigate if Spotify API is actually creating different timestamps
- [ ] May need to try different approach or accept limitation


## Concert Search Still Not Working
- [ ] User tested with "Bullet for My Valentine" + Mexico
- [ ] Bandsintown website shows concert on Nov 29 in Mexico
- [ ] Our app returns 0 results
- [ ] Need to test API directly to see what's wrong
- [ ] Possible issues:
  - Artist name encoding/matching
  - Country code filtering not working
  - API response format different than expected
  - Rate limiting or blocking


## Replace Bandsintown with Ticketmaster API
- [x] Research Ticketmaster Discovery API endpoints
- [x] Replace concert search implementation
- [x] Add TICKETMASTER_API_KEY to secrets (user needs to provide)
- [x] Update UI to reflect Ticketmaster instead of Bandsintown
- [x] Create registration guide (TICKETMASTER_SETUP.md)
- [ ] User needs to register and add API key to enable feature


## Remove Concert Feature & Redesign
- [ ] Remove concert search from backend (routers.ts)
- [ ] Remove concert database operations (jobsDb.ts)
- [ ] Remove concerts.ts file
- [ ] Remove country selector from UI
- [ ] Redesign homepage without concert references
- [ ] Update app title and description
- [ ] Clean up job status page (remove concert display)

## Add Slow Mode Option
- [ ] Add "preserveTimestamps" boolean option to job input
- [ ] When enabled: 1 minute delay between each track (not batches)
- [ ] When disabled (default): No delay, fast creation
- [ ] Add checkbox in UI with explanation
- [ ] Update job processing logic
- [ ] Show estimated time in UI based on mode


## CSV Download for Cleaned Playlist
- [x] Add endpoint to fetch cleaned playlist tracks from Spotify
- [x] Include track name, artist, album, added_at timestamp
- [x] Generate CSV with proper formatting
- [x] Add download button in job status page
- [x] Show timestamp in human-readable format

## Slow Mode Implementation
- [x] Change slow mode to: 1 track per API call (not batches)
- [x] Add 3 second delay between each track
- [x] Update estimated time calculation in UI (tracks * 3 / 60 minutes)
- [x] Pass slowMode flag to createCleanedPlaylist function
- [x] Default is fast mode (no delay)
- [ ] User needs to test with actual playlist


## NEW FIXES NEEDED

- [x] Remove "Cost Protection" card from homepage
- [x] Fix cleaned CSV download button - only show after job completes with cleaned playlist
- [x] Increase slow mode delay from 3s to 10s per track
- [x] Update estimated time calculation for 10s delay (tracks * 10 / 60 minutes)
- [ ] User needs to test sorting with 10s delay


## Remove Concerts & Add Real-time Progress

- [ ] Remove "Concerts Found" section from JobStatus page
- [ ] Add real-time progress tracking for playlist creation
- [ ] Show "Adding track X/Y" during playlist creation
- [ ] Display total tracks added and total removed in real-time
- [ ] Update progress automatically as tracks are being added

- [ ] Add delay selector dropdown (1s, 3s, 5s, 10s, 15s, 30s, 60s)
- [ ] Pass selected delay to backend
- [ ] Use selected delay instead of hardcoded 10s

- [x] Change delay selector to 1-5 seconds (1s increments), default 3s
- [x] Remove "Download Cleaned Playlist CSV" button
- [x] Add automatic token refresh when "Bad or expired token" error occurs
- [x] Add retry logic with maximum 5 attempts to prevent infinite loop
- [x] Resume playlist creation from where it left off after token refresh (automatic with retry logic)


## BUG: delaySeconds not being passed from frontend
- [x] Add delaySeconds to startJob input schema in routers.ts
- [x] Pass delaySeconds from Home.tsx when calling startJob mutation
- [x] Update backend to use input.delaySeconds instead of hardcoded 3
- [x] delaySeconds now properly flows from frontend to backend


## NEW REQUIREMENTS

### Force Slow Mode Always On
- [x] Remove slow mode checkbox
- [x] Force slowMode to always be true
- [x] Change default delay to 1 second
- [x] Keep dropdown for 1-5 seconds in 1s increments
- [x] Update instruction text: "Increase delay if 'Recently added' sorting doesn't work as expected"

### Show Analysis Results Only After Completion
- [x] Hide export CSV button until analysis is complete
- [x] Hide check warning until analysis is complete
- [x] Show these elements only when status is 'creating_playlist' or 'completed'
- Note: Track list table still shown during analysis (intentional for progress visibility)

### Investigate Failed Job
- [x] Check logs for WJ playlist job that stopped halfway
- [x] Root cause: Spotify token expired after 1 hour at track 1530
- [x] Issue: Spotify SDK initialized without refresh token (line 44 in spotify.ts)
- [x] Solution: Add proactive token refresh during long playlist creation
- [x] Implemented: Token refresh callback in createCleanedPlaylist function
- [x] On token expiration error: Call getValidSpotifyToken to refresh
- [x] Update Spotify client with new token and retry failed track
- [x] Retry logic: 5 attempts per track with automatic token refresh


## NEW USER-REPORTED ISSUES

### "Already Clean" Banner Showing Incorrectly
- [x] Banner shows while tracks are being added (e.g., "Adding tracks 111/4984")
- [x] Banner should ONLY show when removedCount === 0 (no tracks removed)
- [x] Currently showing because of wrong condition check
- [x] Fix: Only show banner when job.status === 'completed' AND removedCount === 0

### Export CSV/Warning/Track Table Showing Too Early
- [x] Currently showing during analysis phase
- [x] Should ONLY show after first track is added to new playlist
- [x] Condition: (job.status === 'creating_playlist' AND job.currentTrackCount > 0) OR job.status === 'completed'
- [x] Applied to: Export CSV button, warning banner, and track analysis table

### Add Batch Mode to Delay Dropdown
- [x] Add "Batch mode (100 tracks at once, no delay)" option to dropdown
- [x] Remove separate checkbox, integrate into delay selector
- [x] Options: Batch mode (0), 1s, 2s, 3s, 4s, 5s
- [x] When batch mode selected (0): slowMode = false
- [x] When 1-5s selected: slowMode = true with selected delay
- [x] Updated estimated time calculation for batch mode
- [x] Added dynamic description based on selected mode


## CRITICAL: Refresh Token Not Being Stored

### Issue
- [ ] Jobs failing at ~1 hour mark (track 3513) with token refresh error
- [ ] Error: "refresh_token must be supplied" when trying to refresh
- [ ] User is still connected to Spotify but refresh token is NULL in database
- [ ] Root cause: Refresh token not being saved during OAuth callback

### Investigation Needed
- [ ] Check OAuth callback handler - is it receiving refresh token from Spotify?
- [ ] Check storeSpotifyToken function - is it saving the refresh token?
- [ ] Verify Spotify OAuth scopes include offline_access if needed
- [ ] Check if refresh token is being passed correctly from callback to storage

### Expected Behavior
- [ ] When user connects Spotify, both access token AND refresh token should be stored
- [ ] When access token expires (after 1 hour), refresh token should be used to get new access token
- [ ] Job should continue without failure even if it takes multiple hours


## NEW CRITICAL ISSUES

### Spotify OAuth Redirect URL Error on Published Domain
- [ ] Error: "INVALID_CLIENT: Invalid redirect URL" when connecting Spotify on published domain
- [ ] Root cause: Spotify Developer Dashboard only has dev domain registered
- [ ] Need to add published domain redirect URI to Spotify app settings
- [ ] User needs to add: https://[published-domain]/api/spotify/callback

### Job Stopping at 3269 Tracks But Timer Still Running
- [ ] Job stopped adding tracks at 3269 but timer continues
- [ ] Status shows job is still "creating_playlist"
- [ ] Possible causes:
  - Token refresh still failing (need to verify logs)
  - Rate limiting from Spotify API
  - Silent error not being caught/logged
  - Job process crashed but status not updated
- [ ] Need to investigate server logs for errors at that timestamp


## CRITICAL: Spotify Rate Limiting Issues

### Rate Limit Exceeded Error
- [x] Error: "The app has exceeded its rate limits"
- [x] Spotify limits: 30 requests/second per app, 180 requests/30s per user
- [x] Current implementation hits rate limit when adding 5000+ tracks
- [x] Added rate limit detection and exponential backoff (1s, 2s, 4s, 8s, 16s, max 30s)
- [x] Increased default delay from 1s to 2s
- [x] Added 10s delay option for safest operation
- [x] Rate limit errors now trigger automatic retry with backoff

### Preview Playlist Not Working
- [ ] Click preview playlist button - nothing happens
- [ ] Likely related to rate limiting or expired token
- [ ] Need to add error handling and user feedback

### OAuth Redirect Issue (Low Priority)
- [ ] After Spotify OAuth, redirected to Azure URL
- [ ] Manus platform shows "not allowed" error
- [ ] Connection actually works after going back to main page
- [ ] This is a Manus platform limitation, not a bug in our code


## CRITICAL: OAuth Redirect Issue

### Manus Login Required After Spotify OAuth
- [x] After Spotify OAuth callback, user is redirected to Azure URL
- [x] Manus platform asks user to sign in
- [x] User gets "not allowed to access this URL" error
- [x] Connection works after returning to main page, but UX is confusing
- [x] Root cause: OAuth callback uses Azure container URL instead of published domain
- [x] Solution: Force redirect URI to use published domain (spotifyplaylistdeduplicatoragent.manus.space)
- [x] Added PUBLISHED_DOMAIN environment variable
- [x] Updated getRedirectUri to prioritize PUBLISHED_DOMAIN over request origin


## NEW IMPROVEMENTS

### Dynamic Rate Limiting
- [x] Allow 1s delay but cap API calls to stay under Spotify limits
- [x] Spotify limits: 30 req/sec, 180 req/30sec
- [x] Track API call timestamps in sliding window (spotifyCallTimestamps array)
- [x] Automatically throttle when approaching limits (175/180 threshold)
- [x] Updated rate limit from 10/sec to 25/sec (Spotify allows 30/sec)
- [x] Added 30-second sliding window check in waitIfNeeded
- [x] Logs when throttling occurs for monitoring

### Delay Options Adjustment
- [x] Keep 1s option (with dynamic rate limiting)
- [x] Set max delay to 5s (remove 10s option)
- [x] Options: Batch (0s), 1s, 2s (default), 3s, 5s (safest)
- [x] Updated input validation to max 5 seconds


## NEW FEATURE: Real-Time Status Messages

### Add Status Text for User Visibility
- [x] Add statusMessage field to jobs table schema
- [x] Update job tracking to store current status message
- [x] Show messages for:
  - "Adding track 1234/5000..."
  - "Rate limit reached, pausing for X minutes..."
  - "Token expired, refreshing..."
  - "Retrying track 1234 (attempt 3/5)..."
  - "Adding tracks in batch mode: 1234/5000..."
- [x] Display status message in JobStatus UI below progress bar
- [x] Update status message in real-time during job execution
- [x] All status messages also logged to console for debugging


## CRITICAL ISSUES FROM USER TESTING

### Rate Limit Retry Logic is Flawed
- [x] Current: Retries 5 times in quick succession when rate limited
- [x] Problem: Rate limits don't recover in seconds, need minutes
- [x] Solution: Use exponential backoff with 1min+ delays for rate limit errors
- [x] Rate limit retry: 1min, 2min, 5min, 10min, 15min
- [x] Token/other errors: Keep current fast retry (2s, 4s, 8s, 16s, 30s)

### Token Expiration Breaks Overnight Jobs
- [x] Current: 24-hour auto-delete causes tokens to expire during long jobs
- [x] User report: Both jobs stopped halfway overnight, Spotify disconnected
- [x] Problem: deleteAt timestamp causes token deletion while job is running
- [x] Solution: Removed 24-hour auto-delete completely
- [x] Tokens now persist until user manually disconnects
- [x] Removed deleteAt field from schema and all related code

### Select Playlist Button Not Working After Reconnect
- [ ] User report: After reconnecting Spotify, select playlist button doesn't work
- [ ] Persists even after manual disconnect/reconnect
- [ ] Likely related to preview playlist issue mentioned earlier
- [ ] Need to debug: Check if getUserPlaylists is failing silently
- [ ] Check: Cookie/session state after reconnect

### Multi-Job Rate Limiting Verification
- [ ] User launched 2 playlist cleaning jobs simultaneously
- [ ] Both stopped halfway (likely token expiration, not rate limit)
- [ ] Need to verify: Is rate limiter singleton properly shared across jobs?
- [ ] Need to verify: Does sliding window work correctly with concurrent jobs?

### Delay Options
- [x] Change default back to 1s (user preference)
- [x] Add 4s option back
- [x] Options: Batch (0s), 1s (default), 2s, 3s, 4s, 5s


## NEW CRITICAL ISSUES (Dec 1)

### OAuth Token Exchange Failing
- [ ] Error: `?error=token_exchange_failed` on callback
- [ ] Likely caused by schema changes (removed deleteAt field)
- [ ] Need to check spotifyCallback.ts for errors
- [ ] Check if storeSpotifyToken is failing silently

### Select Playlist Dropdown Not Responding
- [ ] After reconnecting Spotify, dropdown doesn't react when clicked
- [ ] Likely frontend issue - query failing or returning empty
- [ ] Need to check Home.tsx playlist selector implementation
- [ ] Add error handling and logging to getUserPlaylists query

### Jobs Stuck in Permanent Loop
- [ ] Jobs can run indefinitely if something goes wrong
- [ ] Need auto-termination after 5 days
- [ ] Check for jobs in 'analyzing' or 'creating_playlist' status older than 5 days
- [ ] Mark as 'failed' with timeout error message


## JOB AUTO-TERMINATION

### Implement 5-Day Timeout for Stuck Jobs
- [x] Create cleanupStuckJobs function in jobsDb.ts
- [x] Find jobs in 'analyzing' or 'creating_playlist' status older than 5 days
- [x] Mark as 'failed' with errorMessage: "Job timed out after 5 days"
- [x] Add scheduled task to run cleanup every 6 hours
- [x] Log terminated jobs for monitoring
- [x] Runs on server startup and then every 6 hours
- [x] Cleanup runs in background without blocking server


## CRITICAL: Refresh Token Still Not Saving

### Refresh Token NULL in Database
- [x] Error: "refresh_token must be supplied" during token refresh
- [x] Added detailed logging to exchangeCodeForToken to see Spotify response
- [x] Added warning if Spotify doesn't return refresh token
- [x] Added access_type=offline parameter (though Spotify doesn't use this)
- [x] Return empty string instead of undefined if refresh token missing
- [ ] Need to verify refresh token is actually being saved after reconnect
- [ ] If still NULL, may need to revoke app access in Spotify and re-authorize

## Status Message Improvements

### Add API Rate Limit Countdown
- [x] Show countdown during delays: "Next track in 3...2...1..."
- [x] Countdown updates every second during track delays
- [x] Shows "(X/Y completed)" to give context
- [x] Makes delays transparent to users

## Retry Logic Changes

### Infinite Retry Until 5-Day Timeout
- [x] Current: Fails after 5 attempts
- [x] New: Keep retrying with 2-minute delays until 5-day timeout
- [x] Check job age at start of each retry loop
- [x] If job > 5 days old, throw error and mark as failed
- [x] Token refresh: retry immediately on success, 2-min delay on failure
- [x] Rate limit: 2-minute retry delay (simplified from exponential backoff)
- [x] All other errors: 2-minute retry delay
- [x] Countdown shows "Retrying in X seconds (attempt N)..." every 10 seconds
- [x] Only stops on 5-day timeout - prevents permanent failures from transient issues


## CRITICAL: Jobs Stuck/Frozen

### Jobs Permanently Stuck at 1129 and 1058 Tracks
- [ ] User ran 2 cleaning jobs simultaneously
- [ ] Both jobs froze and never continued
- [ ] Job 1: Stuck at 1129 tracks
- [ ] Job 2: Stuck at 1058 tracks
- [ ] Infinite retry not working - jobs should retry every 2 minutes
- [ ] Need to check server logs for errors
- [ ] Possible causes:
  - Unhandled exception in retry loop
  - Database update failing silently
  - Rate limiter blocking all requests
  - Token refresh failing without retry

### Countdown Timer Not Working
- [ ] Should show "Next track in 3...2...1..." during delays
- [ ] Currently only shows "Adding next song in 1s"
- [ ] Countdown code exists but not being called properly
- [ ] Need to verify onProgress callback is being called during countdown

### Rate Limit Handling Working But Not Visible
- [ ] User can see rate limiting is working (songs adding slower than 1/sec)
- [ ] But status message doesn't reflect this
- [ ] Should show "Waiting for rate limit..." or countdown during throttling
- [ ] Make rate limit waits transparent to user

## UI IMPROVEMENTS

### Add Total Time Taken
- [ ] Show total duration after job completes
- [ ] Calculate: completedAt - createdAt
- [ ] Display as "Completed in X minutes Y seconds"
- [ ] Show in job status page and history preview

### Clean Up History Preview
- [ ] Remove concerts section from history preview cards
- [ ] Remove estimated time after clicking preview button
- [ ] Keep preview cards minimal and focused on key stats
- [ ] Only show: playlist name, tracks kept/removed, status

### Add Error Log Visibility
- [ ] Create error_logs table to track all retry attempts
- [ ] Log: timestamp, jobId, trackNumber, errorType, errorMessage, retryAttempt
- [ ] Add "Errors" tab in JobStatus page
- [ ] Show all errors/retries for transparency and debugging
- [ ] Include: rate limit hits, token refreshes, failed attempts


## COMPLETED: Error Visibility & UI Improvements

### Jobs Stuck at 1129 and 1058 Tracks
- [x] Two jobs frozen mid-creation, not progressing
- [x] No errors in logs, jobs just stopped
- [x] Root cause: rate limiter waitIfNeeded returning false instead of waiting
- [x] Fixed: waitIfNeeded now always waits, never returns false
- [x] Added rate limit status message: "Rate limit reached, waiting X seconds..."
- [x] Moved progress reporting to after countdown for better visibility

### Countdown Timer Not Working
- [x] Status message shows "Adding next song in 1s" instead of countdown
- [x] Should show "Next track in 3...2...1..." during delays
- [x] Implemented countdown with 1-second interval updates
- [x] Shows "Next track in X seconds (Y/Z completed)" with live countdown
- [x] Progress reporting moved to after countdown for visibility

### Add Error Log Visibility
- [x] Create error_logs table to track all retry attempts
- [x] Log rate limit hits, token expiration, API errors
- [x] Add tRPC endpoint to fetch error logs by jobId
- [x] Error logs stored with: jobId, trackNumber, errorType, errorMessage, retryAttempt, createdAt
- [x] Backend logging implemented in spotify.ts retry loop
- [ ] TODO: Display error logs in JobStatus page UI (future enhancement)

### Add Total Time Taken Display
- [x] Show total duration after job completes
- [x] Calculate: completedAt - createdAt
- [x] Display in JobStatus page stats section (4th card)
- [x] Format: "Xm Ys" or just "Ys" if under 1 minute

### Clean Up History Preview UI
- [x] Remove "Concerts" from history card preview
- [x] Remove "Estimated time" after clicking Preview Playlist button
- [x] Keep: Original, Final, Removed counts
- [x] Estimated time now hidden when showPreview is true


## CRITICAL: Jobs Stuck at "Processing Playlist"

### Issue
- [x] New jobs stuck at "Processing playlist..." status
- [x] Root cause: Multiple concurrent jobs running simultaneously
- [x] Both jobs use shared rate limiter, causing race conditions
- [x] Job 1 waits for rate limit, Job 2 proceeds, both interfere with each other

### Solution Implemented
- [x] Added job cancellation endpoint (jobs.cancel mutation)
- [x] Integrated job queue to process one job at a time sequentially
- [x] Modified startJob to enqueue jobs instead of running concurrently
- [x] Job queue prevents race conditions with shared rate limiter
- [x] Jobs process in order: Job 1 completes then Job 2 starts

### Testing Needed
- [ ] Test with new playlist to verify jobs process sequentially
- [ ] Verify no more stuck jobs at same track count
- [ ] Check server logs for job queue messages
- [ ] Cancel old stuck jobs (1129 and 1058) using new endpoint
- [ ] Verify countdown timer shows live updates during rate limit waits


## Countdown Timer and Queue Status Display

### Implement Countdown Timer
- [x] Add countdown logic to status messages during rate limit waits
- [x] Show rate limit countdown in status messages
- [x] Display in JobStatus status message area
- [x] Extract countdown time from status messages

### Add Queue Status Indicator
- [x] Show "Waiting in queue..." when job is pending processing
- [x] Show queue position if multiple jobs queued
- [x] Update UI to reflect job state transitions
- [x] Enhanced JobQueue with getQueueStatus() method

### UI Enhancements
- [x] Add visual indicator (spinner/badge) for queue status
- [x] Yellow badge shows "Waiting in queue..." with spinning loader
- [x] Orange text shows rate limit countdown messages
- [x] Status message displays in JobStatus component
- [x] All tests passing (39 tests including 6 new queue tests)


## Live Countdown and UI Fixes

### Remove Duplicate Tooltip
- [ ] Find and remove red tooltip above "Elapsed time"
- [ ] Keep only the bottom tooltip below elapsed time
- [ ] Verify no duplicate tooltips in JobStatus

### Implement Live Countdown Refresh
- [ ] Add countdown timer that decrements every second
- [ ] Extract minutes/seconds from status message
- [ ] Update countdown display in real-time
- [ ] Show format: "retrying in 2m 14s..." → "2m 13s..." → etc.

### Add Cancel Job Button
- [ ] Create cancel button in JobStatus component
- [ ] Call jobs.cancel mutation when clicked
- [ ] Show confirmation dialog before canceling
- [ ] Update UI after successful cancellation

### Fix 1.3k Song Stuck Issue
- [ ] Job stuck at 1317 songs (same as previous issue)
- [ ] Simultaneous jobs now paused but still getting stuck
- [ ] Need to investigate rate limiter or API timeout
- [ ] Check if issue is specific to large playlists


## New Issues Found

### UI Improvements
- [x] Show playlist URL in pending job status (not just "Pending")
- [x] Improve countdown display: show "Next track in 1s" while keeping "X/Y completed" static
- [x] Format: "Next track in 1s (1317/4983 completed)" instead of just "1s 0s"
- [x] Added playlist URL to History page with clickable link

### Queue Auto-Continue
- [x] Verified job queue auto-continues (already implemented)
- [x] Jobs are properly enqueued in startJob endpoint
- [x] Queue processes sequentially after each job completion

### Analysis Phase Rate Limit Issue
- [x] Removed rate limiter from analysis phase
- [x] Rate limiter now only applies to playlist creation phase
- [x] Analysis should be much faster now

### Stuck Job Timeout Issue
- [x] Added 30-minute timeout protection to processJob
- [x] Job will fail with clear error message if it exceeds 30 minutes
- [x] Timeout is cleared on successful completion or error
- [x] Better error logging for debugging stuck jobs


## Playlist Name and Analysis Timing Fixes

- [x] Fixed unnamed playlist in History page
- [x] Save playlist name immediately after analysis phase
- [x] Added timing logs to measure analysis performance
- [x] Verified rate limiter removed from analysis phase
- [x] All tests passing (39/39)


## Current Issues to Fix

### Real-time Analysis Progress
- [ ] Add progress updates during analysis phase (show percentage)
- [ ] Update progress every 10-20% of tracks processed
- [ ] Show "Analyzing: 50% complete" instead of static "Analyzing..."
- [ ] Help users see job is still active on large playlists

### Playlist Name Immediate Display
- [x] Save playlist name immediately when job is triggered
- [x] Extract name from input URL or Spotify API before analysis
- [x] Display name in History page right away (not after analysis)
- [x] Fetch playlist name in startJob endpoint

### Track Addition Display Format
- [x] Change "1 second..." to "1s" format
- [x] Remove "(4/4983 completed)" portion from display
- [x] Show only "Next track in 1s" without track count
- [x] Keep track count in separate progress bar display

### Critical Fixes
- [x] Fixed 30-minute timeout to pause/resume instead of cancel
- [x] Timeout now only logs warning, doesn't fail job
- [x] Fixed job queue race condition
- [x] Improved queue synchronization to prevent concurrent processing
- [x] All 39 tests passing


## Progress and Countdown Issues

### Progress Display Bug
- [x] Progress jumps from 10% to 60% (analysis to creation phase)
- [x] Added progress callback to analyzePlaylist function
- [x] Progress updates at 50% and 75% during analysis
- [x] Progress now shows smooth progression

### Countdown Timer Bug
- [x] Fixed countdown stuck at "Next track in 1s"
- [x] Added smart countdown extraction to prevent restarting
- [x] Only updates countdown if time difference > 2 seconds
- [x] Countdown now properly decrements


## Job Queue Not Starting - FIXED

- [x] Identified root cause: processPromise not being properly tracked
- [x] Jobs stuck in "pending" status never transitioning to "analyzing"
- [x] Fixed: Added check for !this.processPromise to prevent multiple loops
- [x] Fixed: Added .finally() handler to clear promise when complete
- [x] Added detailed logging to track queue state and job transitions
- [x] Server restarted with fixes applied


## Job Queue Blocked by Old Jobs

- [x] Old stopped/failed jobs are resuming and blocking the queue
- [x] When server restarts, jobs in "analyzing" or "creating_playlist" status try to resume
- [x] These zombie jobs block new pending jobs from starting
- [x] Need to mark incomplete jobs as failed on server startup
- [x] Only truly new "pending" jobs should be processed
- [x] Created startupCleanup.ts to mark incomplete jobs as failed
- [x] Integrated startup cleanup into server initialization


## Token Refresh Not Working - FIXED

- [x] Jobs getting stuck at ~3000 tracks (1 hour mark when tokens expire)
- [x] Token refresh callback was implemented but retry counter wasn't reset
- [x] After successful token refresh, retries counter kept incrementing
- [x] Fixed: Reset retries = 0 after successful token refresh
- [x] Now token refresh properly resets retry state and continues processing


## Job Cancellation Blocks Queue

- [x] First job works fine
- [x] Cancelling a running job marks it as failed in DB
- [x] But queue state (isProcessing, processingJobId) is not cleared
- [x] Pending jobs never start after cancellation
- [x] New jobs also get stuck in pending
- [x] Need to implement proper queue cleanup on cancellation
- [x] Added checkCancelled() helper function
- [x] Added cancellation checks in analysis progress callback
- [x] Added cancellation checks before playlist creation
- [x] Added cancellation checks in playlist creation progress callback
- [x] Job now exits gracefully when cancelled, allowing queue to continue
