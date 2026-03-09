import { useAuth } from "@/_core/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { trpc } from "@/lib/trpc";
import { Music, Loader2, ExternalLink } from "lucide-react";
import { useLocation } from "wouter";
import { useEffect } from "react";

export default function History() {
  const [, setLocation] = useLocation();
  const { isAuthenticated, loading: authLoading } = useAuth();
  
  const { data: jobs, isLoading } = trpc.playlist.getHistory.useQuery(undefined, {
    enabled: isAuthenticated
  });
  
  useEffect(() => {
    if (!authLoading && !isAuthenticated) {
      setLocation("/");
    }
  }, [authLoading, isAuthenticated, setLocation]);
  
  if (authLoading || isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-center space-y-4">
          <Loader2 className="h-12 w-12 animate-spin mx-auto text-primary" />
          <p className="text-muted-foreground">Loading history...</p>
        </div>
      </div>
    );
  }
  
  const getStatusBadge = (status: string) => {
    const variants: Record<string, "default" | "secondary" | "destructive" | "outline"> = {
      pending: "secondary",
      analyzing: "default",
      creating_playlist: "default",
      completed: "default",
      failed: "destructive"
    };
    
    return (
      <Badge variant={variants[status] || "default"}>
        {status.replace(/_/g, ' ').toUpperCase()}
      </Badge>
    );
  };
  
  return (
    <div className="min-h-screen bg-gradient-to-br from-background via-background to-muted">
      {/* Header */}
      <header className="border-b bg-background/50 backdrop-blur-sm sticky top-0 z-50">
        <div className="container mx-auto px-4 py-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Music className="h-8 w-8 text-primary" />
            <h1 className="text-2xl font-bold">Job History</h1>
          </div>
          
          <Button variant="ghost" onClick={() => setLocation("/")}>
            Home
          </Button>
        </div>
      </header>
      
      <div className="container mx-auto px-4 py-8">
        {!jobs || jobs.length === 0 ? (
          <Card>
            <CardHeader>
              <CardTitle>No Jobs Yet</CardTitle>
              <CardDescription>
                You haven't cleaned any playlists yet. Start by cleaning your first playlist!
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Button onClick={() => setLocation("/")}>Clean a Playlist</Button>
            </CardContent>
          </Card>
        ) : (
          <div className="grid gap-4">
            {jobs.map((job) => (
              <Card key={job.id} className="hover:shadow-lg transition-shadow cursor-pointer"
                    onClick={() => setLocation(`/job/${job.id}`)}>
                <CardHeader>
                  <div className="flex items-center justify-between">
                    <div className="space-y-1">
                      <CardTitle className="text-lg">
                        {job.playlistName || "Unnamed Playlist"}
                      </CardTitle>
                      <CardDescription>
                        {new Date(job.createdAt).toLocaleString()}
                      </CardDescription>
                    </div>
                    {getStatusBadge(job.status)}
                  </div>
                </CardHeader>
                <CardContent>
                  {/* Retry Status */}
                  {job.status === 'failed' && job.nextRetryAt && (
                    <div className="mb-4 p-3 bg-orange-50 dark:bg-orange-950 border border-orange-200 dark:border-orange-800 rounded-lg">
                      <p className="text-sm font-medium text-orange-700 dark:text-orange-300">
                        {new Date(job.nextRetryAt).getTime() > Date.now() 
                          ? `Retry ${(job.retryCount || 0) + 1} scheduled`
                          : 'Retry pending...'}
                      </p>
                      {(job.errorMessage || job.lastError) && (
                        <p className="text-xs text-orange-500 dark:text-orange-400 mt-1 break-words">
                          <span className="font-semibold">Reason: </span>
                          {job.errorMessage || job.lastError}
                        </p>
                      )}
                    </div>
                  )}
                  {job.status === 'failed' && !job.nextRetryAt && (() => {
                    // Determine actual failure reason
                    const isCancelled = job.errorMessage?.includes('cancelled by user');
                    const isTimeout = (job.retryCount || 0) > 0;
                    
                    let errorText = 'Failed permanently';
                    if (isCancelled) {
                      errorText = 'Cancelled by user';
                    } else if (isTimeout) {
                      errorText = 'Failed permanently (exceeded 5-day timeout)';
                    } else if (job.errorMessage) {
                      errorText = job.errorMessage;
                    }
                    
                    return (
                      <div className="mb-4 p-3 bg-red-50 dark:bg-red-950 border border-red-200 dark:border-red-800 rounded-lg">
                        <p className="text-sm text-red-700 dark:text-red-300">
                          {errorText}
                        </p>
                      </div>
                    );
                  })()}
                  <div className="mb-4">
                    <p className="text-muted-foreground text-xs">Playlist URL</p>
                    <p className="text-sm font-mono truncate text-blue-500 hover:text-blue-600">
                      {job.playlistUrl ? (
                        <a href={job.playlistUrl} target="_blank" rel="noopener noreferrer" className="underline">
                          {job.playlistUrl}
                        </a>
                      ) : '-'}
                    </p>
                  </div>
                  {/* Show stats only for completed jobs or jobs with data */}
                  {(job.status === 'completed' || job.originalCount !== null) && (
                    <div className="grid md:grid-cols-4 gap-4 text-sm">
                      <div>
                        <p className="text-muted-foreground">Original</p>
                        <p className="font-semibold">{job.originalCount ?? '-'}</p>
                      </div>
                      <div>
                        <p className="text-muted-foreground">Final</p>
                        <p className="font-semibold text-green-500">{job.finalCount ?? '-'}</p>
                      </div>
                      <div>
                        <p className="text-muted-foreground">Removed</p>
                        <p className="font-semibold text-orange-500">{job.duplicatesRemoved ?? '-'}</p>
                      </div>
                    </div>
                  )}
                  
                  {job.cleanedPlaylistUrl && (
                    <div className="mt-4">
                      <Button
                        asChild
                        variant="outline"
                        size="sm"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <a href={job.cleanedPlaylistUrl} target="_blank" rel="noopener noreferrer">
                          <ExternalLink className="h-4 w-4 mr-2" />
                          Open in Spotify
                        </a>
                      </Button>
                    </div>
                  )}
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
