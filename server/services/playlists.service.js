import { ObjectId } from 'mongodb';
import { playlists, tracks } from '../db/connection.js';

// Rename _id → id, expose the embedded track array as trackIds
// (matching the client JSON contract from v0), and drop internal fields.
function serialize(p) {
  if (!p) return p;
  return {
    id: p._id.toString(),
    name: p.name,
    trackIds: p.track_ids || [],
  };
}

function toObjectIdOrNull(v) {
  try { return new ObjectId(v); } catch { return null; }
}

const nameLc = (s) => String(s || '').trim().toLowerCase();

export async function listPlaylists(userId) {
  // { created_at: 1, _id: 1 } gives a stable order under ms ties and is
  // covered by the compound index { user_id: 1, created_at: 1 }.
  const rows = await playlists
    .find({ user_id: new ObjectId(userId) })
    .sort({ created_at: 1, _id: 1 })
    .toArray();
  return rows.map(serialize);
}

export async function getPlaylist(userId, playlistId) {
  const oid = toObjectIdOrNull(playlistId);
  if (!oid) return null;
  const p = await playlists.findOne({
    _id: oid,
    user_id: new ObjectId(userId),
  });
  return serialize(p);
}

// Exact case-insensitive lookup via a stored name_lc field. This is
// an index-covered equality query — no regex scan, no trailing-\n regex
// quirk, and case-folding matches what create/renamePlaylist store.
export async function findPlaylistByName(userId, name) {
  const p = await playlists.findOne({
    user_id: new ObjectId(userId),
    name_lc: nameLc(name),
  });
  return serialize(p);
}

export async function createPlaylist(userId, name) {
  name = String(name || '').trim();
  if (!name) throw new Error('A playlist needs a name');
  const doc = {
    user_id: new ObjectId(userId),
    name,
    name_lc: name.toLowerCase(),
    track_ids: [],
    created_at: new Date(),
  };
  const r = await playlists.insertOne(doc);
  return serialize({ ...doc, _id: r.insertedId });
}

export async function renamePlaylist(userId, playlistId, name) {
  name = String(name || '').trim();
  if (!name) throw new Error('A playlist needs a name');
  const oid = toObjectIdOrNull(playlistId);
  if (!oid) throw new Error('No such playlist');
  const p = await playlists.findOneAndUpdate(
    { _id: oid, user_id: new ObjectId(userId) },
    { $set: { name, name_lc: name.toLowerCase() } },
    { returnDocument: 'after' },
  );
  if (!p) throw new Error('No such playlist');
  return serialize(p);
}

export async function deletePlaylist(userId, playlistId) {
  const oid = toObjectIdOrNull(playlistId);
  if (!oid) throw new Error('No such playlist');
  const r = await playlists.deleteOne({
    _id: oid,
    user_id: new ObjectId(userId),
  });
  if (r.deletedCount === 0) throw new Error('No such playlist');
  return true;
}

// Atomic add: one findOneAndUpdate that both checks ownership and updates.
// Closes the TOCTOU race where a delete between assert-and-update would
// silently return null.
export async function addTrackToPlaylist(userId, playlistId, trackId) {
  const oid = toObjectIdOrNull(playlistId);
  if (!oid) throw new Error('No such playlist');
  const t = await tracks.findOne({ _id: String(trackId) }, { projection: { _id: 1 } });
  if (!t) throw new Error('No such track');
  const doc = await playlists.findOneAndUpdate(
    { _id: oid, user_id: new ObjectId(userId) },
    { $addToSet: { track_ids: String(trackId) } },   // dedupe automatic
    { returnDocument: 'after' },
  );
  if (!doc) throw new Error('No such playlist');
  return serialize(doc);
}

export async function removeTrackFromPlaylist(userId, playlistId, trackId) {
  const oid = toObjectIdOrNull(playlistId);
  if (!oid) throw new Error('No such playlist');
  const doc = await playlists.findOneAndUpdate(
    { _id: oid, user_id: new ObjectId(userId) },
    { $pull: { track_ids: String(trackId) } },
    { returnDocument: 'after' },
  );
  if (!doc) throw new Error('No such playlist');
  return serialize(doc);
}
