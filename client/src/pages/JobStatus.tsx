import { useAuth } from "@/_core/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { trpc } from "@/lib/trpc";
import { Music, ExternalLink, Loader2, CheckCircle2, XCircle, Clock, AlertCircle, AlertTriangle } from "lucide-react";
import { useLocation, useParams } from "wouter";
import { useEffect, useState } from "react";
import { toast } from "sonner";

export default function JobStatus() {
  const { id } = useParams<{ id: string }>();
  const jobId = parseInt(id || "0");
  const [, setLocation] = useLocation();
  const { isAuthenticated, loading: authLoading } = useAuth();
  
  const exportCSV = trpc.playlist.exportCSV.useQuery(
    { jobId },
    { enabled: false }
  );
  
  const cancelJob = trpc.jobs.cancel.useMutation({
    onSuccess: () => {
      toast.success('Job cancelled');
      refetch();
    },
    onError: (error: any) => {
      toast.error(`Failed: ${error.message}`);
    }
  });
  
  const retryJob = trpc.jobs.retryJob.useMutation({
    onSuccess: () => {
      toast.success('Job retry scheduled');
      refetch();
    },
    onError: (error: any) => {
      toast.error(`Failed to retry: ${error.message}`);
    }
  });
  

  
  const handleExportCSV = async () => {
    const result = await exportCSV.refetch();
    if (!result.data) {
      toast.error("Failed to generate CSV export");
      return;
    }
    
    const { summary, tracks, playlistName } = result.data;
    const safeName = playlistName.replace(/[^a-z0-9]/gi, '_');
    
    // Download each CSV file
    downloadCSV(summary, `${safeName}_summary.csv`);
    downloadCSV(tracks, `${safeName}_tracks.csv`);
    
    toast.success("CSV files downloaded!");
  };
  
  const downloadCSV = (content: string, filename: string) => {
    const blob = new Blob([content], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = filename;
    link.click();
    URL.revokeObjectURL(link.href);
  };
  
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
  
  // Calculate elapsed time - must be before conditional returns (Rules of Hooks)
  const [elapsedTime, setElapsedTime] = useState('');
  const [countdownTime, setCountdownTime] = useState('');
  const [isWaitingInQueue, setIsWaitingInQueue] = useState(false);
  const [liveCountdown, setLiveCountdown] = useState<string | null>(null);
  const [countdownEndTime, setCountdownEndTime] = useState<number | null>(null);
  
  useEffect(() => {
    if (!data?.job) return;
    
    const updateElapsedTime = () => {
      // Use startedAt if available (when job started processing), otherwise fall back to createdAt
      const startTime = data.job.startedAt || data.job.createdAt;
      if (!startTime) return;
      
      const start = new Date(startTime).getTime();
      const now = Date.now();
      const diff = Math.floor((now - start) / 1000); // seconds
      
      const minutes = Math.floor(diff / 60);
      const seconds = diff % 60;
      
      if (minutes > 0) {
        setElapsedTime(`${minutes}m ${seconds}s`);
      } else {
        setElapsedTime(`${seconds}s`);
      }
    };
    
    updateElapsedTime();
    const interval = setInterval(updateElapsedTime, 1000);
    
    return () => clearInterval(interval);
  }, [data?.job?.startedAt, data?.job?.createdAt]);
  
  useEffect(() => {
    if (!data?.job?.statusMessage || data?.job?.status !== 'pending') {
      setCountdownTime('');
      setIsWaitingInQueue(false);
      return;
    }
    
    const message = data.job.statusMessage;
    if (message.toLowerCase().includes('waiting in queue') || message.toLowerCase().includes('next in queue')) {
      setIsWaitingInQueue(true);
      setCountdownTime('');
      return;
    }
    setIsWaitingInQueue(false);
    setLiveCountdown(null);
    setCountdownEndTime(null);
  }, [data?.job?.statusMessage, data?.job?.status]);
  
  useEffect(() => {
    if (!data?.job?.statusMessage || isWaitingInQueue) {
      setCountdownEndTime(null);
      return;
    }
    const message = data.job.statusMessage;
    const countdownMatch = message.match(/(\d+)\s*m(?:\s*(\d+)\s*s)?|(\d+)\s*s/);
    if (countdownMatch) {
      let totalSeconds = 0;
      if (countdownMatch[1]) {
        const mins = parseInt(countdownMatch[1]);
        const secs = countdownMatch[2] ? parseInt(countdownMatch[2]) : 0;
        totalSeconds = mins * 60 + secs;
      } else if (countdownMatch[3]) {
        totalSeconds = parseInt(countdownMatch[3]);
      }
      if (totalSeconds > 0) {
        setCountdownEndTime(prev => {
          const newEndTime = Date.now() + totalSeconds * 1000;
          if (!prev || Math.abs(newEndTime - prev) > 2000) {
            return newEndTime;
          }
          return prev;
        });
      }
    }
  }, [data?.job?.statusMessage, isWaitingInQueue]);
  
  useEffect(() => {
    if (!countdownEndTime) {
      setLiveCountdown(null);
      return;
    }
    const updateCountdown = () => {
      const now = Date.now();
      const remaining = Math.max(0, countdownEndTime - now);
      if (remaining <= 0) {
        setLiveCountdown(null);
        setCountdownEndTime(null);
        return;
      }
      const totalSeconds = Math.floor(remaining / 1000);
      const minutes = Math.floor(totalSeconds / 60);
      const seconds = totalSeconds % 60;
      if (minutes > 0) {
        setLiveCountdown(`${minutes}m ${seconds}s`);
      } else {
        setLiveCountdown(`${seconds}s`);
      }
    };
    updateCountdown();
    const interval = setInterval(updateCountdown, 100);
    return () => clearInterval(interval);
  }, [countdownEndTime]);
  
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
  
  const { job, tracks } = data;
  const isRunning = !['completed', 'failed'].includes(job.status);
  
  const getStatusIcon = () => {
    if (job.status === 'completed') return <CheckCircle2 className="h-6 w-6 text-green-500" />;
    if (job.status === 'failed') return <XCircle className="h-6 w-6 text-red-500" />;
    return <Loader2 className="h-6 w-6 animate-spin text-primary" />;
  };
  
  const isLikedMigration = job.jobType === 'liked_songs_migration';

  const getStatusBadge = () => {
    const variants: Record<string, "default" | "secondary" | "destructive" | "outline"> = {
      pending: "secondary",
      analyzing: "default",
      creating_playlist: "default",
      adding_to_liked: "default",
      completed: "default",
      failed: "destructive"
    };
    const labels: Record<string, string> = {
      adding_to_liked: 'ADDING TO LIKED',
      creating_playlist: 'CREATING PLAYLIST',
    };
    return (
      <Badge variant={variants[job.status] || "default"}>
        {labels[job.status] || job.status.replace(/_/g, ' ').toUpperCase()}
      </Badge>
    );
  };
  
  const keptTracks = tracks.filter(t => t.kept);
  const removedTracks = tracks.filter(t => !t.kept && t.reason !== 'skipped');
  const skippedTracks = tracks.filter(t => t.reason === 'skipped');
  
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
            {/* Show cancel button for running jobs OR failed jobs with pending retries */}
            {(!['completed', 'failed'].includes(job.status) || (job.status === 'failed' && job.nextRetryAt)) && (
              <Button variant="destructive" onClick={() => cancelJob.mutate({ jobId })} disabled={cancelJob.isPending}>
                {cancelJob.isPending ? 'Cancelling...' : 'Cancel Job'}
              </Button>
            )}
            {/* Show retry button for failed jobs */}
            {job.status === 'failed' && (
              <Button variant="default" onClick={() => retryJob.mutate({ jobId })} disabled={retryJob.isPending}>
                {retryJob.isPending ? 'Retrying...' : 'Retry Job'}
              </Button>
            )}
            <Button variant="default" onClick={() => setLocation("/")}>
              Clean Another Playlist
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
            {/* Retry Status Display */}
            {job.status === 'failed' && job.nextRetryAt && (
              <div className="p-4 bg-orange-50 dark:bg-orange-950 border border-orange-200 dark:border-orange-800 rounded-lg">
                <div className="flex items-start gap-2">
                  <AlertCircle className="h-5 w-5 text-orange-600 mt-0.5 shrink-0" />
                  <div className="flex-1 min-w-0">
                    <p className="font-medium text-orange-700 dark:text-orange-300">
                      Automatic Retry Scheduled
                    </p>
                    <p className="text-sm text-orange-600 dark:text-orange-400 mt-1">
                      {new Date(job.nextRetryAt).getTime() > Date.now() 
                        ? `Retry ${(job.retryCount || 0) + 1} will start at ${new Date(job.nextRetryAt).toLocaleString()}`
                        : `Retry ${(job.retryCount || 0) + 1} was scheduled for ${new Date(job.nextRetryAt).toLocaleString()} (waiting for server to pick up)`}
                    </p>
                    {(job.errorMessage || job.lastError) && (
                      <p className="text-xs text-orange-500 dark:text-orange-400 mt-2 break-words">
                        <span className="font-semibold">Reason: </span>
                        {job.errorMessage || job.lastError}
                      </p>
                    )}
                  </div>
                </div>
              </div>
            )}
            {/* Consolidated error display - show only primary error (hide if retry scheduled) */}
            {job.status === 'failed' && !job.nextRetryAt && (() => {
              // Priority: Scope error > Cancellation > 5-day timeout > Rate limit > Other errors
              const isCancelled = job.errorMessage?.includes('cancelled by user');
              const isTimeout = !job.nextRetryAt && (job.retryCount || 0) > 0;
              const isRateLimit = job.errorMessage?.includes('rate limit') || job.lastError?.includes('rate limit');
              const isScopeError = job.errorMessage?.includes('Missing Spotify permissions') || job.errorMessage?.includes('SCOPE_ERROR') || job.lastError?.includes('Insufficient client scope');
              
              if (isScopeError) {
                return (
                  <div className="p-4 bg-amber-50 dark:bg-amber-950 border border-amber-300 dark:border-amber-700 rounded-lg">
                    <div className="flex items-start gap-3">
                      <AlertTriangle className="h-5 w-5 text-amber-600 dark:text-amber-400 mt-0.5 shrink-0" />
                      <div className="flex-1">
                        <p className="font-semibold text-amber-800 dark:text-amber-200">
                          Spotify Permission Required
                        </p>
                        <p className="text-sm text-amber-700 dark:text-amber-300 mt-1">
                          This job needs <strong>user-library-read</strong> and <strong>user-library-modify</strong> permissions which weren't granted when you first connected.
                        </p>
                        <div className="mt-3 flex flex-col sm:flex-row gap-2">
                          <a
                            href="https://www.spotify.com/account/apps/"
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-amber-600 hover:bg-amber-700 text-white text-sm font-medium rounded-md transition-colors"
                          >
                            1. Remove App from Spotify ↗
                          </a>
                          <span className="text-sm text-amber-700 dark:text-amber-300 self-center">
                            Then log out &amp; reconnect → resubmit this job
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              }

              if (isCancelled) {
                return (
                  <div className="p-4 bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-lg">
                    <div className="flex items-center gap-2">
                      <XCircle className="h-5 w-5 text-gray-600" />
                      <div>
                        <p className="font-medium text-gray-700 dark:text-gray-300">
                          Job Cancelled
                        </p>
                        <p className="text-sm text-gray-600 dark:text-gray-400 mt-1">
                          This job was cancelled by the user.
                        </p>
                      </div>
                    </div>
                  </div>
                );
              }
              
              if (isTimeout) {
                return (
                  <div className="p-4 bg-red-50 dark:bg-red-950 border border-red-200 dark:border-red-800 rounded-lg">
                    <div className="flex items-center gap-2">
                      <XCircle className="h-5 w-5 text-red-600" />
                      <div>
                        <p className="font-medium text-red-700 dark:text-red-300">
                          Job Failed Permanently
                        </p>
                        <p className="text-sm text-red-600 dark:text-red-400 mt-1">
                          Exceeded 5-day timeout after {job.retryCount} retry attempts
                        </p>
                        <p className="text-sm text-red-600 dark:text-red-400 mt-1">
                          You can manually retry using the "Retry Job" button above.
                        </p>
                      </div>
                    </div>
                  </div>
                );
              }
              
              // Generic error (includes rate limit if not auto-retrying)
              return (
                <div className="bg-destructive/10 p-4 rounded-lg border border-destructive/20">
                  <p className="text-sm text-destructive">
                    <strong>Error:</strong> {job.errorMessage || "Unknown error occurred"}
                  </p>
                </div>
              );
            })()}
            
            {/* Show track progress even when failed/paused if we have progress data */}
            {(isRunning || (job.status === 'failed' && job.totalTrackCount && job.totalTrackCount > 0)) && (
              <div className="bg-muted/50 p-4 rounded-lg space-y-3">
                <div className="flex items-center justify-between">
                  <p className="text-sm text-muted-foreground">
                    Processing your playlist...
                  </p>
                  <span className="text-sm font-mono text-primary">
                    {job.progress || 0}%
                  </span>
                </div>
                <div className="w-full bg-muted rounded-full h-2 overflow-hidden">
                  <div 
                    className="bg-primary h-full transition-all duration-500 ease-out"
                    style={{ width: `${job.progress || 0}%` }}
                  />
                </div>
                <div className="space-y-2">
                  {isWaitingInQueue && (
                    <div className="flex items-center gap-2 p-2 bg-yellow-500/10 border border-yellow-500/20 rounded">
                      <Loader2 className="h-4 w-4 text-yellow-600 animate-spin" />
                      <span className="text-xs text-yellow-700 font-medium">Waiting in queue...</span>
                    </div>
                  )}
                  <div className="flex items-center justify-between">
                    <p className="text-xs text-muted-foreground">
                      {isWaitingInQueue && 'Waiting for previous job to complete...'}
                      {!isWaitingInQueue && job.status === 'analyzing' && 'Analyzing playlist and detecting duplicates...'}
                      {!isWaitingInQueue && job.status === 'creating_playlist' && 'Creating cleaned playlist...'}
                      {!isWaitingInQueue && job.status === 'adding_to_liked' && 'Adding tracks to Liked Songs...'}
                      {!isWaitingInQueue && job.status === 'pending' && 'Initializing...'}
                    </p>
                  </div>
                  {job.startedAt && (
                    <div className="flex items-center gap-2">
                      <Clock className="h-4 w-4 text-muted-foreground" />
                      <span className="text-xs text-muted-foreground font-mono">
                        Elapsed: {elapsedTime}
                      </span>
                    </div>
                  )}
                </div>
                
                {/* 24-hour rate limit warning */}
                {job.statusMessage && job.statusMessage.includes('24-hour rate limit') && (
                  <div className="mt-3 p-4 bg-orange-50 dark:bg-orange-950 border border-orange-200 dark:border-orange-800 rounded-lg">
                    <div className="flex items-center gap-2">
                      <AlertCircle className="h-5 w-5 text-orange-600" />
                      <div>
                        <p className="font-medium text-orange-700 dark:text-orange-300">
                          24-Hour Rate Limit Detected
                        </p>
                        <p className="text-sm text-orange-600 dark:text-orange-400 mt-1">
                          {job.statusMessage}
                        </p>
                        <p className="text-sm text-orange-600 dark:text-orange-400 mt-1">
                          Your job will automatically resume when the rate limit clears. No action needed.
                        </p>
                      </div>
                    </div>
                  </div>
                )}
                
                {/* Real-time playlist creation / liked songs migration progress */}
                {(job.status === 'creating_playlist' || job.status === 'adding_to_liked') && job.totalTrackCount && job.totalTrackCount > 0 && !job.statusMessage?.includes('24-hour rate limit') && (
                  <div className="mt-3 space-y-2 pt-3 border-t border-border">
                    <div className="flex items-center justify-between text-sm">
                      <span className="text-muted-foreground">
                        {liveCountdown ? `Waiting for rate limit: ${liveCountdown}` : (job.statusMessage || 'Adding tracks to playlist...')}
                      </span>
                      <span className="font-medium text-primary">{job.currentTrackCount || 0} / {job.totalTrackCount}</span>
                    </div>
                    <div className="w-full bg-muted rounded-full h-2">
                      <div 
                        className="bg-green-500 h-2 rounded-full transition-all duration-300"
                        style={{ width: `${((job.currentTrackCount || 0) / job.totalTrackCount) * 100}%` }}
                      />
                    </div>
                    {/* Checkpoint indicator */}
                    {job.resumeFromTrack && job.resumeFromTrack > 0 && (
                      <div className="flex items-center gap-2 text-xs text-muted-foreground">
                        <div className="h-1.5 w-1.5 rounded-full bg-green-500" />
                        <span>Last saved: track {job.resumeFromTrack} (checkpoints every 100 tracks)</span>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
            
            {job.status === 'completed' && (
              <>
                {isLikedMigration ? (
                  <div className="grid md:grid-cols-4 gap-4">
                    <div className="bg-muted/50 p-4 rounded-lg">
                      <p className="text-sm text-muted-foreground">Playlist Tracks</p>
                      <p className="text-2xl font-bold">{job.originalCount ?? '-'}</p>
                    </div>
                    <div className="bg-muted/50 p-4 rounded-lg">
                      <p className="text-sm text-muted-foreground">Added to Liked</p>
                      <p className="text-2xl font-bold text-green-500">{job.finalCount ?? '-'}</p>
                    </div>
                    <div className="bg-muted/50 p-4 rounded-lg">
                      <p className="text-sm text-muted-foreground">Already Liked (Skipped)</p>
                      <p className="text-2xl font-bold text-blue-500">{job.duplicatesRemoved ?? 0}</p>
                    </div>
                    <div className="bg-muted/50 p-4 rounded-lg">
                      <p className="text-sm text-muted-foreground">Time Taken</p>
                      <p className="text-2xl font-bold">
                        {(() => {
                          if (!job.createdAt || !job.completedAt) return 'N/A';
                          const start = new Date(job.createdAt).getTime();
                          const end = new Date(job.completedAt).getTime();
                          const diffMs = end - start;
                          const minutes = Math.floor(diffMs / 60000);
                          const seconds = Math.floor((diffMs % 60000) / 1000);
                          return minutes > 0 ? `${minutes}m ${seconds}s` : `${seconds}s`;
                        })()}
                      </p>
                    </div>
                  </div>
                ) : (
                  <div className="grid md:grid-cols-4 gap-4">
                    <div className="bg-muted/50 p-4 rounded-lg">
                      <p className="text-sm text-muted-foreground">Original Tracks</p>
                      <p className="text-2xl font-bold">{job.originalCount ?? '-'}</p>
                    </div>
                    <div className="bg-muted/50 p-4 rounded-lg">
                      <p className="text-sm text-muted-foreground">Final Tracks</p>
                      <p className="text-2xl font-bold text-green-500">{job.finalCount ?? '-'}</p>
                    </div>
                    <div className="bg-muted/50 p-4 rounded-lg">
                      <p className="text-sm text-muted-foreground">Time Taken</p>
                      <p className="text-2xl font-bold">
                        {(() => {
                          if (!job.createdAt || !job.completedAt) return 'N/A';
                          const start = new Date(job.createdAt).getTime();
                          const end = new Date(job.completedAt).getTime();
                          const diffMs = end - start;
                          const minutes = Math.floor(diffMs / 60000);
                          const seconds = Math.floor((diffMs % 60000) / 1000);
                          return minutes > 0 ? `${minutes}m ${seconds}s` : `${seconds}s`;
                        })()}
                      </p>
                    </div>
                    <div className="bg-muted/50 p-4 rounded-lg">
                      <p className="text-sm text-muted-foreground">Duplicates Removed</p>
                      <p className="text-2xl font-bold text-orange-500">{job.duplicatesRemoved}</p>
                    </div>
                  </div>
                )}
              </>
            )}
            
            {/* "Already clean" banner - only show when completed with no tracks removed (clean mode only) */}
            {job.status === 'completed' && !isLikedMigration && !job.cleanedPlaylistUrl && (
              <Card className="bg-blue-500/10 border-blue-500/20" style={{paddingTop: '0px', paddingBottom: '0px'}}>
                <CardContent className="pt-6" style={{paddingBottom: '24px'}}>
                  <div className="flex items-start gap-3">
                    <CheckCircle2 className="h-5 w-5 text-blue-500 mt-0.5" />
                    <div>
                      <p className="font-medium text-blue-500">Your playlist is already clean!</p>
                      <p className="text-sm text-muted-foreground mt-1">
                        No duplicates or unwanted versions found with your current settings. No new playlist was created.
                      </p>
                    </div>
                  </div>
                </CardContent>
              </Card>
            )}
            
            {/* Liked Songs migration success banner */}
            {job.status === 'completed' && isLikedMigration && (
              <Card className="bg-green-500/10 border-green-500/20" style={{paddingTop: '0px', paddingBottom: '0px'}}>
                <CardContent className="pt-6" style={{paddingBottom: '24px'}}>
                  <div className="flex items-start gap-3">
                    <CheckCircle2 className="h-5 w-5 text-green-500 mt-0.5" />
                    <div>
                      <p className="font-medium text-green-600 dark:text-green-400">Migration complete!</p>
                      <p className="text-sm text-muted-foreground mt-1">
                        Tracks were added in reverse order. Open Liked Songs in Spotify and sort by <strong>"Recently Added"</strong> to see them in playlist order.
                      </p>
                    </div>
                  </div>
                </CardContent>
              </Card>
            )}

            {/* Show CSV export only after first track is added to new playlist */}
            {tracks && tracks.length > 0 && ((job.status === 'creating_playlist' && job.currentTrackCount && job.currentTrackCount > 0) || (job.status === 'adding_to_liked' && job.currentTrackCount && job.currentTrackCount > 0) || job.status === 'completed') && (
              <div className="flex items-center gap-2 flex-wrap">
                {job.cleanedPlaylistUrl && job.status === 'completed' && !isLikedMigration && (
                  <>
                    <Button asChild>
                      <a href={job.cleanedPlaylistUrl} target="_blank" rel="noopener noreferrer">
                        <ExternalLink className="h-4 w-4 mr-2" />
                        Open Cleaned Playlist in Spotify
                      </a>
                    </Button>
                  </>
                )}
                {isLikedMigration && job.status === 'completed' && (
                  <Button asChild>
                    <a href="https://open.spotify.com/collection/tracks" target="_blank" rel="noopener noreferrer">
                      <ExternalLink className="h-4 w-4 mr-2" />
                      Open Liked Songs in Spotify
                    </a>
                  </Button>
                )}
                {!isLikedMigration && (
                  <Button variant="outline" onClick={handleExportCSV} disabled={exportCSV.isFetching}>
                    {exportCSV.isFetching ? "Generating..." : "Export Analysis CSV"}
                  </Button>
                )}
              </div>
            )}
          </CardContent>
        </Card>
        
        {/* Warning Banner - show only after first track is added */}
        {tracks && tracks.length > 0 && removedTracks.length > 0 && ((job.status === 'creating_playlist' && job.currentTrackCount && job.currentTrackCount > 0) || job.status === 'completed') && (
          <Card className="bg-yellow-500/10 border-yellow-500/20">
            <CardContent className="pt-6" style={{paddingTop: '0px'}}>
              <div className="flex items-start gap-3">
                <AlertCircle className="h-5 w-5 text-yellow-500 mt-0.5 flex-shrink-0" />
                <div className="space-y-2">
                  <h3 className="font-semibold text-yellow-500">Please Review Results Carefully</h3>
                  <p className="text-sm text-muted-foreground">
                    The duplicate detection algorithm may occasionally identify songs incorrectly. 
                    Please review the removed tracks list below and export to CSV for detailed analysis before accepting the cleaned playlist.
                  </p>
                  <p className="text-sm text-muted-foreground">
                    <strong>Tip:</strong> Check for songs from different album types (Acoustic, Live, Deluxe) that should be kept as separate versions.
                  </p>
                </div>
              </div>
            </CardContent>
          </Card>
        )}
        
        {/* Skipped Tracks Warning Banner */}
        {skippedTracks.length > 0 && job.status === 'completed' && (
          <Card className="bg-orange-500/10 border-orange-500/20">
            <CardContent className="pt-6" style={{paddingTop: '0px'}}>
              <div className="flex items-start gap-3">
                <AlertCircle className="h-5 w-5 text-orange-500 mt-0.5 flex-shrink-0" />
                <div className="space-y-2">
                  <h3 className="font-semibold text-orange-500">⚠️ {skippedTracks.length} Track{skippedTracks.length > 1 ? 's' : ''} Couldn't Be Added</h3>
                  <p className="text-sm text-muted-foreground">
                    {skippedTracks.length} track{skippedTracks.length > 1 ? 's' : ''} {skippedTracks.length > 1 ? 'have' : 'has'} invalid or missing Spotify IDs and couldn't be added to the cleaned playlist. 
                    {skippedTracks.length > 1 ? 'These tracks are' : 'This track is'} marked as "Skipped" in the track list below.
                  </p>
                  <details className="text-sm">
                    <summary className="cursor-pointer text-orange-500 hover:underline">View skipped tracks</summary>
                    <ul className="mt-2 space-y-1 text-muted-foreground">
                      {skippedTracks.map((track, idx) => (
                        <li key={idx} className="pl-4">
                          • "{track.name}" by {track.artist} (ID: {track.removalDetails || 'unknown'})
                        </li>
                      ))}
                    </ul>
                  </details>
                </div>
              </div>
            </CardContent>
          </Card>
        )}
        
        
        {/* Track Details - show only after first track is added */}
        {tracks.length > 0 && ((job.status === 'creating_playlist' && job.currentTrackCount && job.currentTrackCount > 0) || job.status === 'completed') && (
          <Card>
            <CardHeader>
              <CardTitle>Track Analysis</CardTitle>
              <CardDescription>
                {keptTracks.length} kept, {removedTracks.length} removed{skippedTracks.length > 0 && `, ${skippedTracks.length} skipped`}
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
                    <TableHead>Details</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {tracks.slice(0, 50).map((track, idx) => (
                    <TableRow key={idx}>
                      <TableCell className="font-medium">{track.name}</TableCell>
                      <TableCell>{track.artist}</TableCell>
                      <TableCell className="text-sm text-muted-foreground">{track.album}</TableCell>
                      <TableCell>
                        {track.reason === 'skipped' ? (
                          <Badge variant="outline" className="border-yellow-500 text-yellow-600">Skipped</Badge>
                        ) : track.kept ? (
                          <Badge variant="default">Kept</Badge>
                        ) : (
                          <Badge variant="secondary">Removed</Badge>
                        )}
                      </TableCell>
                      <TableCell className="text-sm text-muted-foreground capitalize">
                        {track.reason}
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground max-w-xs">
                        {track.removalDetails || '-'}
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
