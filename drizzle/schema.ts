import { int, mysqlEnum, mysqlTable, text, timestamp, varchar } from "drizzle-orm/mysql-core";

/**
 * Core user table backing auth flow.
 * Extend this file with additional tables as your product grows.
 * Columns use camelCase to match both database fields and generated types.
 */
export const users = mysqlTable("users", {
  /**
   * Surrogate primary key. Auto-incremented numeric value managed by the database.
   * Use this for relations between tables.
   */
  id: int("id").autoincrement().primaryKey(),
  /** Manus OAuth identifier (openId) returned from the OAuth callback. Unique per user. */
  openId: varchar("openId", { length: 64 }).notNull().unique(),
  name: text("name"),
  email: varchar("email", { length: 320 }),
  loginMethod: varchar("loginMethod", { length: 64 }),
  role: mysqlEnum("role", ["user", "admin"]).default("user").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  lastSignedIn: timestamp("lastSignedIn").defaultNow().notNull(),
});

export type User = typeof users.$inferSelect;
export type InsertUser = typeof users.$inferInsert;

/**
 * Jobs table - tracks playlist cleaning jobs
 */
export const jobs = mysqlTable("jobs", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId").notNull().references(() => users.id),
  playlistUrl: text("playlistUrl").notNull(),
  playlistName: text("playlistName"),
  status: mysqlEnum("status", ["pending", "analyzing", "searching_concerts", "creating_playlist", "completed", "failed"]).default("pending").notNull(),
  progress: int("progress").default(0), // 0-100 percentage
  removeUnavailable: int("removeUnavailable").default(0).notNull(),
  countryCode: varchar("countryCode", { length: 2 }).notNull(),
  useTicketmaster: int("useTicketmaster").default(0).notNull(),
  exportToSheets: int("exportToSheets").default(1).notNull(),
  keepLive: int("keepLive").default(0).notNull(),
  keepFeatured: int("keepFeatured").default(0).notNull(),
  keepRemix: int("keepRemix").default(0).notNull(),
  slowMode: int("slowMode").default(0).notNull(), // 0 = batch mode, 1 = slow mode
  delaySeconds: int("delaySeconds").default(1).notNull(), // Delay between tracks in slow mode
  
  // Progress tracking
  currentTrackCount: int("currentTrackCount").default(0),
  totalTrackCount: int("totalTrackCount").default(0),
  statusMessage: text("statusMessage"), // Real-time status message for user visibility
  
  // Results
  originalCount: int("originalCount"),
  finalCount: int("finalCount"),
  duplicatesRemoved: int("duplicatesRemoved"),
  unavailableCount: int("unavailableCount"),
  concertsFound: int("concertsFound"),
  cleanedPlaylistUrl: text("cleanedPlaylistUrl"),
  cleanedPlaylistId: text("cleanedPlaylistId"),
  
  errorMessage: text("errorMessage"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  completedAt: timestamp("completedAt"),
});

export type Job = typeof jobs.$inferSelect;
export type InsertJob = typeof jobs.$inferInsert;

/**
 * Tracks table - stores track details from analysis
 */
export const tracks = mysqlTable("tracks", {
  id: int("id").autoincrement().primaryKey(),
  jobId: int("jobId").notNull().references(() => jobs.id),
  trackId: varchar("trackId", { length: 64 }),
  name: text("name").notNull(),
  artist: text("artist").notNull(),
  album: text("album").notNull(),
  addedAt: timestamp("addedAt").notNull(),
  isAvailable: int("isAvailable").notNull(),
  albumType: varchar("albumType", { length: 32 }),
  artistCount: int("artistCount"),
  kept: int("kept").notNull(),
  reason: varchar("reason", { length: 64 }),
  removalDetails: text("removalDetails"),
});

export type Track = typeof tracks.$inferSelect;
export type InsertTrack = typeof tracks.$inferInsert;

/**
 * Concerts table - stores concert search results
 */
export const concerts = mysqlTable("concerts", {
  id: int("id").autoincrement().primaryKey(),
  jobId: int("jobId").notNull().references(() => jobs.id),
  artist: text("artist").notNull(),
  date: varchar("date", { length: 32 }).notNull(),
  venue: text("venue").notNull(),
  city: text("city").notNull(),
  ticketLink: text("ticketLink"),
  source: varchar("source", { length: 32 }).notNull(),
});

export type Concert = typeof concerts.$inferSelect;
export type InsertConcert = typeof concerts.$inferInsert;

/**
 * Spotify tokens table - stores Spotify access tokens
 * Tokens remain until user disconnects or manually deleted
 */
export const spotifyTokens = mysqlTable("spotify_tokens", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId").notNull().references(() => users.id),
  accessToken: text("accessToken").notNull(),
  refreshToken: text("refreshToken"),
  expiresAt: timestamp("expiresAt").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export type SpotifyToken = typeof spotifyTokens.$inferSelect;
export type InsertSpotifyToken = typeof spotifyTokens.$inferInsert;

/**
 * Error logs table - tracks all retry attempts, rate limits, and errors during job execution
 */
export const errorLogs = mysqlTable("error_logs", {
  id: int("id").autoincrement().primaryKey(),
  jobId: int("jobId").notNull().references(() => jobs.id),
  trackNumber: int("trackNumber"),
  errorType: varchar("errorType", { length: 64 }).notNull(), // 'rate_limit', 'token_expired', 'api_error', etc.
  errorMessage: text("errorMessage"),
  retryAttempt: int("retryAttempt"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export type ErrorLog = typeof errorLogs.$inferSelect;
export type InsertErrorLog = typeof errorLogs.$inferInsert;