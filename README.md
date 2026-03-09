# Spotify Playlist Deduplicator

A personal tool to clean and organise your Spotify library. Remove duplicate tracks from playlists and migrate entire playlists into your Liked Songs — preserving order, skipping tracks you already have.

Built with React 19, TypeScript, tRPC, and Express. Deployed on [Manus](https://manus.im).

---

## Features

### Smart Playlist Cleaning
- Detects duplicate tracks by title and artist
- Prefers album versions over singles when duplicates exist
- Creates a new cleaned playlist (non-destructive — original is untouched)
- Handles large playlists (5,000+ tracks) with resume-on-failure

### Migrate Playlist → Liked Songs
- Adds an entire playlist to your Liked Songs
- Skips tracks you already have liked
- Adds in **reverse order** so Spotify's "Recently Added" sort matches the original playlist order
- Optional: **clear all existing Liked Songs first** before migrating (full library reset)

### Resilient Job Queue
- Long-running jobs survive server restarts via checkpoint/resume
- Automatic retry with exponential backoff on Spotify API errors
- Token refresh mid-job — no failures from expired access tokens
- Job history with status, progress, and error details

---

## Tech Stack

| Layer | Technology |
|-------|-----------|
| Frontend | React 19, TypeScript, Tailwind CSS 4, shadcn/ui |
| Backend | Node.js, Express 4, tRPC 11 |
| Database | MySQL (via Drizzle ORM) |
| Auth | Manus OAuth (session cookies, JWT-signed) |
| Spotify | `@spotify/web-api-ts-sdk` + direct `fetch` for write operations |
| Testing | Vitest (95 tests) |

---

## Project Structure

```
client/
  src/
    pages/          ← Home, History, JobStatus
    components/     ← Reusable UI (shadcn/ui based)
    contexts/       ← Auth context
server/
  routers.ts        ← tRPC procedures
  spotify.ts        ← Spotify API helpers (fetch, dedup logic)
  spotifyAuth.ts    ← Token storage and refresh
  spotifyCallback.ts← OAuth callback handler
  likedSongsMigration.ts ← Migrate playlist → Liked Songs
  jobQueue.ts       ← In-memory job queue with DB persistence
  jobsDb.ts         ← Job CRUD helpers
  jobRetry.ts       ← Retry scheduling logic
  jobWatchdog.ts    ← Stuck-job detection
  rateLimiter.ts    ← Spotify API rate limiting
  csvExport.ts      ← Export job results to CSV
  db.ts             ← User CRUD helpers
  errorLogsDb.ts    ← Error log persistence
drizzle/
  schema.ts         ← Database schema
shared/
  types.ts          ← Shared TypeScript types
  const.ts          ← Shared constants
```

---

## Self-Hosting

> **Note:** This project uses Manus OAuth for authentication. To self-host, you will need to replace the auth layer with your own solution (e.g., Spotify OAuth directly, Auth0, or Clerk).

### Prerequisites
- Node.js 22+
- pnpm
- MySQL or TiDB database
- Spotify Developer App ([create one here](https://developer.spotify.com/dashboard))

### Environment Variables

```env
# Database
DATABASE_URL=mysql://user:pass@host:3306/dbname

# Auth
JWT_SECRET=your-random-32-char-secret

# Spotify
SPOTIFY_CLIENT_ID=your_spotify_client_id
SPOTIFY_CLIENT_SECRET=your_spotify_client_secret

# Manus OAuth (replace with your own auth if self-hosting)
VITE_APP_ID=your_manus_app_id
OAUTH_SERVER_URL=https://api.manus.im
VITE_OAUTH_PORTAL_URL=https://manus.im
OWNER_OPEN_ID=your_open_id
OWNER_NAME=your_name
```

### Setup

```bash
pnpm install
pnpm db:push        # Run database migrations
pnpm dev            # Start dev server on :3000
```

### Spotify App Configuration

In your [Spotify Developer Dashboard](https://developer.spotify.com/dashboard), add the following redirect URI:

```
https://your-domain.com/api/spotify/callback
```

Required scopes:
- `playlist-read-private`
- `playlist-read-collaborative`
- `playlist-modify-public`
- `playlist-modify-private`
- `user-library-read`
- `user-library-modify`

---

## Development

```bash
pnpm dev        # Start dev server (frontend + backend)
pnpm test       # Run all tests (95 tests)
pnpm db:push    # Push schema changes to database
pnpm build      # Production build
```

---

## Licence

MIT
