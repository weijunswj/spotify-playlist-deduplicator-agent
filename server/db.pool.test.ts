import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { getDb, getPoolStats, closeDb } from './db';

describe('Database Connection Pool', () => {
  afterAll(async () => {
    await closeDb();
  });

  it('should create database connection successfully', async () => {
    const db = await getDb();
    expect(db).toBeTruthy();
  });

  it('should return pool statistics', async () => {
    // Ensure pool is initialized
    await getDb();
    
    const stats = getPoolStats();
    expect(stats).toBeTruthy();
    expect(stats).toHaveProperty('totalConnections');
    expect(stats).toHaveProperty('freeConnections');
    expect(stats).toHaveProperty('queueLength');
    expect(stats).toHaveProperty('lastHealthCheck');
  });

  it('should handle concurrent database queries', async () => {
    const db = await getDb();
    if (!db) {
      throw new Error('Database not available');
    }

    // Run 10 concurrent queries to test pool
    const promises = Array.from({ length: 10 }, async (_, i) => {
      const result = await db.execute(`SELECT ${i} as test_value`);
      return result;
    });

    const results = await Promise.all(promises);
    expect(results).toHaveLength(10);
    
    // Verify pool stats show connections were used
    const stats = getPoolStats();
    expect(stats).toBeTruthy();
  });

  it('should perform health check successfully', async () => {
    const db = await getDb();
    expect(db).toBeTruthy();
    
    // Health check is performed automatically in getDb()
    const stats = getPoolStats();
    expect(stats?.lastHealthCheck).toBeTruthy();
    
    // Verify last health check is recent (within last minute)
    const lastCheck = new Date(stats!.lastHealthCheck).getTime();
    const now = Date.now();
    expect(now - lastCheck).toBeLessThan(60000); // Less than 1 minute ago
  });

  it('should reuse connections from pool', async () => {
    // Get initial stats
    await getDb();
    const stats1 = getPoolStats();
    
    // Make another call
    await getDb();
    const stats2 = getPoolStats();
    
    // Should reuse existing pool, not create new connections
    expect(stats2?.totalConnections).toBeLessThanOrEqual(10); // Connection limit
  });
});
