import { useAuth } from "@/_core/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { trpc } from "@/lib/trpc";
import { Music, ExternalLink, Loader2, CheckCircle2, XCircle, Clock } from "lucide-react";
import { useLocation, useParams } from "wouter";
import { useEffect } from "react";
import { toast } from "sonner";

export default function JobStatus() {
  const { id } = useParams<{ id: string }>();
  const jobId = parseInt(id || "0");
  const [, setLocation] = useLocation();
  const { isAuthenticated, loading: authLoading } = useAuth();
  
  const { data, isLoading, refetch } = trpc.playlist.getJob.useQuery(
    { jobId },
    { 
      enabled: isAuthenticated && jobId > 0, 
      refetchInterval: (query) => {
        // Refetch every 2s if job is still running
        const jobData = query.state.data;
        if (jobData?.job.status && !['completed', 'failed'].includes(jobData.job.status)) {
          return 2000;
        }
        return false;
      }
    }
  );
  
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
          <p className="text-muted-foreground">Loading job status...</p>
        </div>
      </div>
    );
  }
  
  if (!data) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <Card>
          <CardHeader>
            <CardTitle>Job Not Found</CardTitle>
            <CardDescription>This job doesn't exist or you don't have access to it.</CardDescription>
          </CardHeader>
          <CardContent>
            <Button onClick={() => setLocation("/")}>Go Home</Button>
          </CardContent>
        </Card>
      </div>
    );
  }
  
  const { job, tracks, concerts } = data;
  const isRunning = !['completed', 'failed'].includes(job.status);
  
  const getStatusIcon = () => {
    if (job.status === 'completed') return <CheckCircle2 className="h-6 w-6 text-green-500" />;
    if (job.status === 'failed') return <XCircle className="h-6 w-6 text-red-500" />;
    return <Loader2 className="h-6 w-6 animate-spin text-primary" />;
  };
  
  const getStatusBadge = () => {
    const variants: Record<string, "default" | "secondary" | "destructive" | "outline"> = {
      pending: "secondary",
      analyzing: "default",
      creating_playlist: "default",
      searching_concerts: "default",
      completed: "default",
      failed: "destructive"
    };
    
    return (
      <Badge variant={variants[job.status] || "default"}>
        {job.status.replace(/_/g, ' ').toUpperCase()}
      </Badge>
    );
  };
  
  const keptTracks = tracks.filter(t => t.kept);
  const removedTracks = tracks.filter(t => !t.kept);
  
  return (
    <div className="min-h-screen bg-gradient-to-br from-background via-background to-muted">
      {/* Header */}
      <header className="border-b bg-background/50 backdrop-blur-sm sticky top-0 z-50">
        <div className="container mx-auto px-4 py-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Music className="h-8 w-8 text-primary" />
            <h1 className="text-2xl font-bold">Job Status</h1>
          </div>
          
          <div className="flex items-center gap-4">
            <Button variant="ghost" onClick={() => setLocation("/")}>
              Home
            </Button>
            <Button variant="ghost" onClick={() => setLocation("/history")}>
              History
            </Button>
          </div>
        </div>
      </header>
      
      <div className="container mx-auto px-4 py-8 space-y-6">
        {/* Status Overview */}
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <div className="space-y-1">
                <CardTitle className="flex items-center gap-2">
                  {getStatusIcon()}
                  {job.playlistName || "Playlist Cleaning Job"}
                </CardTitle>
                <CardDescription>
                  Started {new Date(job.createdAt).toLocaleString()}
                </CardDescription>
              </div>
              {getStatusBadge()}
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            {isRunning && (
              <div className="bg-muted/50 p-4 rounded-lg">
                <p className="text-sm text-muted-foreground">
                  Processing your playlist... This may take a few minutes depending on playlist size.
                </p>
              </div>
            )}
            
            {job.status === 'failed' && (
              <div className="bg-destructive/10 p-4 rounded-lg border border-destructive/20">
                <p className="text-sm text-destructive">
                  <strong>Error:</strong> {job.errorMessage || "Unknown error occurred"}
                </p>
              </div>
            )}
            
            {job.status === 'completed' && (
              <div className="grid md:grid-cols-4 gap-4">
                <div className="bg-muted/50 p-4 rounded-lg">
                  <p className="text-sm text-muted-foreground">Original Tracks</p>
                  <p className="text-2xl font-bold">{job.originalCount}</p>
                </div>
                <div className="bg-muted/50 p-4 rounded-lg">
                  <p className="text-sm text-muted-foreground">Final Tracks</p>
                  <p className="text-2xl font-bold text-green-500">{job.finalCount}</p>
                </div>
                <div className="bg-muted/50 p-4 rounded-lg">
                  <p className="text-sm text-muted-foreground">Duplicates Removed</p>
                  <p className="text-2xl font-bold text-orange-500">{job.duplicatesRemoved}</p>
                </div>
                <div className="bg-muted/50 p-4 rounded-lg">
                  <p className="text-sm text-muted-foreground">Concerts Found</p>
                  <p className="text-2xl font-bold text-primary">{job.concertsFound}</p>
                </div>
              </div>
            )}
            
            {job.cleanedPlaylistUrl && (
              <div className="flex items-center gap-2">
                <Button asChild>
                  <a href={job.cleanedPlaylistUrl} target="_blank" rel="noopener noreferrer">
                    <ExternalLink className="h-4 w-4 mr-2" />
                    Open Cleaned Playlist in Spotify
                  </a>
                </Button>
                <Button variant="outline" onClick={() => toast.info("Google Sheets export coming soon!")}>
                  Export to Sheets
                </Button>
              </div>
            )}
          </CardContent>
        </Card>
        
        {/* Concerts */}
        {concerts.length > 0 && (
          <Card>
            <CardHeader>
              <CardTitle>Upcoming Concerts ({concerts.length})</CardTitle>
              <CardDescription>
                Concerts for artists in your cleaned playlist
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Artist</TableHead>
                    <TableHead>Date</TableHead>
                    <TableHead>Venue</TableHead>
                    <TableHead>City</TableHead>
                    <TableHead>Source</TableHead>
                    <TableHead>Tickets</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {concerts.map((concert, idx) => (
                    <TableRow key={idx}>
                      <TableCell className="font-medium">{concert.artist}</TableCell>
                      <TableCell>{new Date(concert.date).toLocaleDateString()}</TableCell>
                      <TableCell>{concert.venue}</TableCell>
                      <TableCell>{concert.city}</TableCell>
                      <TableCell>
                        <Badge variant="outline">{concert.source}</Badge>
                      </TableCell>
                      <TableCell>
                        {concert.ticketLink && (
                          <Button asChild variant="ghost" size="sm">
                            <a href={concert.ticketLink} target="_blank" rel="noopener noreferrer">
                              <ExternalLink className="h-4 w-4" />
                            </a>
                          </Button>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        )}
        
        {/* Track Details */}
        {tracks.length > 0 && (
          <Card>
            <CardHeader>
              <CardTitle>Track Analysis</CardTitle>
              <CardDescription>
                {keptTracks.length} kept, {removedTracks.length} removed
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Track</TableHead>
                    <TableHead>Artist</TableHead>
                    <TableHead>Album</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Reason</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {tracks.slice(0, 50).map((track, idx) => (
                    <TableRow key={idx}>
                      <TableCell className="font-medium">{track.name}</TableCell>
                      <TableCell>{track.artist}</TableCell>
                      <TableCell className="text-sm text-muted-foreground">{track.album}</TableCell>
                      <TableCell>
                        {track.kept ? (
                          <Badge variant="default">Kept</Badge>
                        ) : (
                          <Badge variant="secondary">Removed</Badge>
                        )}
                      </TableCell>
                      <TableCell className="text-sm text-muted-foreground capitalize">
                        {track.reason}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              {tracks.length > 50 && (
                <p className="text-sm text-muted-foreground text-center mt-4">
                  Showing first 50 of {tracks.length} tracks
                </p>
              )}
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}
