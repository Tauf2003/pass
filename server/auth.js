import jwt from 'jsonwebtoken';
import { db } from './database.js';

const configuredSecret = process.env.JWT_SECRET;
if (process.env.NODE_ENV === 'production' && (!configuredSecret || configuredSecret.length < 32)) {
  throw new Error('Set a JWT_SECRET with at least 32 characters before running in production.');
}
if (configuredSecret && configuredSecret.length < 32) throw new Error('JWT_SECRET must contain at least 32 characters.');
const secret = configuredSecret || 'local-development-only-change-me-before-deployment';

export function makeToken(user) {
  return jwt.sign({ sub: String(user.id) }, secret, { expiresIn: '7d', issuer: 'paas-api', audience: 'paas-clients' });
}

export function requireAuth(req, res, next) {
  const header = req.get('authorization') || '';
  const [scheme, token] = header.split(' ');
  if (scheme !== 'Bearer' || !token) return res.status(401).json({ error: 'Sign in to continue.' });
  try {
    const payload = jwt.verify(token, secret, { issuer: 'paas-api', audience: 'paas-clients' });
    const user = db.prepare('SELECT id, name, email, role FROM users WHERE id = ?').get(Number(payload.sub));
    if (!user) return res.status(401).json({ error: 'This account is no longer available. Sign in again.' });
    req.user = user;
    next();
  } catch {
    return res.status(401).json({ error: 'Your session has expired. Sign in again.' });
  }
}

export function requireRole(role) {
  return (req, res, next) => {
    if (req.user?.role !== role) return res.status(403).json({ error: 'This action is only available to restaurant accounts.' });
    next();
  };
}
