/**
 * Concert search using Ticketmaster Discovery API
 */

export interface Concert {
  name: string;
  venue: string;
  city: string;
  country: string;
  date: string;
  url: string;
}

const RATE_LIMIT_DELAY = 200; // ms between requests
let lastRequestTime = 0;

async function searchArtistEvents(artistName: string, apiKey: string): Promise<Concert[]> {
  // Rate limiting
  const now = Date.now();
  const timeSinceLastRequest = now - lastRequestTime;
  if (timeSinceLastRequest < RATE_LIMIT_DELAY) {
    await new Promise(resolve => setTimeout(resolve, RATE_LIMIT_DELAY - timeSinceLastRequest));
  }
  lastRequestTime = Date.now();

  const url = `https://app.ticketmaster.com/discovery/v2/events.json?keyword=${encodeURIComponent(artistName)}&apikey=${apiKey}&size=50&sort=date,asc`;
  
  try {
    const response = await fetch(url, {
      headers: {
        'Accept': 'application/json',
      },
    });

    if (!response.ok) {
      if (response.status === 401) {
        console.warn(`[Ticketmaster] Invalid API key`);
        return [];
      }
      if (response.status === 429) {
        console.warn(`[Ticketmaster] Rate limit reached`);
        return [];
      }
      console.warn(`[Ticketmaster] API error: ${response.status}`);
      return [];
    }

    const data = await response.json();
    
    if (!data._embedded?.events) {
      return [];
    }

    const concerts: Concert[] = data._embedded.events
      .filter((event: any) => {
        // Filter for music events only
        const classifications = event.classifications || [];
        return classifications.some((c: any) => 
          c.segment?.name?.toLowerCase() === 'music'
        );
      })
      .map((event: any) => {
        const venue = event._embedded?.venues?.[0];
        return {
          name: event.name,
          venue: venue?.name || 'TBA',
          city: venue?.city?.name || 'TBA',
          country: venue?.country?.name || 'TBA',
          date: event.dates?.start?.localDate || 'TBA',
          url: event.url || '',
        };
      });

    return concerts;
  } catch (error) {
    console.error(`[Ticketmaster] Error fetching events for ${artistName}:`, error);
    return [];
  }
}

/**
 * Extract unique artists from tracks, sorted by frequency (most common first)
 * Limits to top N artists to avoid excessive API calls
 */
export function extractUniqueArtists(tracks: Array<{ artists: string[] }>, limit: number = 50): string[] {
  const artistCounts = new Map<string, number>();
  
  for (const track of tracks) {
    for (const artist of track.artists) {
      const trimmed = artist.trim();
      if (trimmed) {
        artistCounts.set(trimmed, (artistCounts.get(trimmed) || 0) + 1);
      }
    }
  }
  
  // Sort by frequency (descending) and take top N
  return Array.from(artistCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([artist]) => artist);
}

export async function searchConcerts(
  artists: string[],
  countryFilter?: string,
  apiKey?: string
): Promise<Concert[]> {
  if (!apiKey) {
    console.warn('[Ticketmaster] No API key provided');
    return [];
  }

  console.log(`[Ticketmaster] Searching concerts for ${artists.length} artists`);
  
  const allConcerts: Concert[] = [];
  
  for (const artist of artists) {
    const concerts = await searchArtistEvents(artist, apiKey);
    allConcerts.push(...concerts);
  }

  // Filter by country if specified
  let filtered = allConcerts;
  if (countryFilter && countryFilter !== 'All') {
    filtered = allConcerts.filter(concert => 
      concert.country.toLowerCase() === countryFilter.toLowerCase()
    );
  }

  // Remove duplicates (same event name, venue, and date)
  const unique = filtered.filter((concert, index, self) =>
    index === self.findIndex(c =>
      c.name === concert.name &&
      c.venue === concert.venue &&
      c.date === concert.date
    )
  );

  // Sort by date
  unique.sort((a, b) => {
    if (a.date === 'TBA') return 1;
    if (b.date === 'TBA') return -1;
    return new Date(a.date).getTime() - new Date(b.date).getTime();
  });

  console.log(`[Ticketmaster] Found ${unique.length} unique concerts`);
  
  return unique;
}
