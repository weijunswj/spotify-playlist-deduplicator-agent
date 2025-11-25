import { useAuth } from "@/_core/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Checkbox } from "@/components/ui/checkbox";
import { APP_LOGO, APP_TITLE, getLoginUrl } from "@/const";
import { trpc } from "@/lib/trpc";
import { Music, TrendingUp, Shield, Zap } from "lucide-react";
import { useState, useEffect } from "react";
import { useLocation } from "wouter";
import { toast } from "sonner";

export default function Home() {
  const { user, loading, isAuthenticated } = useAuth();
  const [, setLocation] = useLocation();
  
  const [playlistUrl, setPlaylistUrl] = useState("");
  const [countryCode, setCountryCode] = useState("US");
  const [removeUnavailable, setRemoveUnavailable] = useState(false);
  const [useTicketmaster, setUseTicketmaster] = useState(false);
  const [keepLive, setKeepLive] = useState(false);
  const [keepFeatured, setKeepFeatured] = useState(false);
  const [keepRemix, setKeepRemix] = useState(false);
  const [countryDetected, setCountryDetected] = useState(false);
  const [showPreview, setShowPreview] = useState(false);
  
  const preview = trpc.playlist.previewPlaylist.useQuery(
    { playlistUrl },
    { enabled: false } // Only fetch when user clicks preview
  );
  
  // Auto-detect user country
  useEffect(() => {
    if (!countryDetected) {
      fetch('https://ipapi.co/json/')
        .then(res => res.json())
        .then(data => {
          if (data.country_code) {
            setCountryCode(data.country_code);
            setCountryDetected(true);
          }
        })
        .catch(() => {
          // Fallback to US if detection fails
          setCountryDetected(true);
        });
    }
  }, [countryDetected]);
  
  const rateLimits = trpc.playlist.getRateLimits.useQuery();
  const spotifyConnection = trpc.spotify.checkConnection.useQuery(undefined, {
    enabled: isAuthenticated
  });
  
  const spotifyProfile = trpc.spotify.getUserProfile.useQuery(undefined, {
    enabled: isAuthenticated && (spotifyConnection.data?.connected || false)
  });
  
  const playlists = trpc.spotify.getUserPlaylists.useQuery(undefined, {
    enabled: isAuthenticated && (spotifyConnection.data?.connected || false)
  });
  const getAuthUrl = trpc.spotify.getAuthUrl.useQuery(undefined, {
    enabled: false // Only fetch when needed
  });
  const disconnect = trpc.spotify.disconnect.useMutation({
    onSuccess: () => {
      toast.success("Spotify disconnected");
      spotifyConnection.refetch();
    }
  });
  
  const startJob = trpc.playlist.startJob.useMutation({
    onSuccess: (data) => {
      toast.success("Job started! Redirecting...");
      setLocation(`/job/${data.jobId}`);
    },
    onError: (error) => {
      toast.error(error.message || "Failed to start job");
    }
  });
  
  const handleConnectSpotify = async () => {
    const result = await getAuthUrl.refetch();
    if (result.data?.url) {
      window.location.href = result.data.url;
    }
  };
  
  const handlePreview = async () => {
    if (!playlistUrl) {
      toast.error("Please enter a playlist URL");
      return;
    }
    
    setShowPreview(true);
    await preview.refetch();
  };
  
  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    
    if (!spotifyConnection.data?.connected) {
      toast.error("Please connect Spotify first");
      return;
    }
    
    if (!playlistUrl) {
      toast.error("Please enter a playlist URL");
      return;
    }
    
    // Build confirmation message
    const options = [];
    if (keepLive) options.push("live versions");
    if (keepFeatured) options.push("featured collaborations");
    if (keepRemix) options.push("remixes");
    
    const keepMessage = options.length > 0 
      ? `\n\nWill keep: ${options.join(", ")} (1 per song)`
      : "\n\nWill keep: Only original studio versions";
    
    const confirmed = window.confirm(
      `Ready to clean your playlist?${keepMessage}\n\nA new cleaned playlist will be created (your original playlist won't be modified).`
    );
    
    if (!confirmed) return;
    
    startJob.mutate({
      playlistUrl,
      countryCode,
      removeUnavailable,
      useTicketmaster,
      keepLive,
      keepFeatured,
      keepRemix
    });
  };
  
  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary"></div>
      </div>
    );
  }
  
  return (
    <div className="min-h-screen bg-gradient-to-br from-background via-background to-muted">
      {/* Header */}
      <header className="border-b bg-background/50 backdrop-blur-sm sticky top-0 z-50">
        <div className="container mx-auto px-4 py-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Music className="h-8 w-8 text-primary" />
            <h1 className="text-2xl font-bold">{APP_TITLE}</h1>
          </div>
          
          <div className="flex items-center gap-4">
            {isAuthenticated ? (
              <>
                <Button variant="ghost" onClick={() => setLocation("/history")}>
                  History
                </Button>
                <span className="text-sm text-muted-foreground">{user?.name}</span>
              </>
            ) : (
              <Button asChild>
                <a href={getLoginUrl()}>Sign In</a>
              </Button>
            )}
          </div>
        </div>
      </header>
      
      {/* Hero Section */}
      <section className="container mx-auto px-4 py-16 text-center">
        <div className="max-w-3xl mx-auto space-y-6">
          <h2 className="text-5xl font-bold tracking-tight">
            Clean Your Spotify Playlists
            <span className="block text-primary mt-2">Find Concerts Nearby</span>
          </h2>
          <p className="text-xl text-muted-foreground">
            Remove duplicates, find unavailable tracks, and discover upcoming concerts for your favorite artists.
            All with zero API costs guaranteed.
          </p>
          
          {/* Features */}
          <div className="grid md:grid-cols-3 gap-6 mt-12">
            <Card>
              <CardHeader>
                <Zap className="h-10 w-10 text-primary mb-2" />
                <CardTitle>Smart Cleaning</CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-sm text-muted-foreground">
                  Automatically detects duplicates by title and artist. Prefers album versions over singles.
                </p>
              </CardContent>
            </Card>
            
            <Card>
              <CardHeader>
                <TrendingUp className="h-10 w-10 text-primary mb-2" />
                <CardTitle>Concert Discovery</CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-sm text-muted-foreground">
                  Search multiple sources (Bandsintown + Ticketmaster) for upcoming concerts in your area.
                </p>
              </CardContent>
            </Card>
            
            <Card>
              <CardHeader>
                <Shield className="h-10 w-10 text-primary mb-2" />
                <CardTitle>Cost Protection</CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-sm text-muted-foreground">
                  Hard rate limits ensure you never exceed free tier limits. Zero spending guaranteed.
                </p>
              </CardContent>
            </Card>
          </div>
        </div>
      </section>
      
      {/* Main Form */}
      <section className="container mx-auto px-4 pb-16">
        <Card className="max-w-2xl mx-auto">
          <CardHeader>
            <CardTitle>Clean Your Playlist</CardTitle>
            <CardDescription>
              Enter your Spotify playlist URL and preferences below
            </CardDescription>
          </CardHeader>
          <CardContent>
            {!isAuthenticated ? (
              <div className="text-center py-8">
                <p className="text-muted-foreground mb-4">
                  Sign in to start cleaning your playlists
                </p>
                <Button asChild size="lg">
                  <a href={getLoginUrl()}>Sign In with Manus</a>
                </Button>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-6">
                {/* Spotify Connection Status */}
                <Card className={spotifyConnection.data?.connected ? "bg-green-500/10 border-green-500/20" : "bg-yellow-500/10 border-yellow-500/20"}>
                  <CardContent className="pt-6">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-3 flex-1">
                        {spotifyConnection.data?.connected && spotifyProfile.data?.imageUrl && (
                          <img 
                            src={spotifyProfile.data.imageUrl} 
                            alt={spotifyProfile.data.displayName || 'User'}
                            className="w-12 h-12 rounded-full"
                          />
                        )}
                        <div>
                          <p className="font-semibold">
                            {spotifyConnection.data?.connected ? "✓ Spotify Connected" : "⚠ Spotify Not Connected"}
                          </p>
                          {spotifyConnection.data?.connected && spotifyProfile.data ? (
                            <div className="text-sm text-muted-foreground mt-1">
                              <p>{spotifyProfile.data.displayName || 'Spotify User'}</p>
                              {spotifyProfile.data.email && (
                                <p className="text-xs">{spotifyProfile.data.email}</p>
                              )}
                            </div>
                          ) : (
                            <p className="text-sm text-muted-foreground mt-1">
                              Connect your Spotify account to clean playlists
                            </p>
                          )}
                        </div>
                      </div>
                      {spotifyConnection.data?.connected ? (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => disconnect.mutate()}
                          disabled={disconnect.isPending}
                        >
                          Disconnect
                        </Button>
                      ) : (
                        <Button
                          type="button"
                          onClick={handleConnectSpotify}
                          disabled={getAuthUrl.isFetching}
                        >
                          Connect Spotify
                        </Button>
                      )}
                    </div>
                  </CardContent>
                </Card>
                
                <div className="space-y-2">
                  <Label htmlFor="playlist">Select Playlist</Label>
                  {spotifyConnection.data?.connected && playlists.data ? (
                    <Select value={playlistUrl} onValueChange={setPlaylistUrl}>
                      <SelectTrigger id="playlist">
                        <SelectValue placeholder="Choose a playlist..." />
                      </SelectTrigger>
                      <SelectContent>
                        {playlists.data.map((playlist) => (
                          <SelectItem key={playlist.id} value={`https://open.spotify.com/playlist/${playlist.id}`}>
                            <div className="flex items-center gap-2">
                              <span>{playlist.name}</span>
                              <span className="text-xs text-muted-foreground">({playlist.trackCount} tracks)</span>
                            </div>
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  ) : (
                    <Input
                      id="playlist"
                      placeholder="Connect Spotify to see your playlists"
                      disabled
                    />
                  )}
                  {spotifyConnection.data?.connected && playlistUrl && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={handlePreview}
                      disabled={preview.isFetching}
                      className="mt-2"
                    >
                      {preview.isFetching ? "Loading..." : "Preview Playlist"}
                    </Button>
                  )}
                </div>
                
                {/* Playlist Preview */}
                {showPreview && preview.data && (
                  <Card className="bg-muted/30">
                    <CardHeader>
                      <CardTitle className="text-base">{preview.data.name}</CardTitle>
                      <CardDescription>
                        {preview.data.totalTracks} tracks total • Showing first {preview.data.preview.length}
                      </CardDescription>
                    </CardHeader>
                    <CardContent>
                      <div className="space-y-2 max-h-60 overflow-y-auto">
                        {preview.data.preview.map((track, idx) => (
                          <div key={idx} className="flex items-start gap-2 text-sm">
                            <span className="text-muted-foreground w-6">{idx + 1}.</span>
                            <div className="flex-1">
                              <p className="font-medium">{track.name}</p>
                              <p className="text-xs text-muted-foreground">
                                {track.artist} • {track.album}
                              </p>
                            </div>
                          </div>
                        ))}
                      </div>
                    </CardContent>
                  </Card>
                )}
                
                <div className="space-y-2">
                  <Label htmlFor="country">Country (for concerts)</Label>
                  <Select value={countryCode} onValueChange={setCountryCode}>
                    <SelectTrigger id="country">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="US">United States</SelectItem>
                      <SelectItem value="SG">Singapore</SelectItem>
                      <SelectItem value="MY">Malaysia</SelectItem>
                      <SelectItem value="UK">United Kingdom</SelectItem>
                      <SelectItem value="CA">Canada</SelectItem>
                      <SelectItem value="AU">Australia</SelectItem>
                      <SelectItem value="JP">Japan</SelectItem>
                      <SelectItem value="KR">South Korea</SelectItem>
                      <SelectItem value="DE">Germany</SelectItem>
                      <SelectItem value="FR">France</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                
                <div className="space-y-4">
                  <div className="flex items-center space-x-2">
                    <Checkbox
                      id="remove-unavailable"
                      checked={removeUnavailable}
                      onCheckedChange={(checked) => setRemoveUnavailable(checked === true)}
                    />
                    <Label htmlFor="remove-unavailable" className="cursor-pointer">
                      Remove unavailable tracks
                    </Label>
                  </div>
                  
                  <div className="flex items-center space-x-2">
                    <Checkbox
                      id="use-ticketmaster"
                      checked={useTicketmaster}
                      onCheckedChange={(checked) => setUseTicketmaster(checked === true)}
                    />
                    <Label htmlFor="use-ticketmaster" className="cursor-pointer">
                      Use Ticketmaster API (more concert results)
                    </Label>
                  </div>
                </div>
                
                {/* Duplicate Detection Options */}
                <div className="space-y-2">
                  <Label className="text-base font-semibold">Duplicate Detection</Label>
                  <p className="text-sm text-muted-foreground">
                    By default, only original studio versions are kept. Check options below to also keep:
                  </p>
                  <div className="space-y-3 mt-3">
                    <div className="flex items-center space-x-2">
                      <Checkbox
                        id="keep-live"
                        checked={keepLive}
                        onCheckedChange={(checked) => setKeepLive(checked === true)}
                      />
                      <Label htmlFor="keep-live" className="cursor-pointer font-normal">
                        Keep live versions (1 per song)
                      </Label>
                    </div>
                    
                    <div className="flex items-center space-x-2">
                      <Checkbox
                        id="keep-featured"
                        checked={keepFeatured}
                        onCheckedChange={(checked) => setKeepFeatured(checked === true)}
                      />
                      <Label htmlFor="keep-featured" className="cursor-pointer font-normal">
                        Keep featured collaborations (1 per song)
                      </Label>
                    </div>
                    
                    <div className="flex items-center space-x-2">
                      <Checkbox
                        id="keep-remix"
                        checked={keepRemix}
                        onCheckedChange={(checked) => setKeepRemix(checked === true)}
                      />
                      <Label htmlFor="keep-remix" className="cursor-pointer font-normal">
                        Keep remixes (1 per song)
                      </Label>
                    </div>
                  </div>
                </div>
                
                {/* Rate Limits Display */}
                {rateLimits.data && (
                  <Card className="bg-muted/50">
                    <CardHeader>
                      <CardTitle className="text-sm">API Usage Today</CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-2 text-sm">
                      {Object.entries(rateLimits.data).map(([api, stats]) => {
                        if (stats.limit === 'Unlimited') return null;
                        return (
                          <div key={api} className="flex justify-between">
                            <span className="capitalize">{api.replace('_', ' ')}:</span>
                            <span className="font-mono">
                              {stats.used}/{stats.limit} ({stats.percentage})
                            </span>
                          </div>
                        );
                      })}
                      <p className="text-xs text-muted-foreground mt-2 pt-2 border-t">
                        CSV export has no API limits ✓
                      </p>
                    </CardContent>
                  </Card>
                )}
                
                <Button
                  type="submit"
                  className="w-full"
                  size="lg"
                  disabled={startJob.isPending}
                >
                  {startJob.isPending ? "Starting..." : "Clean Playlist"}
                </Button>
              </form>
            )}
          </CardContent>
        </Card>
      </section>
      
      {/* Footer */}
      <footer className="border-t py-8 text-center text-sm text-muted-foreground">
        <p>100% Free • Zero API Costs • Your original playlist is never modified</p>
      </footer>
    </div>
  );
}
