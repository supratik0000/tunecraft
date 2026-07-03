import { ObjectId } from 'mongodb';
import { likes, tracks } from '../db/connection.js';

export async function listLikes(userId) {
  const rows = await likes
    .find({ user_id: new ObjectId(userId) })
    .project({ track_id: 1, _id: 0 })
    .toArray();
  return rows.map((r) => r.track_id);
}

export async function setLike(userId, trackId, liked) {
  const exists = await tracks.findOne(
    { _id: String(trackId) },
    { projection: { _id: 1 } },
  );
  if (!exists) throw new Error('No such track');

  const uid = new ObjectId(userId);
  const tid = String(trackId);
  if (liked) {
    // Upsert — compound (user_id, track_id) unique index handles dupes.
    await likes.updateOne(
      { user_id: uid, track_id: tid },
      { $setOnInsert: { user_id: uid, track_id: tid, liked_at: new Date() } },
      { upsert: true },
    );
  } else {
    await likes.deleteOne({ user_id: uid, track_id: tid });
  }
  return liked;
}
