/**
 * Concert Search Service
 * Multi-source concert search with rate limiting
 */

import { rateLimiter } from './rateLimiter';

export interface Concert {
  artist: string;
  date: string;
  venue: string;
  city: string;
  ticketLink: string;
  source: 'bandsintown' | 'ticketmaster';
}

/**
 * Search Bandsintown API for artist events
 */
async function searchBandsintown(
  artistName: string,
  countryCode?: string
): Promise<Concert[]> {
  const canProceed = await rateLimiter.waitIfNeeded('bandsintown', 5000);
  if (!canProceed) {
    console.warn(`[Bandsintown] Rate limit reached`);
    return [];
  }
  
  // Calculate date range for next year
  const today = new Date();
  const oneYearLater = new Date(today);
  oneYearLater.setFullYear(today.getFullYear() + 1);
  
  const startDate = today.toISOString().split('T')[0]; // yyyy-mm-dd
  const endDate = oneYearLater.toISOString().split('T')[0]; // yyyy-mm-dd
  
  const url = `https://rest.bandsintown.com/artists/${encodeURIComponent(artistName)}/events?app_id=spotify-playlist-cleaner&date=${startDate},${endDate}`;
  
  try {
    const response = await fetch(url, {
      headers: {
        'Accept': 'application/json',
        'User-Agent': 'SpotifyPlaylistCleaner/1.0'
      }
    });
    
    rateLimiter.recordCall('bandsintown');
    
    if (!response.ok) {
      return [];
    }
    
    const events = await response.json();
    
    if (!Array.isArray(events)) {
      return [];
    }
    
    const concerts: Concert[] = [];
    
    for (const event of events) {
      // Filter by country if specified
      if (countryCode && event.venue?.country) {
        const eventCountry = event.venue.country.toUpperCase();
        if (eventCountry !== countryCode.toUpperCase()) {
          continue;
        }
      }
      
      concerts.push({
        artist: artistName,
        date: event.datetime || event.starts_at || 'TBA',
        venue: event.venue?.name || 'Unknown Venue',
        city: event.venue?.city || 'Unknown City',
        ticketLink: event.url || event.offers?.[0]?.url || '',
        source: 'bandsintown'
      });
    }
    
    return concerts;
  } catch (error) {
    console.error(`[Bandsintown] Error searching for ${artistName}:`, error);
    return [];
  }
}

/**
 * Search Ticketmaster API for artist events
 */
async function searchTicketmaster(
  artistName: string,
  countryCode?: string,
  apiKey?: string
): Promise<Concert[]> {
  if (!apiKey) {
    return [];
  }
  
  const canProceed = await rateLimiter.waitIfNeeded('ticketmaster', 5000);
  if (!canProceed) {
    const remaining = rateLimiter.getRemainingCalls('ticketmaster');
    console.warn(`[Ticketmaster] Rate limit reached (${remaining} remaining)`);
    return [];
  }
  
  // First, search for the artist
  const searchUrl = 'https://app.ticketmaster.com/discovery/v2/attractions.json';
  const searchParams = new URLSearchParams({
    apikey: apiKey,
    keyword: artistName,
    size: '1'
  });
  
  try {
    const searchResponse = await fetch(`${searchUrl}?${searchParams}`);
    rateLimiter.recordCall('ticketmaster');
    
    if (!searchResponse.ok) {
      return [];
    }
    
    const searchData = await searchResponse.json();
    const attractions = searchData._embedded?.attractions;
    
    if (!attractions || attractions.length === 0) {
      return [];
    }
    
    const attractionId = attractions[0].id;
    
    // Now search for events
    const canProceedEvents = await rateLimiter.waitIfNeeded('ticketmaster', 5000);
    if (!canProceedEvents) {
      console.warn(`[Ticketmaster] Rate limit reached for events`);
      return [];
    }
    
    const eventsUrl = 'https://app.ticketmaster.com/discovery/v2/events.json';
    const eventsParams = new URLSearchParams({
      apikey: apiKey,
      attractionId,
      size: '50'
    });
    
    if (countryCode) {
      eventsParams.set('countryCode', countryCode.toUpperCase());
    }
    
    const eventsResponse = await fetch(`${eventsUrl}?${eventsParams}`);
    rateLimiter.recordCall('ticketmaster');
    
    if (!eventsResponse.ok) {
      return [];
    }
    
    const eventsData = await eventsResponse.json();
    const events = eventsData._embedded?.events;
    
    if (!events || events.length === 0) {
      return [];
    }
    
    const concerts: Concert[] = [];
    
    for (const event of events) {
      const venue = event._embedded?.venues?.[0];
      
      concerts.push({
        artist: artistName,
        date: event.dates?.start?.dateTime || event.dates?.start?.localDate || 'TBA',
        venue: venue?.name || 'Unknown Venue',
        city: venue?.city?.name || 'Unknown City',
        ticketLink: event.url || '',
        source: 'ticketmaster'
      });
    }
    
    return concerts;
  } catch (error) {
    console.error(`[Ticketmaster] Error searching for ${artistName}:`, error);
    return [];
  }
}

/**
 * Remove duplicate concerts (same artist, date, venue)
 */
function removeDuplicates(concerts: Concert[]): Concert[] {
  const seen = new Set<string>();
  const unique: Concert[] = [];
  
  for (const concert of concerts) {
    const key = `${concert.artist}|${concert.date}|${concert.venue}`.toLowerCase();
    
    if (!seen.has(key)) {
      seen.add(key);
      unique.push(concert);
    }
  }
  
  return unique;
}

/**
 * Search for concerts across all sources
 */
export async function searchConcerts(
  artists: string[],
  countryCode: string,
  ticketmasterApiKey?: string
): Promise<Concert[]> {
  const allConcerts: Concert[] = [];
  
  for (const artist of artists) {
    // Search Bandsintown
    const bandsintownResults = await searchBandsintown(artist, countryCode);
    allConcerts.push(...bandsintownResults);
    
    // Search Ticketmaster if API key provided
    if (ticketmasterApiKey) {
      const ticketmasterResults = await searchTicketmaster(artist, countryCode, ticketmasterApiKey);
      allConcerts.push(...ticketmasterResults);
    }
    
    // Small delay between artists
    await new Promise(resolve => setTimeout(resolve, 200));
  }
  
  // Remove duplicates and sort by date
  const unique = removeDuplicates(allConcerts);
  
  unique.sort((a, b) => {
    const dateA = new Date(a.date).getTime();
    const dateB = new Date(b.date).getTime();
    return dateA - dateB;
  });
  
  return unique;
}

/**
 * Extract unique artists from track list, sorted by frequency
 * Returns top N most frequent artists to avoid timeout
 */
export function extractUniqueArtists(tracks: Array<{ primaryArtist: string }>, limit: number = 50): string[] {
  const artistCounts = new Map<string, number>();
  
  for (const track of tracks) {
    const count = artistCounts.get(track.primaryArtist) || 0;
    artistCounts.set(track.primaryArtist, count + 1);
  }
  
  // Sort by frequency (most tracks first) and take top N
  const sortedArtists = Array.from(artistCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([artist]) => artist);
  
  return sortedArtists;
}
