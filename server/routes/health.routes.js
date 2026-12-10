import { Router } from 'express';
import { apiLimiter } from '../middleware/rate-limit.js';

export function healthRouter(seededTrackCount) {
  const r = Router();
  r.get('/', apiLimiter, (req, res) => res.json({ ok: true, tracks: seededTrackCount }));
  return r;
}
