import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import bcrypt from 'bcryptjs';
import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { db, closeDatabase } from './database.js';
import { makeToken, requireAuth, requireRole } from './auth.js';

const app = express();
const port = Number(process.env.PORT || 3000);
const here = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(here, '..');
const distPath = path.join(projectRoot, 'dist');
const allowedOrigins = (process.env.ALLOWED_ORIGINS || 'http://localhost:5173,http://127.0.0.1:5173')
  .split(',').map((origin) => origin.trim()).filter(Boolean);
const categories = new Set(['chai', 'breakfast', 'meals']);

class ApiError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

app.disable('x-powered-by');
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      baseUri: ["'self'"],
      fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:'],
      formAction: ["'self'"],
      frameAncestors: ["'none'"],
      imgSrc: ["'self'", 'data:'],
      objectSrc: ["'none'"],
      scriptSrc: ["'self'"],
      styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
      upgradeInsecureRequests: process.env.NODE_ENV === 'production' ? [] : null,
    },
  },
}));
app.use(cors({
  origin(origin, callback) {
    if (!origin || allowedOrigins.includes(origin)) return callback(null, true);
    return callback(new ApiError(403, 'This app origin is not allowed by the API.'));
  },
  methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
  maxAge: 600,
}));
app.use(express.json({ limit: '100kb' }));
app.use((req, res, next) => {
  if (!req.body || typeof req.body !== 'object') req.body = {};
  next();
});

const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 20, standardHeaders: 'draft-7', legacyHeaders: false });
app.use('/api/auth', authLimiter);

function ok(res, data, status = 200) { return res.status(status).json({ data }); }
function asyncRoute(handler) {
  return (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);
}
function requiredText(value, label, min = 1, max = 200) {
  if (typeof value !== 'string') throw new ApiError(400, `${label} is required.`);
  const clean = value.trim();
  if (clean.length < min || clean.length > max) throw new ApiError(400, `${label} must be between ${min} and ${max} characters.`);
  return clean;
}
function optionalNumber(value, label, low, high) {
  if (value == null || value === '') return null;
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < low || parsed > high) throw new ApiError(400, `${label} is invalid.`);
  return parsed;
}
function parseLocation(latitudeValue, longitudeValue) {
  if (latitudeValue == null && longitudeValue == null) return null;
  const latitude = optionalNumber(latitudeValue, 'Latitude', -90, 90);
  const longitude = optionalNumber(longitudeValue, 'Longitude', -180, 180);
  if (latitude == null || longitude == null) throw new ApiError(400, 'Latitude and longitude must be supplied together.');
  return { latitude, longitude };
}
function distanceKm(a, b) {
  const radians = (degrees) => (degrees * Math.PI) / 180;
  const dLat = radians(b.latitude - a.latitude);
  const dLon = radians(b.longitude - a.longitude);
  const first = Math.sin(dLat / 2) ** 2 + Math.cos(radians(a.latitude)) * Math.cos(radians(b.latitude)) * Math.sin(dLon / 2) ** 2;
  return 6371 * (2 * Math.atan2(Math.sqrt(first), Math.sqrt(1 - first)));
}
function publicUser(user) { return { id: user.id, name: user.name, email: user.email, role: user.role }; }
function isUniqueConstraint(error) {
  return String(error.code || '').startsWith('SQLITE_CONSTRAINT') || /UNIQUE constraint failed/i.test(error.message || '');
}
function emailValue(value) {
  if (typeof value !== 'string') throw new ApiError(400, 'Enter a valid email address.');
  const email = value.trim().toLowerCase();
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new ApiError(400, 'Enter a valid email address.');
  return email;
}
function passwordValue(value) {
  if (typeof value !== 'string' || value.length < 8 || Buffer.byteLength(value, 'utf8') > 72) {
    throw new ApiError(400, 'Password must be at least 8 characters and no more than 72 bytes.');
  }
  return value;
}
function tokenResponse(user) { return { token: makeToken(user), user: publicUser(user) }; }

const dealJoin = `SELECT d.*, r.name AS restaurant_name, r.city, r.locality, r.address,
    r.latitude, r.longitude
  FROM deals d JOIN restaurants r ON r.id = d.restaurant_id`;
