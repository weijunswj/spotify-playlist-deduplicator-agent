import { eq } from "drizzle-orm";
import { drizzle, MySql2Database } from "drizzle-orm/mysql2";
import mysql from "mysql2/promise";
import { InsertUser, users } from "../drizzle/schema";
import { ENV } from './_core/env';

let _db: MySql2Database<Record<string, never>> | null = null;
let _pool: mysql.Pool | null = null;
let _lastHealthCheck = 0;
const HEALTH_CHECK_INTERVAL = 30000; // 30 seconds
let _activeOperations = 0; // Track active database operations

/**
 * Create MySQL connection pool with health checks and retry logic
 */
function createPool(): mysql.Pool {
  if (!process.env.DATABASE_URL) {
    throw new Error("DATABASE_URL not configured");
  }

  // Creating connection pool...
  
  const pool = mysql.createPool({
    uri: process.env.DATABASE_URL,
    // Connection pool settings
    connectionLimit: 10, // Maximum number of connections
    queueLimit: 0, // Unlimited queue
    waitForConnections: true,
    
    // Connection timeout settings
    connectTimeout: 10000, // 10 seconds to establish connection
    
    // Keep-alive settings to prevent idle connection drops
    enableKeepAlive: true,
    keepAliveInitialDelay: 10000, // 10 seconds
    
    // Character set
    charset: 'utf8mb4',
  });

  // Note: mysql2/promise Pool doesn't emit 'error' events
  // Errors are handled per-connection when acquired from pool

  // Connection pool created
  return pool;
}

/**
 * Perform health check on database connection
 */
async function healthCheck(): Promise<boolean> {
  const now = Date.now();
  
  // Skip if checked recently
  if (now - _lastHealthCheck < HEALTH_CHECK_INTERVAL) {
    return true;
  }

  if (!_pool) {
    return false;
  }

  try {
    const connection = await _pool.getConnection();
    await connection.ping();
    connection.release();
    _lastHealthCheck = now;
    // Health check passed
    return true;
  } catch (error) {
    console.error('[Database] Health check failed:', error);
    return false;
  }
}

/**
 * Get database instance with connection pool and health checks
 */
export async function getDb() {
  if (!process.env.DATABASE_URL) {
    return null;
  }

  // Create pool if not exists
  if (!_pool) {
    try {
      _pool = createPool();
    } catch (error) {
      console.error("[Database] Failed to create pool:", error);
      return null;
    }
  }

  // Create drizzle instance if not exists
  if (!_db) {
    try {
      _db = drizzle(_pool);
      // Drizzle ORM initialized
    } catch (error) {
      console.error("[Database] Failed to initialize Drizzle:", error);
      return null;
    }
  }

  // Perform health check
  const healthy = await healthCheck();
  if (!healthy) {
    // Only recreate pool if there are no active operations
    if (_activeOperations > 0) {
      console.warn(`[Database] Health check failed but ${_activeOperations} operations are active, skipping pool recreation`);
      // Mark as checked to avoid spamming logs
      _lastHealthCheck = Date.now();
    } else {
      console.warn('[Database] Health check failed, attempting to recreate pool...');
      
      // Close old pool
      if (_pool) {
        try {
          await _pool.end();
        } catch (error) {
          console.error('[Database] Error closing old pool:', error);
        }
      }
      
      // Reset and recreate
      _pool = null;
      _db = null;
      
      try {
        _pool = createPool();
        _db = drizzle(_pool);
        _lastHealthCheck = Date.now();
        // Pool recreated
      } catch (error) {
        console.error('[Database] Failed to recreate pool:', error);
        return null;
      }
    }
  }

  return _db;
}

/**
 * Mark the start of a database operation (prevents pool closure)
 */
export function startDbOperation() {
  _activeOperations++;
}

/**
 * Mark the end of a database operation
 */
export function endDbOperation() {
  _activeOperations = Math.max(0, _activeOperations - 1);
}

