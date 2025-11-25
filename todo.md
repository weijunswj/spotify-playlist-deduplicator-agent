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