function formatDeal(row, location = null) {
  const distance = location && row.latitude != null && row.longitude != null
    ? distanceKm(location, { latitude: row.latitude, longitude: row.longitude })
    : null;
  return {
    id: row.id,
    restaurantId: row.restaurant_id,
    restaurantName: row.restaurant_name,
    title: row.title,
    description: row.description,
    category: row.category,
    image: row.image,
    badge: row.badge,
    dealPrice: row.deal_price,
    originalPrice: row.original_price,
    maxClaims: row.max_claims,
    claimCount: row.claim_count,
    claimsRemaining: Math.max(0, row.max_claims - row.claim_count),
    city: row.city,
    locality: row.locality,
    address: row.address,
    startsAt: row.starts_at,
    endsAt: row.ends_at,
    distanceKm: distance == null ? null : Math.round(distance * 10) / 10,
  };
}

app.get('/api/health', (req, res) => ok(res, { status: 'ok', service: 'paas-api', time: new Date().toISOString() }));

app.get('/api/deals', (req, res) => {
  const city = typeof req.query.city === 'string' ? req.query.city.trim() : '';
  const category = typeof req.query.category === 'string' ? req.query.category.trim() : '';
  if (category && category !== 'all' && !categories.has(category)) throw new ApiError(400, 'Choose a valid deal category.');
  const location = parseLocation(req.query.latitude, req.query.longitude);
  const radiusKm = req.query.radiusKm == null ? 15 : optionalNumber(req.query.radiusKm, 'Radius', 1, 100);
  const now = new Date().toISOString();
  let rows = db.prepare(`${dealJoin} WHERE d.active = 1 AND d.starts_at <= ? AND d.ends_at > ? AND d.claim_count < d.max_claims`).all(now, now);
  if (location) rows = rows.filter((row) => row.latitude != null && row.longitude != null && distanceKm(location, { latitude: row.latitude, longitude: row.longitude }) <= radiusKm);
  else if (city) rows = rows.filter((row) => row.city.toLocaleLowerCase() === city.toLocaleLowerCase());
  if (category && category !== 'all') rows = rows.filter((row) => row.category === category);
  const deals = rows.map((row) => formatDeal(row, location));
  if (location) deals.sort((left, right) => left.distanceKm - right.distanceKm);
  return ok(res, deals);
});

app.get('/api/deals/:id', (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isSafeInteger(id) || id < 1) throw new ApiError(400, 'Deal id is invalid.');
  const now = new Date().toISOString();
  const row = db.prepare(`${dealJoin} WHERE d.id = ? AND d.active = 1 AND d.starts_at <= ? AND d.ends_at > ?`).get(id, now, now);
  if (!row) throw new ApiError(404, 'That deal is no longer available.');
  return ok(res, formatDeal(row));
});

app.post('/api/auth/register', asyncRoute(async (req, res) => {
  const name = requiredText(req.body.name, 'Name', 2, 80);
  const email = emailValue(req.body.email);
  const password = passwordValue(req.body.password);
  const passwordHash = await bcrypt.hash(password, 12);
  try {
    const result = db.prepare(`INSERT INTO users (name, email, password_hash, role, created_at) VALUES (?, ?, ?, 'customer', ?)`)
      .run(name, email, passwordHash, new Date().toISOString());
    const user = db.prepare('SELECT id, name, email, role FROM users WHERE id = ?').get(result.lastInsertRowid);
    return ok(res, tokenResponse(user), 201);
  } catch (error) {
    if (isUniqueConstraint(error)) throw new ApiError(409, 'An account with this email already exists.');
    throw error;
  }
}));

