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
- [x] Add "Export to Google Sheets" option (ticked by default)
- [x] Auto-detect user country using geolocation API
- [ ] Implement Google Sheets export functionality
