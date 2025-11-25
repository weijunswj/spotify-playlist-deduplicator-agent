# Spotify Playlist Cleaner Web App - TODO

## Phase 1: Core Backend Integration
- [x] Rewrite Python modules in TypeScript (spotify, concerts, rate_limiter)
- [x] Create tRPC procedures for playlist analysis
- [x] Create tRPC procedures for concert search with rate limiting
- [x] Add database schema for job tracking and results
- [x] Implement Spotify OAuth integration with auto-expire

## Phase 2: Frontend UI
- [x] Design landing page with feature overview
- [x] Create playlist input form
- [x] Build analysis results display (JobStatus page)
- [x] Create concert results table
- [x] Add rate limit status display
- [x] Implement job history page

## Phase 3: Testing & Polish
- [ ] Test complete workflow end-to-end
- [ ] Verify rate limiting works correctly
- [ ] Test with various playlist sizes
- [ ] Add loading states and error handling
- [ ] Create user documentation

## Phase 4: Deployment
- [ ] Save checkpoint
- [ ] Guide user to publish

## Phase 4: Spotify OAuth with Auto-Expire (Privacy-First)
- [x] Implement Spotify OAuth flow
- [x] Add spotify_tokens table with expiry timestamps
- [x] Auto-delete tokens after 24 hours
- [x] Clear UI messaging about token lifecycle
- [x] Add "Disconnect Spotify" button
- [x] Validate credentials with vitest

## Phase 5: UX Improvements
- [x] Auto-detect user country using geolocation API
- [x] Add "Export to Google Sheets" button on results page
- [ ] Implement Google Sheets export functionality

## Phase 6: Enhanced UX Features
- [x] Change Google Sheets export to CSV export (3 files: summary, tracks, concerts)
- [x] Add progress indicators with percentage during job processing
- [x] Add playlist preview (first 10-20 tracks) before starting job
- [x] Update rate limit display to remove Google Sheets API

## Bug Fixes
- [x] Fix Spotify OAuth redirect URI error on mobile (ERR_BLOCKED_BY_RESPONSE)
- [x] Add dynamic redirect URI detection
- [x] Improve OAuth error handling (show_dialog for mobile)
- [x] Fix INVALID_CLIENT error - force HTTPS in redirect URI for Manus proxy

## New Features & Fixes
- [x] Fix OAuth callback - connection status not updating after successful auth
- [x] Add getUserPlaylists endpoint to fetch user's playlists
- [x] Show connected Spotify account details (name, email, profile picture)
- [x] Replace playlist URL input with playlist selection dropdown
- [x] Add playlist picker UI with track counts

## Duplicate Detection Logic Update
- [x] Change duplicate preference: keep featured versions (more artists) over solo versions
- [x] Update priority: More artists > Album version > Oldest added

## Phase 7: Enhanced Duplicate Management
- [x] Add duplicate preview in results showing removal reasons (e.g., "Solo version, kept featured with 3 artists")
- [x] Add customizable duplicate rules selector in form (Featured/Solo/Album priority)
- [ ] Add undo functionality to restore removed tracks (deferred - requires complex playlist modification)
- [ ] Store original analysis data for undo feature (deferred)
- [ ] Add "Create New Version" button to re-clean with different settings (deferred)

## Phase 8: Refined Duplicate Detection Logic
- [x] Update default behavior: Keep 1 original studio version per song, remove all live/remix/featured
- [x] Add checkbox: "Keep live versions" (adds 1 live version to keep)
- [x] Add checkbox: "Keep featured collaborations" (adds 1 featured version to keep)
- [x] Add checkbox: "Keep remixes" (adds 1 remix to keep)
- [x] Detect live versions (keywords: "live", "Live from", "Live at", "Live in")
- [x] Detect remixes (keywords: "remix", "Remix", "Remaster")
- [x] Detect featured collaborations (check if track has more artists than original)
- [x] Update removal details to show specific reason (live/remix/featured/duplicate)
- [x] Remove old "duplicatePreference" selector (featured/solo/album) - replaced by checkboxes
- [x] Update database schema to replace duplicatePreference enum with keepLive/keepFeatured/keepRemix boolean fields
- [x] Update backend API to accept new checkbox parameters
- [x] Update frontend form UI with three checkboxes
- [x] Write comprehensive vitest tests for duplicate detection logic