app.post('/api/auth/register/merchant', asyncRoute(async (req, res) => {
  const name = requiredText(req.body.name, 'Your name', 2, 80);
  const email = emailValue(req.body.email);
  const password = passwordValue(req.body.password);
  const restaurantName = requiredText(req.body.restaurantName, 'Restaurant name', 2, 120);
  const city = requiredText(req.body.city, 'City', 2, 80);
  const locality = requiredText(req.body.locality, 'Neighbourhood', 2, 100);
  const address = requiredText(req.body.address, 'Street address', 3, 240);
  const latitude = optionalNumber(req.body.latitude, 'Latitude', -90, 90);
  const longitude = optionalNumber(req.body.longitude, 'Longitude', -180, 180);
  if ((latitude == null) !== (longitude == null)) throw new ApiError(400, 'Add both map coordinates or leave both blank.');
  const passwordHash = await bcrypt.hash(password, 12);
  try {
    const createMerchant = db.transaction(() => {
      const createdAt = new Date().toISOString();
      const userResult = db.prepare(`INSERT INTO users (name, email, password_hash, role, created_at) VALUES (?, ?, ?, 'merchant', ?)`)
        .run(name, email, passwordHash, createdAt);
      const userId = Number(userResult.lastInsertRowid);
      db.prepare(`INSERT INTO restaurants (owner_id, name, city, locality, address, latitude, longitude, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
        .run(userId, restaurantName, city, locality, address, latitude, longitude, createdAt);
      return db.prepare('SELECT id, name, email, role FROM users WHERE id = ?').get(userId);
    });
    return ok(res, tokenResponse(createMerchant()), 201);
  } catch (error) {
    if (isUniqueConstraint(error)) throw new ApiError(409, 'An account with this email already exists.');
    throw error;
  }
}));

app.post('/api/auth/login', asyncRoute(async (req, res) => {
  const email = emailValue(req.body.email);
  const password = passwordValue(req.body.password);
  const user = db.prepare('SELECT id, name, email, role, password_hash FROM users WHERE email = ?').get(email);
  const matches = user ? await bcrypt.compare(password, user.password_hash) : false;
  if (!matches) throw new ApiError(401, 'Email or password is incorrect.');
  return ok(res, tokenResponse(user));
}));

app.get('/api/auth/me', requireAuth, (req, res) => ok(res, { user: publicUser(req.user) }));

app.get('/api/claims/mine', requireAuth, requireRole('customer'), (req, res) => {
  const now = new Date().toISOString();
  db.prepare(`UPDATE claims SET status = 'expired' WHERE user_id = ? AND status = 'claimed' AND expires_at <= ?`).run(req.user.id, now);
  const rows = db.prepare(`SELECT c.id, c.code, c.status, c.claimed_at, c.expires_at, c.redeemed_at,
      d.title, d.deal_price, r.name AS restaurant_name, r.locality
    FROM claims c JOIN deals d ON d.id = c.deal_id JOIN restaurants r ON r.id = d.restaurant_id
    WHERE c.user_id = ? ORDER BY c.claimed_at DESC`).all(req.user.id);
  return ok(res, rows.map((row) => ({ id: row.id, code: row.code, status: row.status, title: row.title, dealPrice: row.deal_price, restaurantName: row.restaurant_name, locality: row.locality, claimedAt: row.claimed_at, expiresAt: row.expires_at, redeemedAt: row.redeemed_at })));
});

app.post('/api/claims', requireAuth, requireRole('customer'), (req, res) => {
  const dealId = Number(req.body.dealId);
  if (!Number.isSafeInteger(dealId) || dealId < 1) throw new ApiError(400, 'Choose a valid deal.');
  const now = new Date().toISOString();
  const createClaim = db.transaction(() => {
    const deal = db.prepare(`${dealJoin} WHERE d.id = ?`).get(dealId);
    if (!deal || !deal.active || deal.starts_at > now || deal.ends_at <= now) throw new ApiError(404, 'That deal is no longer available.');
    if (db.prepare('SELECT id FROM claims WHERE user_id = ? AND deal_id = ?').get(req.user.id, dealId)) {
      throw new ApiError(409, 'You have already claimed this deal.');
    }
    const updated = db.prepare(`UPDATE deals SET claim_count = claim_count + 1 WHERE id = ? AND active = 1 AND claim_count < max_claims`).run(dealId);
    if (updated.changes !== 1) throw new ApiError(409, 'All the codes for this deal have been claimed.');
    const code = `PAAS-${randomBytes(6).toString('hex').toUpperCase()}`;
    const inserted = db.prepare(`INSERT INTO claims (user_id, deal_id, code, status, claimed_at, expires_at) VALUES (?, ?, ?, 'claimed', ?, ?)`)
      .run(req.user.id, dealId, code, now, deal.ends_at);
    return { ...formatDeal(deal), id: Number(inserted.lastInsertRowid), code, status: 'claimed', claimedAt: now, expiresAt: deal.ends_at };
  });
  return ok(res, { claim: createClaim() }, 201);
});

function ownedRestaurant(userId) {
  const restaurant = db.prepare('SELECT * FROM restaurants WHERE owner_id = ?').get(userId);
  if (!restaurant) throw new ApiError(404, 'Set up a restaurant profile before using the restaurant desk.');
  return restaurant;
}

app.get('/api/merchant/dashboard', requireAuth, requireRole('merchant'), (req, res) => {
  const restaurant = ownedRestaurant(req.user.id);
  const now = new Date().toISOString();
  const dealRows = db.prepare(`${dealJoin} WHERE d.restaurant_id = ? ORDER BY d.created_at DESC`).all(restaurant.id);
  const stats = db.prepare(`SELECT
    SUM(CASE WHEN active = 1 AND ends_at > ? AND starts_at <= ? THEN 1 ELSE 0 END) AS live_deals,
    COALESCE(SUM(claim_count), 0) AS total_claims
    FROM deals WHERE restaurant_id = ?`).get(now, now, restaurant.id);
  const redeemed = db.prepare(`SELECT COUNT(*) AS count FROM claims c JOIN deals d ON d.id = c.deal_id WHERE d.restaurant_id = ? AND c.status = 'redeemed'`).get(restaurant.id).count;
  return ok(res, {
    restaurant: { id: restaurant.id, name: restaurant.name, city: restaurant.city, locality: restaurant.locality, address: restaurant.address },
    stats: { liveDeals: stats.live_deals || 0, totalClaims: stats.total_claims || 0, redeemed },
    deals: dealRows.map((row) => ({ id: row.id, title: row.title, category: row.category, dealPrice: row.deal_price, originalPrice: row.original_price, maxClaims: row.max_claims, claimCount: row.claim_count, startsAt: row.starts_at, endsAt: row.ends_at, active: Boolean(row.active) })),
  });
});

app.post('/api/merchant/deals', requireAuth, requireRole('merchant'), (req, res) => {
  const restaurant = ownedRestaurant(req.user.id);
  const title = requiredText(req.body.title, 'Deal name', 3, 100);
  const description = requiredText(req.body.description, 'Description', 5, 240);
  const category = requiredText(req.body.category, 'Category', 3, 20);
  if (!categories.has(category)) throw new ApiError(400, 'Choose a valid deal category.');
  const dealPrice = optionalNumber(req.body.dealPrice, 'Deal price', 1, 100000);
  const originalPrice = optionalNumber(req.body.originalPrice, 'Usual price', 1, 100000);
  const maxClaims = optionalNumber(req.body.maxClaims, 'Available claims', 1, 10000);
  if (dealPrice == null || originalPrice == null || maxClaims == null || !Number.isInteger(maxClaims)) throw new ApiError(400, 'Enter whole rupee prices and a whole number of available claims.');
  if (dealPrice >= originalPrice) throw new ApiError(400, 'The deal price must be lower than the usual price.');
  const starts = new Date(req.body.startsAt);
  const ends = new Date(req.body.endsAt);
  const now = Date.now();
  if (Number.isNaN(starts.getTime()) || Number.isNaN(ends.getTime())) throw new ApiError(400, 'Enter a valid start and end time.');
  if (starts.getTime() < now - 5 * 60 * 1000 || ends.getTime() <= starts.getTime() || ends.getTime() <= now) throw new ApiError(400, 'The end time must be after the start time and in the future.');
  if (ends.getTime() - now > 180 * 24 * 60 * 60 * 1000) throw new ApiError(400, 'Deals can run for up to 180 days.');
  const image = category === 'breakfast' ? 'deal-poha.svg' : category === 'meals' ? 'deal-thali.svg' : 'deal-samosa.svg';
  const badge = category === 'meals' ? 'LUNCH SPECIAL' : category === 'breakfast' ? 'MORNING SPECIAL' : 'LOCAL FAVOURITE';
  const createdAt = new Date().toISOString();
  const result = db.prepare(`INSERT INTO deals (restaurant_id, title, description, category, image, badge, deal_price, original_price, max_claims, starts_at, ends_at, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .run(restaurant.id, title, description, category, image, badge, dealPrice, originalPrice, maxClaims, starts.toISOString(), ends.toISOString(), createdAt);
  const row = db.prepare(`${dealJoin} WHERE d.id = ?`).get(result.lastInsertRowid);
  return ok(res, formatDeal(row), 201);
});

app.patch('/api/merchant/deals/:id', requireAuth, requireRole('merchant'), (req, res) => {
  const restaurant = ownedRestaurant(req.user.id);
  const id = Number(req.params.id);
  if (!Number.isSafeInteger(id) || id < 1 || typeof req.body.active !== 'boolean') throw new ApiError(400, 'Deal update is invalid.');
  const row = db.prepare(`${dealJoin} WHERE d.id = ? AND d.restaurant_id = ?`).get(id, restaurant.id);
  if (!row) throw new ApiError(404, 'That deal was not found for your restaurant.');
  if (req.body.active && (row.ends_at <= new Date().toISOString() || row.claim_count >= row.max_claims)) {
    throw new ApiError(409, 'This deal has ended or has no codes left, so it cannot be resumed.');
  }
  db.prepare('UPDATE deals SET active = ? WHERE id = ? AND restaurant_id = ?').run(req.body.active ? 1 : 0, id, restaurant.id);
  return ok(res, { ...formatDeal({ ...row, active: req.body.active ? 1 : 0 }), active: req.body.active });
});

app.post('/api/merchant/redemptions', requireAuth, requireRole('merchant'), (req, res) => {
  const restaurant = ownedRestaurant(req.user.id);
  const code = requiredText(req.body.code, 'Promo code', 5, 32).toUpperCase();
  const claim = db.prepare(`SELECT c.*, d.title, d.restaurant_id, d.ends_at, u.name AS customer_name
    FROM claims c JOIN deals d ON d.id = c.deal_id JOIN users u ON u.id = c.user_id WHERE c.code = ?`).get(code);
  if (!claim || claim.restaurant_id !== restaurant.id) throw new ApiError(404, 'That code was not found for your restaurant.');
  if (claim.status !== 'claimed') throw new ApiError(409, claim.status === 'redeemed' ? 'This code has already been redeemed.' : 'This code has expired.');
  const now = new Date().toISOString();
  if (claim.expires_at <= now || claim.ends_at <= now) {
    db.prepare(`UPDATE claims SET status = 'expired' WHERE id = ? AND status = 'claimed'`).run(claim.id);
    throw new ApiError(410, 'This code has expired.');
  }
  const result = db.prepare(`UPDATE claims SET status = 'redeemed', redeemed_at = ? WHERE id = ? AND status = 'claimed' AND expires_at > ?`).run(now, claim.id, now);
  if (result.changes !== 1) throw new ApiError(409, 'This code has already been used.');
  return ok(res, { status: 'redeemed', title: claim.title, customerName: claim.customer_name, redeemedAt: now });
});

app.use('/api', (req, res) => res.status(404).json({ error: 'API route not found.' }));

if (existsSync(distPath)) {
  app.use(express.static(distPath, { maxAge: process.env.NODE_ENV === 'production' ? '1h' : 0 }));
  app.get('*', (req, res) => res.sendFile(path.join(distPath, 'index.html')));
}

app.use((error, req, res, next) => {
  if (res.headersSent) return next(error);
  const status = error instanceof ApiError ? error.status : Number(error.status) || 500;
  if (status >= 500) console.error(error);
  return res.status(status).json({ error: status >= 500 ? 'The server had a problem. Please try again.' : error.message });
});

const server = app.listen(port, () => console.log(`Paas API listening on http://localhost:${port}`));
function shutdown() { server.close(() => { closeDatabase(); process.exit(0); }); }
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
