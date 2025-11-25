"""
Rate Limiter with Hard Caps
Ensures API usage never exceeds free tier limits to prevent any charges
"""

import time
from datetime import datetime, timedelta
from typing import Dict, Optional
import json
import os


class RateLimiter:
    """
    Rate limiter with hard caps to prevent exceeding free tier limits
    
    Hard Caps (per 24 hours):
    - Ticketmaster: 4,500 calls (buffer below 5,000 limit)
    - Google Sheets: 90 calls (buffer below 100/100s limit)
    - Spotify: Unlimited (but we track for monitoring)
    - Bandsintown: Unlimited (but we track for monitoring)
    """
    
    # Hard caps (conservative, below actual limits)
    HARD_CAPS = {
        'ticketmaster': 4500,  # Actual limit: 5000/day
        'google_sheets': 90,   # Actual limit: 100 per 100 seconds
        'spotify': 999999,     # Unlimited, but track for monitoring
        'bandsintown': 999999  # Unlimited, but track for monitoring
    }
    
    # Rate limits (requests per second)
    RATE_LIMITS = {
        'ticketmaster': 4,     # Actual limit: 5/second
        'google_sheets': 0.9,  # Actual limit: 1/second
        'spotify': 10,         # Conservative
        'bandsintown': 2       # Conservative
    }
    
    def __init__(self, cache_file: str = None):
        """
        Initialize rate limiter
        
        Args:
            cache_file: Path to cache file for persistent tracking
        """
        self.cache_file = cache_file or os.path.expanduser('~/.spotify_cleaner_rate_limits.json')
        self.call_counts = self._load_cache()
        self.last_call_time = {}
        
    def _load_cache(self) -> Dict:
        """Load call counts from cache file"""
        if os.path.exists(self.cache_file):
            try:
                with open(self.cache_file, 'r') as f:
                    data = json.load(f)
                    
                # Check if cache is from today
                cache_date = data.get('date', '')
                today = datetime.now().strftime('%Y-%m-%d')
                
                if cache_date == today:
                    return data.get('counts', {})
                else:
                    # Reset counts for new day
                    return {}
            except:
                return {}
        return {}
    
    def _save_cache(self):
        """Save call counts to cache file"""
        try:
            data = {
                'date': datetime.now().strftime('%Y-%m-%d'),
                'counts': self.call_counts
            }
            with open(self.cache_file, 'w') as f:
                json.dump(data, f)
        except:
            pass  # Fail silently if can't save cache
    
    def can_make_call(self, api_name: str) -> tuple[bool, str]:
        """
        Check if a call can be made without exceeding limits
        
        Returns:
            (can_call, reason) - True if call is allowed, False with reason if not
        """
        api_name = api_name.lower()
        
        # Check hard cap
        current_count = self.call_counts.get(api_name, 0)
        hard_cap = self.HARD_CAPS.get(api_name, 999999)
        
        if current_count >= hard_cap:
            return False, f"Daily limit reached for {api_name} ({hard_cap} calls/day). Resets at midnight."
        
        # Check rate limit
        rate_limit = self.RATE_LIMITS.get(api_name, 1)
        min_interval = 1.0 / rate_limit
        
        last_call = self.last_call_time.get(api_name, 0)
        time_since_last = time.time() - last_call
        
        if time_since_last < min_interval:
            wait_time = min_interval - time_since_last
            return False, f"Rate limit: wait {wait_time:.2f}s before next {api_name} call"
        
        return True, "OK"
    
    def wait_if_needed(self, api_name: str, max_wait: float = 5.0) -> bool:
        """
        Wait if needed to respect rate limits
        
        Args:
            api_name: Name of the API
            max_wait: Maximum time to wait in seconds
        
        Returns:
            True if call can proceed, False if hard cap reached
        """
        api_name = api_name.lower()
        
        # Check hard cap first
        current_count = self.call_counts.get(api_name, 0)
        hard_cap = self.HARD_CAPS.get(api_name, 999999)
        
        if current_count >= hard_cap:
            return False
        
        # Wait for rate limit
        rate_limit = self.RATE_LIMITS.get(api_name, 1)
        min_interval = 1.0 / rate_limit
        
        last_call = self.last_call_time.get(api_name, 0)
        time_since_last = time.time() - last_call
        
        if time_since_last < min_interval:
            wait_time = min(min_interval - time_since_last, max_wait)
            time.sleep(wait_time)
        
        return True
    
    def record_call(self, api_name: str):
        """Record that an API call was made"""
        api_name = api_name.lower()
        
        # Increment count
        self.call_counts[api_name] = self.call_counts.get(api_name, 0) + 1
        
        # Record time
        self.last_call_time[api_name] = time.time()
        
        # Save to cache
        self._save_cache()
    
    def get_remaining_calls(self, api_name: str) -> int:
        """Get remaining calls for today"""
        api_name = api_name.lower()
        current_count = self.call_counts.get(api_name, 0)
        hard_cap = self.HARD_CAPS.get(api_name, 999999)
        return max(0, hard_cap - current_count)
    
    def get_usage_stats(self) -> Dict:
        """Get usage statistics for all APIs"""
        stats = {}
        for api_name, hard_cap in self.HARD_CAPS.items():
            current = self.call_counts.get(api_name, 0)
            remaining = max(0, hard_cap - current)
            percentage = (current / hard_cap * 100) if hard_cap < 999999 else 0
            
            stats[api_name] = {
                'used': current,
                'remaining': remaining,
                'limit': hard_cap if hard_cap < 999999 else 'Unlimited',
                'percentage': f"{percentage:.1f}%" if hard_cap < 999999 else 'N/A'
            }
        
        return stats
    
    def reset_counts(self):
        """Reset all counts (for testing or manual reset)"""
        self.call_counts = {}
        self._save_cache()
    
    def estimate_calls_needed(
        self,
        num_artists: int,
        use_ticketmaster: bool = False,
        use_google_sheets: bool = False
    ) -> Dict:
        """
        Estimate API calls needed for a job
        
        Args:
            num_artists: Number of unique artists
            use_ticketmaster: Whether Ticketmaster will be used
            use_google_sheets: Whether Google Sheets will be used
        
        Returns:
            Dict with estimates and whether job can proceed
        """
        estimates = {
            'spotify': 5,  # Playlist fetch + creation
            'bandsintown': num_artists,
            'ticketmaster': num_artists if use_ticketmaster else 0,
            'google_sheets': 3 if use_google_sheets else 0
        }
        
        # Check if we have capacity
        can_proceed = True
        warnings = []
        
        for api_name, needed in estimates.items():
            remaining = self.get_remaining_calls(api_name)
            if needed > remaining:
                can_proceed = False
                warnings.append(
                    f"{api_name}: need {needed}, only {remaining} remaining"
                )
        
        return {
            'estimates': estimates,
            'can_proceed': can_proceed,
            'warnings': warnings
        }


# Global rate limiter instance
_global_limiter = None


def get_rate_limiter() -> RateLimiter:
    """Get global rate limiter instance"""
    global _global_limiter
    if _global_limiter is None:
        _global_limiter = RateLimiter()
    return _global_limiter
