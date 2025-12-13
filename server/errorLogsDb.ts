import { errorLogs, type InsertErrorLog } from "../drizzle/schema";
import { getDb } from "./db";
import { eq } from "drizzle-orm";

/**
 * Log an error during job execution
 */
export async function logError(errorLog: InsertErrorLog): Promise<void> {
  const db = await getDb();
  if (!db) {
    console.warn("[errorLogsDb] Cannot log error: database not available");
    return;
  }

  try {
    await db.insert(errorLogs).values(errorLog);
  } catch (error) {
    console.error("[errorLogsDb] Failed to log error:", error);
  }
}

/**
 * Get all error logs for a job
 */
export async function getErrorLogsByJobId(jobId: number) {
  const db = await getDb();
  if (!db) {
    console.warn("[errorLogsDb] Cannot get error logs: database not available");
    return [];
  }

  try {
    return await db
      .select()
      .from(errorLogs)
      .where(eq(errorLogs.jobId, jobId))
      .orderBy(errorLogs.createdAt);
  } catch (error) {
    console.error("[errorLogsDb] Failed to get error logs:", error);
    return [];
  }
}
