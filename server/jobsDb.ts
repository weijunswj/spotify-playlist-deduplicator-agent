/**
 * Database helpers for playlist cleaning jobs
 */

import { eq, desc } from "drizzle-orm";
import { getDb } from "./db";
import { jobs, tracks, concerts, InsertJob, InsertTrack, InsertConcert } from "../drizzle/schema";

/**
 * Create a new job
 */
export async function createJob(data: InsertJob) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  const result = await db.insert(jobs).values(data);
  return result[0].insertId;
}

/**
 * Update job status and results
 */
export async function updateJob(
  jobId: number,
  updates: Partial<InsertJob>
) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  await db.update(jobs).set(updates).where(eq(jobs.id, jobId));
}

/**
 * Get job by ID
 */
export async function getJobById(jobId: number) {
  const db = await getDb();
  if (!db) return null;
  
  const result = await db.select().from(jobs).where(eq(jobs.id, jobId)).limit(1);
  return result[0] || null;
}

/**
 * Get user's jobs
 */
export async function getUserJobs(userId: number, limit: number = 20) {
  const db = await getDb();
  if (!db) return [];
  
  return await db
    .select()
    .from(jobs)
    .where(eq(jobs.userId, userId))
    .orderBy(desc(jobs.createdAt))
    .limit(limit);
}

/**
 * Save tracks for a job
 */
export async function saveTracks(jobId: number, trackData: InsertTrack[]) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  if (trackData.length === 0) return;
  
  // Insert in batches to avoid query size limits
  const batchSize = 100;
  for (let i = 0; i < trackData.length; i += batchSize) {
    const batch = trackData.slice(i, i + batchSize);
    await db.insert(tracks).values(batch);
  }
}

/**
 * Get tracks for a job (ordered by most recently added first)
 */
export async function getJobTracks(jobId: number) {
  const db = await getDb();
  if (!db) return [];
  
  return await db.select().from(tracks).where(eq(tracks.jobId, jobId)).orderBy(desc(tracks.addedAt));
}

/**
 * Save concerts for a job
 */
export async function saveConcerts(jobId: number, concertData: InsertConcert[]) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  if (concertData.length === 0) return;
  
  await db.insert(concerts).values(concertData);
}

/**
 * Get concerts for a job
 */
export async function getJobConcerts(jobId: number) {
  const db = await getDb();
  if (!db) return [];
  
  return await db.select().from(concerts).where(eq(concerts.jobId, jobId));
}
