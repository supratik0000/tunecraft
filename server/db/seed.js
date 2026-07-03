// Idempotently sync the built-in catalog into the tracks collection.
// Runs on every server boot; user-added tracks (owner_id !== null) are
// never touched.
import { pathToFileURL } from 'node:url';
import { tracks, likes, playlists } from './connection.js';
import { applySchema } from './schema.js';
import { CATALOG } from './catalog.js';

export async function seedCatalog() {
  const catalogIds = CATALOG.map((r) => r.id);

  // Drop any catalog-owned rows whose IDs are no longer in the current
  // CATALOG (renaming/removing an entry in code propagates on next boot).
  // User-owned tracks (owner_id !== null) are left alone.
  // v0 used ON DELETE CASCADE from tracks → likes / playlist_tracks; Mongo
  // has no FKs, so we clean up dangling references manually below.
  const stale = await tracks
    .find({ owner_id: null, _id: { $nin: catalogIds } }, { projection: { _id: 1 } })
    .toArray();
  const removedIds = stale.map((r) => r._id);
  if (removedIds.length) {
    await Promise.all([
      tracks.deleteMany({ _id: { $in: removedIds } }),
      likes.deleteMany({ track_id: { $in: removedIds } }),
      playlists.updateMany({}, { $pull: { track_ids: { $in: removedIds } } }),
    ]);
  }

  if (CATALOG.length === 0) return 0;

  // Upsert each catalog track. Filter is scoped by _id only — the current
  // ID scheme guarantees no collision with user-owned 'u-...' IDs, so we
  // don't need the owner_id:null clause that would send Mongo down an
  // insertOne fallback path (which throws 11000 on duplicate _id).
  const ops = CATALOG.map((r) => ({
    updateOne: {
      filter: { _id: r.id },
      update: {
        $set: {
          name:      r.name,
          artist:    r.artist,
          album:     r.album,
          genre:     r.genre,
          emoji:     r.emoji,
          color:     r.color,
          bpm:       r.bpm,
          music_key: r.music_key,
          mood:      r.mood,
          duration:  r.duration,
          audio:     r.audio,
        },
        $setOnInsert: {
          owner_id: null,
          art: null,
          created_at: new Date(),
        },
      },
      upsert: true,
    },
  }));
  await tracks.bulkWrite(ops, { ordered: false });
  return CATALOG.length;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await applySchema();
  const n = await seedCatalog();
  console.log(`Seeded ${n} catalog tracks into MongoDB.`);
  process.exit(0);
}
