// Per-IP request limits. They stop one client from flooding the database,
// the password hasher, or the (free-tier) AI provider. Counts live in
// memory, which is fine for the single server process this app runs.
//
// Each route lists its limiter itself, right before authRequired or the
// handler, instead of one app.use('/api', ...) in index.js. A request
// matches exactly one route, so it is counted exactly once, and code
// scanners (GitHub CodeQL) can see that every route is rate-limited.
import { rateLimit } from 'express-rate-limit';

function limiter(windowMs, limit, error) {
  return rateLimit({
    windowMs,
    limit,
    standardHeaders: 'draft-8',   // RateLimit / RateLimit-Policy headers
    legacyHeaders: false,         // no X-RateLimit-* headers
    message: { error },           // same { error } shape the client already shows
  });
}

// General API routes, sharing one budget per IP. Normal browsing makes a
// handful of calls per click.
export const apiLimiter = limiter(
  60 * 1000, 300,
  'Too many requests. Please wait a minute and try again.',
);

// Sign in and create account. Slows down password guessing and mass signups.
export const authLimiter = limiter(
  15 * 60 * 1000, 30,
  'Too many sign-in attempts. Please wait 15 minutes and try again.',
);

// AI assistant. Each message calls the AI provider, whose free tier has its own limits.
export const aiLimiter = limiter(
  60 * 1000, 10,
  'You are sending messages to the assistant too quickly. Please wait a minute.',
);

// The page itself (the single-page app shell served for non-API paths).
export const pageLimiter = limiter(
  60 * 1000, 120,
  'Too many requests. Please wait a minute and try again.',
);
