import { useAuth } from "@/_core/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Checkbox } from "@/components/ui/checkbox";
import { APP_LOGO, APP_TITLE, getLoginUrl } from "@/const";
import { trpc } from "@/lib/trpc";
import { Music, TrendingUp, Shield, Zap, Heart, ListMusic } from "lucide-react";
import { useState, useEffect } from "react";
import { useLocation } from "wouter";
import { toast } from "sonner";

export default function Home() {
  const { user, loading, isAuthenticated } = useAuth();
  const [, setLocation] = useLocation();
  
  const [playlistUrl, setPlaylistUrl] = useState("");
  const [delaySeconds, setDelaySeconds] = useState(1); // 0 = batch mode, 1 = 1s delay (default)
  const [showPreview, setShowPreview] = useState(false);
  const [, setUpdateTrigger] = useState(0); // Trigger re-render for timestamp updates
  
  // Helper to format "X minutes ago"
  const getTimeAgo = (timestamp: number | undefined) => {
    if (!timestamp) return null;
    const seconds = Math.floor((Date.now() - timestamp) / 1000);
    if (seconds < 60) return 'just now';
    const minutes = Math.floor(seconds / 60);
    if (minutes < 60) return `${minutes} minute${minutes === 1 ? '' : 's'} ago`;
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return `${hours} hour${hours === 1 ? '' : 's'} ago`;
    const days = Math.floor(hours / 24);
    return `${days} day${days === 1 ? '' : 's'} ago`;
  };
  
  const preview = trpc.playlist.previewPlaylist.useQuery(
    { playlistUrl },
    { enabled: false } // Only fetch when user clicks preview
  );
  
  // Update timestamp display every minute
  useEffect(() => {
    const interval = setInterval(() => {
      setUpdateTrigger(prev => prev + 1);
    }, 60000); // Update every minute
    return () => clearInterval(interval);
  }, []);
  

  
  // Rate limit polling removed - jobs now handle rate limits internally with auto-retry
  const spotifyConnection = trpc.spotify.checkConnection.useQuery(undefined, {
    enabled: isAuthenticated
  });
  
  const spotifyProfile = trpc.spotify.getUserProfile.useQuery(undefined, {
    enabled: isAuthenticated && (spotifyConnection.data?.connected || false)
  });
  
  const playlists = trpc.spotify.getUserPlaylists.useQuery(undefined, {
    enabled: false, // Manual fetch only - prevents automatic rate limit hits
    staleTime: Infinity, // Cache forever until user manually refreshes
    retry: false // Don't retry on rate limit errors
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
  
  const [jobMode, setJobMode] = useState<'clean' | 'migrate_liked'>('clean');
  const [clearBeforeMigrate, setClearBeforeMigrate] = useState(false);

  const startJob = trpc.playlist.startJob.useMutation({
    onSuccess: (data) => {
      toast.success("Job started! Redirecting...");
      setLocation(`/job/${data.jobId}`);
    },
    onError: (error) => {
      toast.error(error.message || "Failed to start job");
    }
  });

  const startLikedMigration = trpc.playlist.startLikedSongsMigration.useMutation({
    onSuccess: (data) => {
      toast.success("Migration started! Redirecting...");
      setLocation(`/job/${data.jobId}`);
    },
    onError: (error) => {
      toast.error(error.message || "Failed to start migration");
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

    if (jobMode === 'migrate_liked') {
      startLikedMigration.mutate({ playlistUrl, clearBeforeMigrate });
      return;
    }
    
    startJob.mutate({
      playlistUrl,
      removeUnavailable: false,
      slowMode: delaySeconds > 0,
      delaySeconds: delaySeconds > 0 ? delaySeconds : 0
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
            Manage Your Spotify Library
            <span className="block text-primary mt-2">Clean, Migrate &amp; Organise</span>
          </h2>
          <p className="text-xl text-muted-foreground">
            Remove duplicates from playlists or migrate entire playlists into your Liked Songs — preserving order, skipping tracks you already have.
          </p>
          
          {/* Features */}
          <div className="grid md:grid-cols-2 gap-4 mt-12 max-w-2xl mx-auto">
            <Card>
              <CardHeader>
                <Zap className="h-10 w-10 text-primary mb-2" />
                <CardTitle>Smart Cleaning</CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-sm text-muted-foreground">
                  Detects duplicates by title and artist. Prefers album versions over singles. Creates a new cleaned playlist.
                </p>
              </CardContent>
            </Card>
            
            <Card>
              <CardHeader>
                <Heart className="h-10 w-10 text-primary mb-2" />
                <CardTitle>Migrate to Liked Songs</CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-sm text-muted-foreground">
                  Add an entire playlist to your Liked Songs. Skips tracks you already liked. Adds in reverse order so "Recently Added" sort matches playlist order.
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <TrendingUp className="h-10 w-10 text-primary mb-2" />
                <CardTitle>Preserve Order</CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-sm text-muted-foreground">
                  Tracks are added one-by-one. Automatically pauses and resumes on Spotify rate limits — no manual intervention needed.
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <ListMusic className="h-10 w-10 text-primary mb-2" />
                <CardTitle>Resume &amp; Retry</CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-sm text-muted-foreground">
                  Jobs checkpoint progress every 100 tracks. Interrupted jobs resume from where they left off — never restart from scratch.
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
                <Card className={spotifyConnection.data?.connected ? "bg-green-500/10 border-green-500/20" : "bg-yellow-500/10 border-yellow-500/20"} style={{paddingTop: '0px', paddingBottom: '0px'}}>
                  <CardContent className="pt-6" style={{paddingTop: '20px', paddingBottom: '20px'}}>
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
                
                {/* Rate limit banner removed - jobs handle rate limits internally */}
                
                <div className="space-y-2">
                  <Label htmlFor="playlist">Select Playlist</Label>
                  {/* Priority: Show dropdown if we have data (even if cached), then check loading/error states */}
                  {spotifyConnection.data?.connected && playlists.data ? (
                    <div className="space-y-2">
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
                      <div className="flex items-center justify-between gap-2">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => playlists.refetch()}
                          disabled={playlists.isFetching}
                          className="flex-1"
                        >
                          {playlists.isFetching ? "Refreshing..." : "Refresh Playlists"}
                        </Button>
                        {playlists.dataUpdatedAt && (
                          <span className="text-xs text-muted-foreground whitespace-nowrap">
                            {getTimeAgo(playlists.dataUpdatedAt)}
                          </span>
                        )}
                      </div>
                    </div>
                  ) : spotifyConnection.data?.connected && playlists.isLoading ? (
                    <Input
                      id="playlist"
                      placeholder="Loading playlists..."
                      disabled
                    />
                  ) : spotifyConnection.data?.connected ? (
                    <div className="space-y-2">
                      <div className="flex gap-2">
                        <Input
                          id="playlist"
                          placeholder="Paste Spotify playlist URL or click button to load dropdown"
                          value={playlistUrl}
                          onChange={(e) => setPlaylistUrl(e.target.value)}
                          className="flex-1"
                        />
                        <Button
                          type="button"
                          variant="outline"
                          onClick={() => playlists.refetch()}
                          disabled={playlists.isFetching}
                        >
                          {playlists.isFetching ? "Loading..." : "Load Playlists"}
                        </Button>
                      </div>
                      {playlists.isError && (
                        <p className="text-sm text-yellow-600 dark:text-yellow-500">
                          ⚠️ Couldn't load playlists. Use URL input or try again later.
                        </p>
                      )}
                    </div>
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
                        {preview.data.preview.map((track: { name: string; artist: string; album: string }, idx: number) => (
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
                
                {/* Job Mode Selector */}
                <div className="rounded-lg border p-4 space-y-3">
                  <Label className="font-semibold">What do you want to do?</Label>
                  <div className="grid grid-cols-2 gap-3">
                    <button
                      type="button"
                      onClick={() => setJobMode('clean')}
                      className={`flex flex-col items-start gap-1 rounded-lg border p-3 text-left transition-colors ${
                        jobMode === 'clean'
                          ? 'border-primary bg-primary/10'
                          : 'border-border hover:border-primary/50'
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        <Zap className="h-4 w-4 text-primary" />
                        <span className="font-medium text-sm">Clean Playlist</span>
                      </div>
                      <p className="text-xs text-muted-foreground">
                        Remove duplicates and create a new cleaned playlist.
                      </p>
                    </button>
                    <button
                      type="button"
                      onClick={() => setJobMode('migrate_liked')}
                      className={`flex flex-col items-start gap-1 rounded-lg border p-3 text-left transition-colors ${
                        jobMode === 'migrate_liked'
                          ? 'border-primary bg-primary/10'
                          : 'border-border hover:border-primary/50'
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        <Heart className="h-4 w-4 text-primary" />
                        <span className="font-medium text-sm">Migrate to Liked Songs</span>
                      </div>
                      <p className="text-xs text-muted-foreground">
                        Add all playlist tracks to your Liked Songs, skipping already-liked ones.
                      </p>
                    </button>
                  </div>
                  {jobMode === 'migrate_liked' && (
                    <div className="space-y-2">
                      <div className="rounded-md bg-yellow-500/10 border border-yellow-500/20 px-3 py-2 text-xs text-yellow-700 dark:text-yellow-400">
                        ⚠️ Tracks are added in reverse order so your Liked Songs (sorted by "Recently Added") matches the playlist order.
                      </div>
                      <div className="flex items-start gap-3 rounded-md border border-red-500/30 bg-red-500/10 px-3 py-2">
                        <Checkbox
                          id="clearBeforeMigrate"
                          checked={clearBeforeMigrate}
                          onCheckedChange={(v) => setClearBeforeMigrate(Boolean(v))}
                          className="mt-0.5"
                        />
                        <div>
                          <label htmlFor="clearBeforeMigrate" className="text-xs font-medium text-red-700 dark:text-red-400 cursor-pointer">
                            Clear all existing Liked Songs first
                          </label>
                          <p className="text-xs text-red-600/70 dark:text-red-400/70 mt-0.5">
                            ⚠️ This permanently removes every track from your Liked Songs before adding the playlist. Cannot be undone.
                          </p>
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                {/* Speed options — only for clean mode */}
                {jobMode === 'clean' && (
                <div className="rounded-lg border p-4 space-y-4">
                           <div className="space-y-3">
                    <div>
                      <Label className="font-semibold">
                        Track Addition Mode
                      </Label>
                      <p className="text-sm text-muted-foreground mt-1">
                        Choose between batch mode (fast) or 1-second delays between tracks.
                      </p>
                        {!showPreview && playlistUrl && preview.data && delaySeconds === 1 && (
                          <span className="block mt-1 font-medium">
                            Estimated time: ~{Math.ceil(preview.data.totalTracks / 60)} minutes
                          </span>
                        )}
                        {!showPreview && playlistUrl && preview.data && delaySeconds === 0 && (
                          <span className="block mt-1 font-medium">
                            Estimated time: ~{Math.ceil(preview.data.totalTracks / 30)} seconds
                          </span>
                        )}
                    </div>
                    
                    <div className="space-y-2">
                      <Label htmlFor="delaySeconds" className="text-sm">
                        Speed Mode
                      </Label>
                      <Select
                        value={delaySeconds.toString()}
                        onValueChange={(value) => setDelaySeconds(parseInt(value))}
                      >
                        <SelectTrigger id="delaySeconds" className="w-full">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="1">1 second delay (default)</SelectItem>
                          <SelectItem value="0">Batch mode (fast)</SelectItem>
                        </SelectContent>
                      </Select>
                      <p className="text-xs text-muted-foreground">
                        {delaySeconds === 1
                          ? "1s delay: Adds one track per second with pauses between."
                          : "Batch mode: Tracks added as quickly as possible."}
                      </p>
                    </div>

                  </div>
                </div>
                )}
                
                <Button
                  type="submit"
                  className="w-full"
                  size="lg"
                  disabled={startJob.isPending || startLikedMigration.isPending}
                >
                  {startJob.isPending || startLikedMigration.isPending
                    ? "Starting..."
                    : jobMode === 'migrate_liked'
                    ? "Migrate to Liked Songs"
                    : "Clean Playlist"}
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
