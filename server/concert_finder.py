"""
Concert Finder
Searches for upcoming concerts using multiple APIs (Bandsintown, Ticketmaster)
"""

import requests
from typing import List, Dict, Optional
from datetime import datetime
import time
from rate_limiter import get_rate_limiter


class ConcertFinder:
    def __init__(self, ticketmaster_api_key: Optional[str] = None):
        """
        Initialize concert finder
        
        Args:
            ticketmaster_api_key: Optional Ticketmaster API key for additional coverage
        """
        self.ticketmaster_api_key = ticketmaster_api_key
        self.bandsintown_app_id = "spotify_playlist_cleaner"  # Bandsintown requires app_id
        self.rate_limiter = get_rate_limiter()
        
    def search_bandsintown(self, artist_name: str, country_code: str = None) -> List[Dict]:
        """
        Search for artist events on Bandsintown
        
        Args:
            artist_name: Name of the artist
            country_code: Optional country code filter (e.g., 'US', 'SG', 'MY')
        
        Returns:
            List of concert events
        """
        url = f"https://rest.bandsintown.com/artists/{requests.utils.quote(artist_name)}/events"
        params = {
            'app_id': self.bandsintown_app_id
        }
        
        try:
            # Check rate limit before making call
            if not self.rate_limiter.wait_if_needed('bandsintown', max_wait=5.0):
                print(f"⚠️  Rate limit reached for Bandsintown")
                return []
            
            response = requests.get(url, params=params, timeout=10)
            self.rate_limiter.record_call('bandsintown')
            
            if response.status_code == 200:
                events = response.json()
                
                # Filter by country if specified
                if country_code and isinstance(events, list):
                    events = [
                        e for e in events
                        if e.get('venue', {}).get('country', '').upper() == country_code.upper()
                    ]
                
                # Parse and normalize events
                normalized_events = []
                for event in events:
                    if not isinstance(event, dict):
                        continue
                    
                    venue = event.get('venue', {})
                    offers = event.get('offers', [])
                    ticket_url = offers[0].get('url') if offers else event.get('url', '')
                    
                    normalized_events.append({
                        'artist': artist_name,
                        'date': event.get('datetime', ''),
                        'venue': venue.get('name', 'Unknown Venue'),
                        'city': venue.get('city', 'Unknown City'),
                        'country': venue.get('country', ''),
                        'ticket_url': ticket_url,
                        'source': 'Bandsintown'
                    })
                
                return normalized_events
            
            return []
            
        except Exception as e:
            print(f"Bandsintown API error for {artist_name}: {str(e)}")
            return []
    
    def search_ticketmaster(self, artist_name: str, country_code: str = None) -> List[Dict]:
        """
        Search for artist events on Ticketmaster
        
        Args:
            artist_name: Name of the artist
            country_code: Optional country code filter (e.g., 'US', 'SG', 'MY')
        
        Returns:
            List of concert events
        """
        if not self.ticketmaster_api_key:
            return []
        
        # First, search for the artist to get attraction ID
        search_url = "https://app.ticketmaster.com/discovery/v2/attractions.json"
        search_params = {
            'apikey': self.ticketmaster_api_key,
            'keyword': artist_name,
            'size': 1
        }
        
        try:
            # Check rate limit before making call
            if not self.rate_limiter.wait_if_needed('ticketmaster', max_wait=5.0):
                print(f"⚠️  Daily limit reached for Ticketmaster ({self.rate_limiter.get_remaining_calls('ticketmaster')} remaining)")
                return []
            
            search_response = requests.get(search_url, params=search_params, timeout=10)
            self.rate_limiter.record_call('ticketmaster')
            
            if search_response.status_code != 200:
                return []
            
            search_data = search_response.json()
            
            # Check if we found the artist
            if '_embedded' not in search_data or 'attractions' not in search_data['_embedded']:
                return []
            
            attractions = search_data['_embedded']['attractions']
            if not attractions:
                return []
            
            attraction_id = attractions[0]['id']
            
            # Now search for events for this attraction
            events_url = "https://app.ticketmaster.com/discovery/v2/events.json"
            events_params = {
                'apikey': self.ticketmaster_api_key,
                'attractionId': attraction_id,
                'size': 50
            }
            
            if country_code:
                events_params['countryCode'] = country_code.upper()
            
            # Check rate limit before second call
            if not self.rate_limiter.wait_if_needed('ticketmaster', max_wait=5.0):
                print(f"⚠️  Daily limit reached for Ticketmaster")
                return []
            
            events_response = requests.get(events_url, params=events_params, timeout=10)
            self.rate_limiter.record_call('ticketmaster')
            
            if events_response.status_code != 200:
                return []
            
            events_data = events_response.json()
            
            if '_embedded' not in events_data or 'events' not in events_data['_embedded']:
                return []
            
            # Parse and normalize events
            normalized_events = []
            for event in events_data['_embedded']['events']:
                venue_info = event.get('_embedded', {}).get('venues', [{}])[0]
                
                # Get ticket URL
                ticket_url = event.get('url', '')
                
                # Get date
                date_info = event.get('dates', {}).get('start', {})
                event_date = date_info.get('dateTime', date_info.get('localDate', ''))
                
                normalized_events.append({
                    'artist': artist_name,
                    'date': event_date,
                    'venue': venue_info.get('name', 'Unknown Venue'),
                    'city': venue_info.get('city', {}).get('name', 'Unknown City'),
                    'country': venue_info.get('country', {}).get('countryCode', ''),
                    'ticket_url': ticket_url,
                    'source': 'Ticketmaster'
                })
            
            return normalized_events
            
        except Exception as e:
            print(f"Ticketmaster API error for {artist_name}: {str(e)}")
            return []
    
    def remove_duplicate_events(self, events: List[Dict]) -> List[Dict]:
        """
        Remove duplicate events based on artist, date, and venue
        """
        seen = set()
        unique_events = []
        
        for event in events:
            # Create a key for deduplication
            key = (
                event['artist'].lower(),
                event['date'][:10] if event['date'] else '',  # Use date only (not time)
                event['venue'].lower(),
                event['city'].lower()
            )
            
            if key not in seen:
                seen.add(key)
                unique_events.append(event)
        
        return unique_events
    
    def search_concerts(self, artist_name: str, country_code: str = None) -> List[Dict]:
        """
        Search for concerts across all available sources
        
        Args:
            artist_name: Name of the artist
            country_code: Optional country code filter
        
        Returns:
            Combined and deduplicated list of concerts
        """
        all_events = []
        
        # Search Bandsintown
        bandsintown_events = self.search_bandsintown(artist_name, country_code)
        all_events.extend(bandsintown_events)
        
        # Small delay to be respectful to APIs
        time.sleep(0.2)
        
        # Search Ticketmaster if API key is available
        if self.ticketmaster_api_key:
            ticketmaster_events = self.search_ticketmaster(artist_name, country_code)
            all_events.extend(ticketmaster_events)
            time.sleep(0.2)
        
        # Remove duplicates
        unique_events = self.remove_duplicate_events(all_events)
        
        # Sort by date
        unique_events.sort(key=lambda x: x['date'] if x['date'] else '9999-12-31')
        
        return unique_events
    
    def find_concerts_for_artists(
        self,
        artists: List[str],
        country_code: str = None
    ) -> List[Dict]:
        """
        Find concerts for multiple artists
        
        Args:
            artists: List of unique artist names
            country_code: Optional country code filter
        
        Returns:
            List of all concerts found
        """
        all_concerts = []
        
        for artist in artists:
            print(f"Searching concerts for: {artist}")
            concerts = self.search_concerts(artist, country_code)
            all_concerts.extend(concerts)
            
            # Be respectful to APIs - add delay between artists
            time.sleep(0.5)
        
        return all_concerts
    
    def extract_unique_artists(self, tracks: List[Dict]) -> List[str]:
        """
        Extract unique primary artists from track list
        """
        artists = set()
        for track in tracks:
            if track.get('primary_artist'):
                artists.add(track['primary_artist'])
        
        return sorted(list(artists))
