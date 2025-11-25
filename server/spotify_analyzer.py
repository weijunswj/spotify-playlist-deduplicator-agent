"""
Spotify Playlist Analyzer
Handles playlist fetching, duplicate detection, and unavailable track identification
"""

import spotipy
from spotipy.oauth2 import SpotifyOAuth
from typing import List, Dict, Tuple
from datetime import datetime
import re


class SpotifyAnalyzer:
    def __init__(self, client_id: str, client_secret: str, redirect_uri: str):
        """Initialize Spotify analyzer with OAuth credentials"""
        self.scope = "playlist-read-private playlist-read-collaborative playlist-modify-public playlist-modify-private"
        self.sp = spotipy.Spotify(auth_manager=SpotifyOAuth(
            client_id=client_id,
            client_secret=client_secret,
            redirect_uri=redirect_uri,
            scope=self.scope
        ))
        
    def extract_playlist_id(self, playlist_url: str) -> str:
        """Extract playlist ID from Spotify URL or URI"""
        # Handle different formats:
        # https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M
        # spotify:playlist:37i9dQZF1DXcBWIGoYBM5M
        # 37i9dQZF1DXcBWIGoYBM5M
        
        if 'open.spotify.com/playlist/' in playlist_url:
            playlist_id = playlist_url.split('playlist/')[-1].split('?')[0]
        elif 'spotify:playlist:' in playlist_url:
            playlist_id = playlist_url.split('spotify:playlist:')[-1]
        else:
            playlist_id = playlist_url
            
        return playlist_id
    
    def get_playlist_info(self, playlist_id: str) -> Dict:
        """Get basic playlist information"""
        playlist = self.sp.playlist(playlist_id, fields='name,description,owner,public,tracks.total')
        return {
            'name': playlist['name'],
            'description': playlist.get('description', ''),
            'owner': playlist['owner']['display_name'],
            'public': playlist['public'],
            'total_tracks': playlist['tracks']['total']
        }
    
    def get_all_playlist_tracks(self, playlist_id: str) -> List[Dict]:
        """
        Fetch all tracks from a playlist with metadata including added_at timestamp
        Returns list of track dictionaries with full metadata
        """
        tracks = []
        offset = 0
        limit = 100
        
        while True:
            results = self.sp.playlist_tracks(
                playlist_id,
                offset=offset,
                limit=limit,
                fields='items(added_at,track(id,name,artists,album,uri,is_playable,available_markets)),next'
            )
            
            for idx, item in enumerate(results['items']):
                track_data = item['track']
                
                # Skip if track is None (deleted/unavailable)
                if track_data is None:
                    continue
                
                # Extract primary artist (first artist in the list)
                primary_artist = track_data['artists'][0]['name'] if track_data['artists'] else 'Unknown Artist'
                all_artists = ', '.join([artist['name'] for artist in track_data['artists']])
                
                track_info = {
                    'position': offset + idx,
                    'track_id': track_data.get('id'),
                    'track_name': track_data.get('name', 'Unknown Track'),
                    'primary_artist': primary_artist,
                    'all_artists': all_artists,
                    'album_name': track_data['album']['name'] if track_data.get('album') else 'Unknown Album',
                    'album_type': track_data['album'].get('album_type', 'unknown') if track_data.get('album') else 'unknown',
                    'uri': track_data.get('uri'),
                    'added_at': item.get('added_at'),
                    'is_playable': track_data.get('is_playable', True),
                    'available_markets': track_data.get('available_markets', [])
                }
                
                tracks.append(track_info)
            
            if results['next'] is None:
                break
                
            offset += limit
        
        return tracks
    
    def normalize_string(self, text: str) -> str:
        """Normalize string for comparison (lowercase, remove special chars)"""
        if not text:
            return ''
        # Convert to lowercase and remove special characters except spaces
        normalized = re.sub(r'[^\w\s]', '', text.lower())
        # Remove extra whitespace
        normalized = ' '.join(normalized.split())
        return normalized
    
    def detect_duplicates(self, tracks: List[Dict]) -> Tuple[List[Dict], List[Dict]]:
        """
        Detect duplicate tracks based on title and primary artist
        Returns: (tracks_to_keep, tracks_to_remove)
        
        Duplicate logic:
        - Same title (normalized) AND same primary artist (case-insensitive)
        - Prefer album version over single
        - If same type, keep oldest added_at
        """
        seen = {}  # Key: (normalized_title, normalized_artist) -> track_info
        tracks_to_keep = []
        tracks_to_remove = []
        
        for track in tracks:
            # Create normalized key for comparison
            norm_title = self.normalize_string(track['track_name'])
            norm_artist = self.normalize_string(track['primary_artist'])
            key = (norm_title, norm_artist)
            
            if key not in seen:
                # First occurrence - keep it
                seen[key] = track
                tracks_to_keep.append(track)
            else:
                # Duplicate found - decide which to keep
                existing = seen[key]
                
                # Prefer album over single
                if track['album_type'] == 'album' and existing['album_type'] == 'single':
                    # Replace existing with current (album version)
                    tracks_to_remove.append(existing)
                    tracks_to_keep.remove(existing)
                    tracks_to_keep.append(track)
                    seen[key] = track
                elif track['album_type'] == 'single' and existing['album_type'] == 'album':
                    # Keep existing (album version), remove current
                    tracks_to_remove.append(track)
                else:
                    # Same type or both unknown - keep oldest added_at
                    existing_date = datetime.fromisoformat(existing['added_at'].replace('Z', '+00:00'))
                    current_date = datetime.fromisoformat(track['added_at'].replace('Z', '+00:00'))
                    
                    if current_date < existing_date:
                        # Current is older - replace existing
                        tracks_to_remove.append(existing)
                        tracks_to_keep.remove(existing)
                        tracks_to_keep.append(track)
                        seen[key] = track
                    else:
                        # Existing is older - keep it, remove current
                        tracks_to_remove.append(track)
        
        return tracks_to_keep, tracks_to_remove
    
    def detect_unavailable_tracks(self, tracks: List[Dict]) -> List[Dict]:
        """
        Identify tracks that are unavailable or not playable
        Returns list of unavailable tracks
        """
        unavailable = []
        
        for track in tracks:
            # Check if track is not playable or has no available markets
            if not track['is_playable'] or len(track['available_markets']) == 0:
                unavailable.append(track)
        
        return unavailable
    
    def sort_tracks_by_timeline(self, tracks: List[Dict]) -> List[Dict]:
        """
        Sort tracks by added_at timestamp (oldest to newest)
        If timestamps are identical, maintain original position order
        """
        return sorted(tracks, key=lambda x: (
            datetime.fromisoformat(x['added_at'].replace('Z', '+00:00')),
            x['position']
        ))
    
    def analyze_playlist(self, playlist_url: str, remove_unavailable: bool = False) -> Dict:
        """
        Complete playlist analysis
        Returns comprehensive analysis results
        """
        playlist_id = self.extract_playlist_id(playlist_url)
        
        # Get playlist info
        playlist_info = self.get_playlist_info(playlist_id)
        
        # Get all tracks
        all_tracks = self.get_all_playlist_tracks(playlist_id)
        
        # Detect duplicates
        tracks_after_dedup, duplicates = self.detect_duplicates(all_tracks)
        
        # Detect unavailable tracks
        unavailable_tracks = self.detect_unavailable_tracks(tracks_after_dedup)
        
        # Determine final track list
        if remove_unavailable:
            final_tracks = [t for t in tracks_after_dedup if t not in unavailable_tracks]
        else:
            final_tracks = tracks_after_dedup
        
        # Sort by timeline
        final_tracks_sorted = self.sort_tracks_by_timeline(final_tracks)
        
        # Create audit log for all original tracks
        audit_log = []
        for track in all_tracks:
            is_duplicate = track in duplicates
            is_unavailable = track in unavailable_tracks
            is_kept = track in final_tracks_sorted
            
            if is_duplicate:
                status = 'removed'
                reason = 'duplicate'
            elif is_unavailable and remove_unavailable:
                status = 'removed'
                reason = 'unavailable'
            elif is_unavailable and not remove_unavailable:
                status = 'kept'
                reason = 'unavailable (kept by user choice)'
            else:
                status = 'kept'
                reason = 'clean'
            
            audit_log.append({
                'track_name': track['track_name'],
                'artist': track['all_artists'],
                'album': track['album_name'],
                'added_at': track['added_at'],
                'status': status,
                'reason': reason
            })
        
        return {
            'playlist_id': playlist_id,
            'playlist_info': playlist_info,
            'original_track_count': len(all_tracks),
            'final_track_count': len(final_tracks_sorted),
            'duplicates_removed': len(duplicates),
            'unavailable_count': len(unavailable_tracks),
            'unavailable_removed': len(unavailable_tracks) if remove_unavailable else 0,
            'final_tracks': final_tracks_sorted,
            'audit_log': audit_log
        }
