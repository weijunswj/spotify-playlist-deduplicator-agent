"""
Playlist Cleaner
Handles creation of cleaned playlists and adding tracks in correct order
"""

import spotipy
from typing import List, Dict


class PlaylistCleaner:
    def __init__(self, sp: spotipy.Spotify):
        """Initialize with authenticated Spotify client"""
        self.sp = sp
    
    def get_current_user_id(self) -> str:
        """Get the current authenticated user's Spotify ID"""
        user = self.sp.current_user()
        return user['id']
    
    def create_cleaned_playlist(self, original_name: str, description: str = None) -> str:
        """
        Create a new playlist with [CLEAN] prefix
        Returns the new playlist ID
        """
        user_id = self.get_current_user_id()
        
        # Create playlist name
        cleaned_name = f"[CLEAN] {original_name}"
        
        # Create description
        if description is None:
            description = f"Cleaned version of '{original_name}' - duplicates removed, sorted by timeline"
        
        # Create the playlist
        playlist = self.sp.user_playlist_create(
            user=user_id,
            name=cleaned_name,
            public=True,  # Make it public by default
            description=description
        )
        
        return playlist['id']
    
    def add_tracks_to_playlist(self, playlist_id: str, track_uris: List[str]) -> bool:
        """
        Add tracks to playlist in batches (Spotify API limit is 100 per request)
        Returns True if successful
        """
        # Spotify allows max 100 tracks per request
        batch_size = 100
        
        for i in range(0, len(track_uris), batch_size):
            batch = track_uris[i:i + batch_size]
            self.sp.playlist_add_items(playlist_id, batch)
        
        return True
    
    def create_and_populate_playlist(
        self,
        original_name: str,
        tracks: List[Dict],
        description: str = None
    ) -> Dict:
        """
        Create a new cleaned playlist and populate it with tracks
        Returns dict with playlist info
        """
        # Create the playlist
        new_playlist_id = self.create_cleaned_playlist(original_name, description)
        
        # Extract URIs from tracks (already sorted by timeline)
        track_uris = [track['uri'] for track in tracks if track.get('uri')]
        
        # Add tracks to playlist
        if track_uris:
            self.add_tracks_to_playlist(new_playlist_id, track_uris)
        
        # Get playlist URL
        playlist_url = f"https://open.spotify.com/playlist/{new_playlist_id}"
        
        return {
            'playlist_id': new_playlist_id,
            'playlist_url': playlist_url,
            'tracks_added': len(track_uris)
        }
