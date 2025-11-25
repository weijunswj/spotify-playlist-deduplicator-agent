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

export interface ConcertData {
  artist: string;
  date: Date;
  venue: string;
  city: string;
  ticketLink: string | null;
  source: string;
}

export interface SummaryData {
  playlistName: string;
  originalCount: number;
  finalCount: number;
  duplicatesRemoved: number;
  unavailableRemoved: number;
  concertsFound: number;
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
    ['Concerts Found', summary.concertsFound],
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
  
  const rows = tracks.map(track => [
    escapeCSV(track.name),
    escapeCSV(track.artist),
    escapeCSV(track.album),
    track.addedAt.toISOString(),
    track.kept ? 'Kept' : 'Removed',
    escapeCSV(track.reason)
  ]);
  
  // Add UTF-8 BOM for proper encoding in Excel
  return '\uFEFF' + [headers.join(','), ...rows.map(row => row.join(','))].join('\n');
}

/**
 * Generate Concerts CSV with UTF-8 BOM
 */
export function generateConcertsCSV(concerts: ConcertData[]): string {
  const headers = ['Artist', 'Date', 'Venue', 'City', 'Ticket Link', 'Source'];
  
  const rows = concerts.map(concert => [
    escapeCSV(concert.artist),
    concert.date.toISOString().split('T')[0], // Date only
    escapeCSV(concert.venue),
    escapeCSV(concert.city),
    escapeCSV(concert.ticketLink || 'N/A'),
    escapeCSV(concert.source)
  ]);
  
  // Add UTF-8 BOM for proper encoding in Excel
  return '\uFEFF' + [headers.join(','), ...rows.map(row => row.join(','))].join('\n');
}

/**
 * Generate all CSVs as a ZIP file (returns base64)
 */
export async function generateCSVZip(
  summary: SummaryData,
  tracks: TrackData[],
  concerts: ConcertData[]
): Promise<{ filename: string; data: string }> {
  // For now, return individual CSVs
  // In production, you'd use a ZIP library like 'archiver' or 'jszip'
  
  const summaryCSV = generateSummaryCSV(summary);
  const tracksCSV = generateTracksCSV(tracks);
  const concertsCSV = generateConcertsCSV(concerts);
  
  // Return as JSON for now (frontend will download separately)
  return {
    filename: `${summary.playlistName.replace(/[^a-z0-9]/gi, '_')}_export.zip`,
    data: JSON.stringify({
      summary: summaryCSV,
      tracks: tracksCSV,
      concerts: concertsCSV
    })
  };
}