/**
 * Wrap a database operation with automatic tracking
 */
export async function withDbOperation<T>(fn: () => Promise<T>): Promise<T> {
  startDbOperation();
  try {
    return await fn();
  } finally {
    endDbOperation();
  }
}

/**
 * Close database connection pool gracefully
 */
export async function closeDb() {
  if (_pool) {
    console.log('[Database] Closing connection pool...');
    try {
      await _pool.end();
      console.log('[Database] Connection pool closed');
    } catch (error) {
      console.error('[Database] Error closing pool:', error);
    }
    _pool = null;
    _db = null;
  }
}

/**
 * Get pool statistics for monitoring
 */
export function getPoolStats() {
  if (!_pool) {
    return null;
  }

  return {
    totalConnections: (_pool as any).pool?._allConnections?.length || 0,
    freeConnections: (_pool as any).pool?._freeConnections?.length || 0,
    queueLength: (_pool as any).pool?._connectionQueue?.length || 0,
    lastHealthCheck: new Date(_lastHealthCheck).toISOString(),
  };
}

export async function upsertUser(user: InsertUser): Promise<void> {
  if (!user.openId) {
    throw new Error("User openId is required for upsert");
  }

  const db = await getDb();
  if (!db) {
    console.warn("[Database] Cannot upsert user: database not available");
    return;
  }

  try {
    const values: InsertUser = {
      openId: user.openId,
    };
    const updateSet: Record<string, unknown> = {};

    const textFields = ["name", "email", "loginMethod"] as const;
    type TextField = (typeof textFields)[number];

    const assignNullable = (field: TextField) => {
      const value = user[field];
      if (value === undefined) return;
      const normalized = value ?? null;
      values[field] = normalized;
      updateSet[field] = normalized;
    };

    textFields.forEach(assignNullable);

    if (user.lastSignedIn !== undefined) {
      values.lastSignedIn = user.lastSignedIn;
      updateSet.lastSignedIn = user.lastSignedIn;
    }
    if (user.role !== undefined) {
      values.role = user.role;
      updateSet.role = user.role;
    } else if (user.openId === ENV.ownerOpenId) {
      values.role = 'admin';
      updateSet.role = 'admin';
    }

    if (!values.lastSignedIn) {
      values.lastSignedIn = new Date();
    }

    if (Object.keys(updateSet).length === 0) {
      updateSet.lastSignedIn = new Date();
    }

    await db.insert(users).values(values).onDuplicateKeyUpdate({
      set: updateSet,
    });
  } catch (error) {
    console.error("[Database] Failed to upsert user:", error);
    throw error;
  }
}

export async function getUserByOpenId(openId: string) {
  const db = await getDb();
  if (!db) {
    console.warn("[Database] Cannot get user: database not available");
    return undefined;
  }

  const result = await db.select().from(users).where(eq(users.openId, openId)).limit(1);

  return result.length > 0 ? result[0] : undefined;
}

/**
 * Update job progress for resume functionality
 */
export async function updateJobProgress(
  jobId: number,
  updates: {
    resumeFromTrack?: number;
    cleanedPlaylistId?: string;
  }
) {
  const db = await getDb();
  if (!db) {
    console.warn("[Database] Cannot update job progress: database not available");
    return;
  }

  try {
    const { jobs } = await import('../drizzle/schema');
    
    // Add 5-second timeout to prevent hanging forever
    const updatePromise = db.update(jobs).set(updates).where(eq(jobs.id, jobId));
    const timeoutPromise = new Promise((_, reject) => 
      setTimeout(() => reject(new Error('Job progress update timeout after 5s')), 5000)
    );
    
    await Promise.race([updatePromise, timeoutPromise]);
  } catch (error) {
    console.error(`[updateJobProgress] Failed to update job ${jobId} progress:`, error);
    // Don't throw - allow job to continue even if checkpoint fails
    // The job will retry from the last successful checkpoint
  }
}

// TODO: add feature queries here as your schema grows.
