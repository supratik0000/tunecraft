// MongoDB connection layer.
// v1: everything (users, playlists, likes, tracks) lives in one database.
// The MONGO_URI env var carries the connection string — either a local
// mongod (mongodb://localhost:27017) or MongoDB Atlas (mongodb+srv://…).
import { MongoClient } from 'mongodb';
import { MONGO } from '../config/env.js';

if (!MONGO.uri) {
  console.error(
    '\n  MONGO_URI is not set.\n' +
    '  Add it to server/.env.\n' +
    '  Get a free connection string at https://cloud.mongodb.com (create an M0 cluster)\n' +
    '  or run a local mongod and set MONGO_URI=mongodb://localhost:27017\n',
  );
  process.exit(1);
}

// Top-level await — server/index.js already uses TLA, so blocking boot on
// Mongo connect is consistent. If the URI is unreachable the process fails
// loudly rather than serving requests without a database.
export const client = new MongoClient(MONGO.uri);
await client.connect();

export const db        = client.db(MONGO.dbName);
export const users     = db.collection('users');
export const tracks    = db.collection('tracks');
export const playlists = db.collection('playlists');
export const likes     = db.collection('likes');

// Idempotent index creation. Called once from applySchema() at boot.
export async function ensureIndexes() {
  await Promise.all([
    users.createIndex({ email: 1 }, { unique: true }),
    tracks.createIndex({ owner_id: 1 }),
    // Compound index covers listPlaylists()'s per-user sort AND
    // findPlaylistByName()'s per-user name_lc equality lookup.
    playlists.createIndex({ user_id: 1, created_at: 1 }),
    playlists.createIndex({ user_id: 1, name_lc: 1 }),
    likes.createIndex({ user_id: 1, track_id: 1 }, { unique: true }),
  ]);
}
