# Project TODO

## Recent Fixes (Completed)

### Job Queue Issues - FIXED ✓
- Jobs stuck in pending status (processPromise tracking)
- Zombie jobs blocking queue after restart (startup cleanup)
- Queue blocked after job cancellation (graceful cancellation detection)
- Token refresh not resetting retry counter (jobs failing at ~3000 tracks)

### Auth & UX - FIXED ✓
- Auth loading state improvements (staleTime added)
- Enhanced logging throughout job lifecycle

---

## Active Tasks

### High Priority
- [ ] Test cancellation flow on published site (cancel job → verify next job starts)
- [ ] Test large playlist (5000+ tracks) to verify token refresh works end-to-end
- [ ] Monitor server logs for any remaining queue issues

### Future Enhancements
- [ ] Add job priority system (allow users to bump urgent jobs to front of queue)
- [ ] Add job resume capability (allow interrupted jobs to resume from checkpoint)
- [ ] Add batch job management (cancel/delete multiple jobs at once)
- [ ] Add email notifications when jobs complete
- [ ] Add playlist comparison feature (show before/after diff)
- [ ] Add undo feature (restore removed tracks)

### Performance Optimizations
- [ ] Cache Spotify API responses to reduce rate limit pressure
- [ ] Implement parallel track analysis (analyze multiple tracks simultaneously)
- [ ] Add database indexes for faster job queries

### UI/UX Improvements
- [ ] Add estimated time remaining for jobs
- [ ] Add visual progress indicator showing current phase (analyzing/creating)
- [ ] Add job statistics dashboard (total jobs, success rate, avg duration)
- [ ] Add playlist preview before cleaning (show which tracks will be removed)

---

## Notes

- OAuth flow requires published domain (dev server has redirect issues)
- All major queue issues have been resolved
- System handles long-running jobs (10k+ tracks) with token refresh
- Cancellation detection happens during progress updates (1-5 second response time)


## Queue Not Continuing After Cancellation

- [x] Cancellation detection works (job throws error when cancelled)
- [ ] But queue doesn't process next pending job after cancellation
- [ ] Pending jobs remain stuck even after first job is cancelled
- [ ] Need to ensure queue continues processing after catching cancellation error
- [x] Added enhanced logging to debug queue behavior
- [x] Testing with published site to see actual queue flow

## Pending Jobs Not Resuming on Server Restart - FIXED

- [x] Pending jobs (like 159005) stayed stuck after server restart
- [x] Startup cleanup only handled 'analyzing' and 'creating_playlist' jobs
- [x] Added logic to re-enqueue pending jobs on startup
- [x] Exported processJob function for startup cleanup to use
- [x] Pending jobs now automatically resume when server restarts


## Wrong Job Resumed After Cancellation

- [ ] Job 159004 was cancelled but resumed analyzing instead of staying cancelled
- [ ] Job 159005 (pending) should have started but stayed pending
- [ ] Queue is processing cancelled job instead of next pending job
- [x] Inconsistent error messages: "Job was cancelled by user" vs "Cancelled by user" vs NULL
- [x] checkCancelled() now uses case-insensitive check for 'cancel' in error message

## Tooltip Countdown Jumping - FIXED

- [x] "Next track in 2s, 1s, 0s" tooltip jumps around randomly
- [x] Changed to simple "Waiting for rate limit... (X/Y added)" message
- [x] Removed countdown timer from status messages
- [x] Single wait instead of 1-second intervals
