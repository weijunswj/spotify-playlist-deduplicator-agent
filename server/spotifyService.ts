/**
 * Spotify Service
 * Node.js wrapper for Python Spotify analyzer with rate limiting
 */

import { spawn } from 'child_process';
import path from 'path';

export interface Track {
  name: string;
  artist: string;
  album: string;
  added_at: string;
  track_id: string;
  is_available: boolean;
  album_type: string;
}

export interface AnalysisResult {
  original_count: number;
  final_count: number;
  duplicates_removed: number;
  unavailable_count: number;
  final_tracks: Track[];
  removed_tracks: Track[];
}

export interface Concert {
  artist: string;
  date: string;
  venue: string;
  city: string;
  ticket_link: string;
  source: string;
}

/**
 * Analyze Spotify playlist using Python backend
 */
export async function analyzePlaylist(
  playlistUrl: string,
  removeUnavailable: boolean = false
): Promise<AnalysisResult> {
  return new Promise((resolve, reject) => {
    const scriptPath = path.join(__dirname, 'spotify_analyzer.py');
    
    const python = spawn('python3', [
      scriptPath,
      '--playlist', playlistUrl,
      removeUnavailable ? '--remove-unavailable' : '--keep-unavailable'
    ]);

    let stdout = '';
    let stderr = '';

    python.stdout.on('data', (data) => {
      stdout += data.toString();
    });

    python.stderr.on('data', (data) => {
      stderr += data.toString();
    });

    python.on('close', (code) => {
      if (code !== 0) {
        reject(new Error(`Python script failed: ${stderr}`));
        return;
      }

      try {
        const result = JSON.parse(stdout);
        resolve(result);
      } catch (error) {
        reject(new Error(`Failed to parse Python output: ${error}`));
      }
    });
  });
}

/**
 * Search for concerts using Python backend with rate limiting
 */
export async function searchConcerts(
  artists: string[],
  countryCode: string,
  useTicketmaster: boolean = false
): Promise<Concert[]> {
  return new Promise((resolve, reject) => {
    const scriptPath = path.join(__dirname, 'concert_finder.py');
    
    const args = [
      scriptPath,
      '--artists', JSON.stringify(artists),
      '--country', countryCode
    ];

    if (useTicketmaster) {
      args.push('--use-ticketmaster');
    }

    const python = spawn('python3', args);

    let stdout = '';
    let stderr = '';

    python.stdout.on('data', (data) => {
      stdout += data.toString();
    });

    python.stderr.on('data', (data) => {
      stderr += data.toString();
    });

    python.on('close', (code) => {
      if (code !== 0) {
        reject(new Error(`Concert search failed: ${stderr}`));
        return;
      }

      try {
        const result = JSON.parse(stdout);
        resolve(result.concerts || []);
      } catch (error) {
        reject(new Error(`Failed to parse concert results: ${error}`));
      }
    });
  });
}

/**
 * Create cleaned Spotify playlist
 */
export async function createCleanedPlaylist(
  originalPlaylistUrl: string,
  trackIds: string[],
  playlistName: string
): Promise<{ url: string; id: string }> {
  return new Promise((resolve, reject) => {
    const scriptPath = path.join(__dirname, 'playlist_cleaner.py');
    
    const python = spawn('python3', [
      scriptPath,
      '--original-playlist', originalPlaylistUrl,
      '--track-ids', JSON.stringify(trackIds),
      '--name', playlistName
    ]);

    let stdout = '';
    let stderr = '';

    python.stdout.on('data', (data) => {
      stdout += data.toString();
    });

    python.stderr.on('data', (data) => {
      stderr += data.toString();
    });

    python.on('close', (code) => {
      if (code !== 0) {
        reject(new Error(`Playlist creation failed: ${stderr}`));
        return;
      }

      try {
        const result = JSON.parse(stdout);
        resolve(result);
      } catch (error) {
        reject(new Error(`Failed to parse playlist creation result: ${error}`));
      }
    });
  });
}

/**
 * Get rate limit status
 */
export async function getRateLimitStatus(): Promise<{
  bandsintown: { used: number; remaining: number; limit: string };
  ticketmaster: { used: number; remaining: number; limit: number };
  spotify: { used: number; remaining: number; limit: string };
}> {
  return new Promise((resolve, reject) => {
    const scriptPath = path.join(__dirname, 'rate_limiter.py');
    
    const python = spawn('python3', [scriptPath, '--get-stats']);

    let stdout = '';
    let stderr = '';

    python.stdout.on('data', (data) => {
      stdout += data.toString();
    });

    python.stderr.on('data', (data) => {
      stderr += data.toString();
    });

    python.on('close', (code) => {
      if (code !== 0) {
        reject(new Error(`Rate limit check failed: ${stderr}`));
        return;
      }

      try {
        const result = JSON.parse(stdout);
        resolve(result);
      } catch (error) {
        reject(new Error(`Failed to parse rate limit stats: ${error}`));
      }
    });
  });
}