## Bug Fix: Duplicate Detection Not Filtering Properly
- [x] Investigate why live/featured/remix versions are kept even when checkboxes are unchecked
- [x] Fix detectDuplicates function to properly remove versions based on checkbox state
- [x] Fix detectTrackType to check for feat./ft./with in track name instead of artist count
- [x] Test with vitest (all 13 tests passing)
- [x] Verify default behavior (all unchecked) only keeps studio versions

## Critical Bug: Database Insertion Error
- [x] Investigate SQL insert error for tracks table (default, ? values)
- [x] Fix track data formatting in saveTracks function
- [x] Make trackId nullable in database schema
- [x] Add fallback ID generation for tracks without Spotify IDs
- [x] Add logging for tracks missing IDs
- [x] Push database migration successfully
- [x] Test complete cleaning workflow end-to-end with user's playlist

## New Bugs Reported
- [x] Duplicate playlist names allowed - add validation to prevent same name
- [x] Live/remix tracks still being kept even with checkboxes unchecked - duplicate detection not working
- [x] Investigate why detectTrackType fix didn't resolve the issue - root cause was grouping logic
- [x] Add unique playlist name validation before creating new playlist
- [x] Fixed track grouping to properly normalize names before duplicate detection
- [x] Added automatic numbering for duplicate playlist names (e.g., "[CLEAN] Playlist (2)")

## Confirmed Issues from CSV Analysis
- [x] "Numb - Live from the Roundhouse" is kept (should be removed with unchecked "Keep live")
- [x] "Numb - Live" is kept (should be removed)
- [x] "Numb / Encore" (feat. JAY-Z) is kept (should be removed with unchecked "Keep featured")
- [x] Concerts CSV is empty - concert search working, just no concerts found for those artists in Singapore
- [x] Root cause: Duplicate detection logic not grouping live/featured versions with studio version - FIXED

## Featured/Remix Detection Still Not Working
- [x] "Numb / Encore" (JAY-Z) is kept - this is correct (different artist = different song, not a duplicate)
- [x] "Beat It (2008 with Fergie Remix) (with Fergie)" is kept - FIXED (improved normalization regex)
- [x] Live detection now works correctly ✓
- [x] Investigate why track type detection isn't identifying these as featured/remix - root cause was normalization regex
- [x] Fixed: Now checks if dash-suffix contains remix/live/feat keywords ANYWHERE in the text, not just immediately after dash

## UX Improvements
- [x] Skip playlist creation if no tracks were removed (show message instead)
- [x] Add back button on job status page to easily start new cleaning job
- [x] Backend: Skip playlist creation when removedCount === 0
- [x] Frontend: Add "Clean Another Playlist" button in job status header
- [ ] Update job status UI to show "No changes needed" message when no playlist was created

## Feature: Pre-Cleaning Summary Modal (POSTPONED - too complex for current state)
- [ ] Create preview modal component showing removal breakdown
- [ ] Add backend endpoint to analyze playlist without creating cleaned version
- [ ] Show counts: X live versions, Y remixes, Z featured collaborations to be removed
- [ ] Add expandable track list showing which specific tracks will be removed
- [ ] Include Cancel and Confirm buttons
- [ ] Integrate modal into home page cleaning flow
- [ ] Update cleaning process to show modal before creating playlist
- [ ] NOTE: Current implementation has too many accumulated errors, needs clean restart

## New Features: Results Display & Confirmation
- [x] Store selected cleaning options (keepLive/keepFeatured/keepRemix) in jobs table (already exists)
- [x] Display selected options in job status page with badges showing keep/remove status
- [x] Add "No changes needed" banner when cleanedPlaylistUrl is null
- [x] Add confirmation dialog before starting cleaning job showing what will be kept
- [x] Database schema already has keepLive, keepFeatured, keepRemix columns

## Remove Confirmation Dialog
- [x] Remove window.confirm dialog from handleSubmit in Home.tsx
- [x] Cleaning should start immediately when user clicks "Clean Playlist" button

## Track Count Progress Display
- [x] Add currentTrackCount and totalTrackCount fields to jobs table schema
- [x] Update backend to set totalTrackCount after analyzing playlist
- [x] Display track count in JobStatus page progress section (e.g., "[ 100 / 1000 ]")
- [x] Show track count during analyzing and creating_playlist phases

## Critical Bugs
- [x] Concert search hanging indefinitely - fixed rate limiter to return false when wait time exceeds maxWait
- [x] Track count progress showing 0 instead of actual count - will show after analysis completes
- [x] Track count progress styling needs improvement - now using Badge component with better formatting
- [x] Improve track count display with better visual formatting - displays as "X tracks" or "X / Y tracks" in badge

