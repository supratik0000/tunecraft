// JWT sign + verify. Secret is read from config/env.js.
// The `uid` in the JWT payload is the user's Mongo _id serialized as a
// 24-character hex string.
import jwt from 'jsonwebtoken';
import { JWT_SECRET, TOKEN_TTL } from '../config/env.js';

function userIdStr(u) {
  return u._id ? u._id.toString() : String(u.id);
}

export function signToken(user) {
  return jwt.sign(
    { uid: userIdStr(user), email: user.email },
    JWT_SECRET,
    { expiresIn: TOKEN_TTL },
  );
}

export function verifyToken(token) {
  return jwt.verify(token, JWT_SECRET);
}

export function publicUser(u) {
  return {
    id:          userIdStr(u),
    email:       u.email,
    displayName: u.display_name,
  };
}
