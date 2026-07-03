// Express middleware: require a valid Bearer token, attach req.user with a
// convenient `.id` string (the Mongo _id serialized).
import { ObjectId } from 'mongodb';
import { users } from '../db/connection.js';
import { verifyToken } from './tokens.js';

export async function authRequired(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return res.status(401).json({ error: 'Not signed in' });
  try {
    const payload = verifyToken(token);
    let uid;
    try { uid = new ObjectId(payload.uid); }
    catch { return res.status(401).json({ error: 'Session expired, please sign in again' }); }

    const user = await users.findOne({ _id: uid });
    if (!user) return res.status(401).json({ error: 'Account no longer exists' });
    // Services take a string userId and coerce internally to ObjectId —
    // attach both so downstream code can pick whichever it needs.
    req.user = { ...user, id: user._id.toString() };
    next();
  } catch {
    return res.status(401).json({ error: 'Session expired, please sign in again' });
  }
}
