// All track-level data operations. Used by both the REST routes and the
// AI agent, so they share identical behaviour.
import { ObjectId } from 'mongodb';
import { tracks } from '../db/connection.js';
import { GENRES, COLORS, MOODS, KEYS, AUDIO, pick } from './meta.js';

// Rename _id → id for the client JSON contract and stringify ownerId.
function serialize(t) {
  if (!t) return t;
  const { _id, owner_id, ...rest } = t;
  return {
    id: _id,
    ...rest,
    owner_id: owner_id ? owner_id.toString() : null,
  };
}

function escapeRegex(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export async function listTracks() {
  // Catalog (owner_id: null) sorts first because null < ObjectId in BSON
  // comparison. Within each group, sort by _id lexicographically.
  const rows = await tracks.find().sort({ owner_id: 1, _id: 1 }).toArray();
  return rows.map(serialize);
}

export async function getTrack(id) {
  const t = await tracks.findOne({ _id: String(id) });
  return serialize(t);
}

export async function findTrackByName(name) {
  const t = await tracks.findOne({
    name: { $regex: `^${escapeRegex(String(name).trim())}$`, $options: 'i' },
  });
  return serialize(t);
}

export async function addTrack(input, ownerId = null) {
  const name = String(input.name || '').trim();
  if (!name) throw new Error('A track needs a name');
  const artist = String(input.artist || '').trim() || 'Unknown Artist';
  const album  = String(input.album  || '').trim() || 'Singles';
  const genre  = GENRES.includes(input.genre) ? input.genre : pick(GENRES, name);

  // Same ID pattern as v0 — user tracks get 'u-<millis>-<rand>' so they
  // never collide with catalog 'e1' / 'h1' / 'b1' IDs.
  const id = 'u-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6);

  const doc = {
    _id: id,
    name,
    artist,
    album,
    genre,
    emoji:     String(input.emoji || pick(['🎵','🎶','🎸','🎹','🥁','🎷','🎺','🪕','🎻','🎤'], name)),
    color:     COLORS.includes(input.color) ? input.color : pick(COLORS, artist),
    bpm:       Number.isFinite(+input.bpm)      ? Math.max(40, Math.min(220, +input.bpm)) : pick([72, 90, 110, 120, 128, 140], name),
    music_key: KEYS.includes(input.music_key)   ? input.music_key : pick(KEYS, name),
    mood:      MOODS.includes(input.mood)       ? input.mood      : pick(MOODS, album),
    duration:  Number.isFinite(+input.duration) ? +input.duration : 120 + (name.length * 17) % 120,
    art:       input.art   ? String(input.art)   : null,
    audio:     input.audio ? String(input.audio) : pick(AUDIO, name + artist),
    owner_id:  ownerId ? new ObjectId(ownerId) : null,
    created_at: new Date(),
  };

  await tracks.insertOne(doc);
  return serialize(doc);
}

export async function setTrackArt(trackId, artPath) {
  // driver v6+: findOneAndUpdate returns the doc directly (not { value: doc })
  const doc = await tracks.findOneAndUpdate(
    { _id: String(trackId) },
    { $set: { art: artPath } },
    { returnDocument: 'after' },
  );
  if (!doc) throw new Error('No such track');
  return serialize(doc);
}