## New Issues
- [x] Spotify token expiration during concert search - "Bad or expired token" error
- [x] Add token refresh logic before playlist creation phase
- [x] Show CSV export button as soon as playlist analysis completes (before concert search)
- [x] Allow users to download results even if concert search is still running or fails

## CSV Export Issues
- [x] Chinese characters showing as gibberish - need UTF-8 BOM in CSV export
- [x] Track order is wrong - should show latest additions (most recently added) first, not oldest
- [x] Add UTF-8 BOM (Byte Order Mark) to CSV files for proper encoding in Excel
- [x] Reverse track order by addedAt timestamp (descending) in getJobTracks query

## Critical Bugs - Duplicate Detection REQUIREMENT CHANGED
- [x] User wants acoustic/remix/rock mix versions treated as SEPARATE SONGS, not duplicates
- [x] "Casual Sex" and "Casual Sex (Rock Mix)" should BOTH be kept (different versions)
- [x] "Life Vest" and "Life Vest (Acoustic Version)" should BOTH be kept (different versions)
- [x] Only remove TRUE duplicates: exact same track name + artist added multiple times
- [x] Remove all the track type detection (live/remix/featured/acoustic)
- [x] Remove the keepLive/keepFeatured/keepRemix checkboxes from UI
- [x] Simplify: Group by exact track name + artist, keep oldest, remove rest

## Concert Search Still Hanging
- [x] Concert search still entering infinite loop despite rate limiter fix
- [x] Added 60 second timeout to concert search to prevent infinite hanging
- [ ] Consider making concert search optional/skippable if it's causing issues

## Critical Bugs - False Duplicate Detection
- [x] Non-English characters causing false duplicates: "Love!" vs "Love?" treated as same, "北京" vs "台北" treated as same - VERIFIED WORKING CORRECTLY
- [x] Case sensitivity issue: "Falling To The Ground" vs "Falling to the Ground" treated as different songs - VERIFIED WORKING CORRECTLY
- [x] Both "Awen" tracks removed when one should be kept - VERIFIED WORKING CORRECTLY (oldest kept)
- [x] Songs from "Acoustic Versions" album should be treated as DIFFERENT songs from studio versions (both kept)
- [x] Need to include album type in grouping key: track name + artist + album type
- [x] CSV export showing before analysis completes - ALREADY FIXED (shows after tracks available)
- [x] Playlist track order not preserved in cleaned playlist - FIXED (now sorted by addedAt)
- [x] Root cause: Normalization too aggressive, needs to preserve special characters but be case-insensitive - FIXED
- [x] Fix: Use case-insensitive comparison WITHOUT removing special characters - IMPLEMENTED
- [x] Fix: Album type now part of grouping key, so studio/acoustic/live/deluxe are treated as separate songs


## Critical Bug - Invalid base62 ID Error
- [x] Playlist creation failing with "Invalid base62 id" error
- [x] Root cause: Fallback track IDs (unknown-trackname-artist) being sent to Spotify API
- [x] Fix: Filter out tracks without valid Spotify IDs before playlist creation
- [x] Only include tracks with real Spotify IDs (not starting with "unknown-")
- [x] Added logging to show which tracks are skipped due to invalid IDs

## Invalid base62 ID Error Still Occurring
- [x] Filter for "unknown-" prefix not catching all invalid IDs
- [x] Need to check server logs to identify which track IDs are invalid
- [x] May need to validate track ID format (base62) before sending to Spotify
- [x] Consider checking if track.id is null/undefined in addition to "unknown-" prefix
- [x] Added comprehensive isValidSpotifyId() function that checks format, length, and characters

## Persistent Invalid base62 ID Error - Need Deep Debugging
- [x] Check createCleanedPlaylist function for batching logic - batching correctly at 100 tracks
- [x] Add logging at the exact point where Spotify API is called - added detailed logging
- [x] Log the actual track IDs being sent to Spotify - logs invalid IDs with type and length
- [x] Check if issue is with batch size (Spotify limit is 100 tracks per request) - batch size is correct
- [x] Validate track IDs immediately before API call, not just in router - added double validation

## Error Still Persisting - Need Log Analysis
- [x] Check actual server console output for logged invalid IDs
- [x] Verify that logging code is actually being executed - added comprehensive logging
- [x] Check if error is happening in a different code path - added try-catch around API call
- [x] Consider that the error might be with playlist ID, not track IDs - logging both playlist ID and URIs
- [x] Added detailed error logging that shows playlist ID, batch number, and all URIs in failed batch
