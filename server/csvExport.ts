/**
 * CSV Export Service
 * Generates CSV files for playlist analysis results
 */

export interface TrackData {
  name: string;
  artist: string;
  album: string;
  addedAt: Date;
  kept: boolean;
  reason: string;
}

export interface SummaryData {
  playlistName: string;
  originalCount: number;
  finalCount: number;
  duplicatesRemoved: number;
  unavailableRemoved: number;
  cleanedPlaylistUrl: string | null;
}

/**
 * Escape CSV field (handle commas, quotes, newlines)
 */
function escapeCSV(value: any): string {
  if (value === null || value === undefined) {
    return '';
  }
  
  const str = String(value);
  
  // If contains comma, quote, or newline, wrap in quotes and escape quotes
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  
  return str;
}

/**
 * Generate Summary CSV with UTF-8 BOM
 */
export function generateSummaryCSV(summary: SummaryData): string {
  const rows = [
    ['Metric', 'Value'],
    ['Playlist Name', escapeCSV(summary.playlistName)],
    ['Original Track Count', summary.originalCount],
    ['Final Track Count', summary.finalCount],
    ['Duplicates Removed', summary.duplicatesRemoved],
    ['Unavailable Tracks Removed', summary.unavailableRemoved],
    ['Cleaned Playlist URL', escapeCSV(summary.cleanedPlaylistUrl || 'N/A')],
  ];
  
  // Add UTF-8 BOM for proper encoding in Excel
  return '\uFEFF' + rows.map(row => row.join(',')).join('\n');
}

/**
 * Generate Tracks CSV with UTF-8 BOM
 */
export function generateTracksCSV(tracks: TrackData[]): string {
  const headers = ['Track Name', 'Artist', 'Album', 'Added At', 'Status', 'Reason'];
  
  const rows = tracks.map(track => {
    // Determine status based on reason
    let status = 'Kept';
    if (track.reason === 'skipped') {
      status = 'Skipped';
    } else if (!track.kept) {
      status = 'Removed';
    }
    
    return [
      escapeCSV(track.name),
      escapeCSV(track.artist),
      escapeCSV(track.album),
      track.addedAt.toISOString(),
      status,
      escapeCSV(track.reason)
    ];
  });
  
  // Add UTF-8 BOM for proper encoding in Excel
  return '\uFEFF' + [headers.join(','), ...rows.map(row => row.join(','))].join('\n');
}


